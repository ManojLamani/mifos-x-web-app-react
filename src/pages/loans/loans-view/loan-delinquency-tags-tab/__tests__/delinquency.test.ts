/**
 * Copyright since 2025 Mifos Initiative
 *
 * This Source Code Form is subject to the terms of the Mozilla Public
 * License, v. 2.0. If a copy of the MPL was not distributed with this
 * file, You can obtain one at http://mozilla.org/MPL/2.0/.
 */
import { describe, expect, it } from 'vitest'

import {
  actionLabel,
  actionRows,
  dayAfter,
  daysLabel,
  delinquencyKpis,
  isCurrentPause,
  parseFineractDate,
  sortActions,
  timelineBars,
  todayMarker,
  type LoanDelinquencyAction,
} from '../delinquency'

const day = (y: number, m: number, d: number) => new Date(y, m - 1, d)

describe('parseFineractDate', () => {
  it('reads date arrays and yyyy-MM-dd as local dates', () => {
    expect(parseFineractDate([2026, 7, 1])).toEqual(day(2026, 7, 1))
    expect(parseFineractDate('2026-07-01')).toEqual(day(2026, 7, 1))
    expect(parseFineractDate(null)).toBeNull()
    expect(parseFineractDate('not a date')).toBeNull()
  })
})

describe('actionRows', () => {
  const businessDate = day(2026, 7, 10)

  it('counts both boundary days of a pause', () => {
    const [row] = actionRows(
      [
        {
          id: 1,
          action: 'PAUSE',
          startDate: [2026, 7, 1],
          endDate: [2026, 7, 16],
        },
      ],
      businessDate
    )
    expect(row.durationDays).toBe(16)
    expect(row.status).toBe('active')
    expect(row.hasEndDate).toBe(true)
    expect(row.isOngoing).toBe(false)
  })

  it('does not count the resume day of a pause ended early', () => {
    const [row] = actionRows(
      [
        {
          id: 1,
          action: 'PAUSE',
          startDate: [2026, 7, 1],
          endDate: [2026, 7, 16],
          effectiveEndDate: [2026, 7, 5],
        },
      ],
      businessDate
    )
    expect(row.end).toEqual(day(2026, 7, 5))
    expect(row.durationDays).toBe(4)
    expect(row.status).toBe('expired')
  })

  it('ends a pause on a later resume when Fineract sends no effective end date', () => {
    const rows = actionRows(
      [
        {
          id: 1,
          action: 'PAUSE',
          startDate: [2026, 7, 1],
          endDate: [2026, 7, 16],
        },
        { id: 2, action: 'RESUME', startDate: [2026, 7, 5] },
      ],
      businessDate
    )
    // the table keeps the end date the pause was recorded with
    expect(rows[0].end).toEqual(day(2026, 7, 16))
    expect(rows[0].effectiveEnd).toEqual(day(2026, 7, 5))
    expect(rows[0].durationDays).toBe(4)
    expect(rows[0].status).toBe('expired')
    expect(delinquencyKpis(rows).activePauses).toBe(0)
    // the loan is active again on the resume date itself
    expect(
      actionRows([rows[0].raw, rows[1].raw], day(2026, 7, 5))[0].status
    ).toBe('expired')
  })

  it('gives a resume no end date', () => {
    const [row] = actionRows(
      [{ id: 2, action: 'RESUME', startDate: [2026, 7, 5] }],
      businessDate
    )
    expect(row.end).toBeNull()
    expect(row.hasEndDate).toBe(false)
  })

  it('marks future pauses as scheduled', () => {
    const [row] = actionRows(
      [
        {
          id: 3,
          action: 'PAUSE',
          startDate: [2026, 8, 1],
          endDate: [2026, 8, 5],
        },
      ],
      businessDate
    )
    expect(row.status).toBe('scheduled')
  })
})

describe('sortActions', () => {
  it('sorts oldest first without changing the input', () => {
    const actions: LoanDelinquencyAction[] = [
      { id: 2, action: 'RESUME', startDate: [2026, 7, 5] },
      { id: 1, action: 'PAUSE', startDate: [2026, 7, 1] },
    ]
    expect(sortActions(actions).map(a => a.id)).toEqual([1, 2])
    expect(actions[0].id).toBe(2)
  })
})

describe('delinquencyKpis and isCurrentPause', () => {
  const businessDate = day(2026, 7, 10)
  const rows = actionRows(
    sortActions([
      {
        id: 1,
        action: 'PAUSE',
        startDate: [2026, 3, 1],
        endDate: [2026, 3, 10],
      },
      {
        id: 2,
        action: 'PAUSE',
        startDate: [2026, 7, 8],
        endDate: [2026, 7, 20],
      },
    ]),
    businessDate
  )

  it('sums the paused days and counts the active pauses', () => {
    expect(delinquencyKpis(rows)).toEqual({
      total: 2,
      activePauses: 1,
      totalDaysPaused: 10 + 13,
      lastActionDate: day(2026, 7, 8),
    })
  })

  it('offers a resume only on the latest pause while it runs', () => {
    expect(isCurrentPause(rows[1], rows, businessDate)).toBe(true)
    expect(isCurrentPause(rows[0], rows, businessDate)).toBe(false)
    expect(isCurrentPause(rows[1], rows, day(2026, 7, 21))).toBe(false)
  })
})

describe('timeline', () => {
  it('numbers only the pauses and places them in the year', () => {
    const rows = actionRows(
      [
        {
          id: 1,
          action: 'PAUSE',
          startDate: [2026, 1, 1],
          endDate: [2026, 1, 31],
        },
        { id: 2, action: 'RESUME', startDate: [2026, 1, 15] },
        {
          id: 3,
          action: 'PAUSE',
          startDate: [2026, 7, 1],
          endDate: [2026, 7, 2],
        },
      ],
      day(2026, 7, 10)
    )
    const bars = timelineBars(rows, day(2026, 7, 10))
    expect(bars.map(b => b.label)).toEqual(['P1', 'P2'])
    expect(bars[0].x).toBe(60)
    // a short pause still gets a visible bar
    expect(bars[1].width).toBeGreaterThanOrEqual(8)
  })

  it('leaves out the pauses of other years', () => {
    const rows = actionRows(
      [
        {
          id: 1,
          action: 'PAUSE',
          startDate: [2025, 6, 1],
          endDate: [2025, 6, 10],
        },
        {
          id: 2,
          action: 'PAUSE',
          startDate: [2026, 6, 1],
          endDate: [2026, 6, 10],
        },
        {
          id: 3,
          action: 'PAUSE',
          startDate: [2025, 12, 20],
          endDate: [2026, 1, 10],
        },
      ],
      day(2026, 7, 10)
    )
    // the 2025 timeline keeps the pause that runs into 2026
    expect(timelineBars(rows, day(2026, 7, 10)).map(b => b.label)).toEqual([
      'P1',
      'P3',
    ])
  })

  it('shows today only in the timeline year', () => {
    expect(todayMarker(2026, day(2026, 1, 1))).toBe(60)
    expect(todayMarker(2025, day(2026, 1, 1))).toBeNull()
  })
})

describe('actionLabel', () => {
  it('turns the action code into words', () => {
    expect(actionLabel('PAUSE')).toBe('Pause')
    expect(actionLabel('UNDO_RESET')).toBe('Undo reset')
  })
})

describe('daysLabel', () => {
  it('uses the singular for one day', () => {
    expect(daysLabel(1)).toBe('1 day')
    expect(daysLabel(0)).toBe('0 days')
    expect(daysLabel(8)).toBe('8 days')
    expect(daysLabel(1, true)).toBe('1+ days')
  })
})

describe('review fixes', () => {
  it('does not offer a resume on a pause that a resume already ended', () => {
    const rows = actionRows(
      [
        {
          id: 1,
          action: 'PAUSE',
          startDate: [2026, 7, 1],
          endDate: [2026, 7, 16],
          effectiveEndDate: [2026, 7, 5],
        },
      ],
      day(2026, 7, 5)
    )
    expect(isCurrentPause(rows[0], rows, day(2026, 7, 5))).toBe(false)
  })

  it('still offers a resume on the last day of a running pause', () => {
    const rows = actionRows(
      [
        {
          id: 1,
          action: 'PAUSE',
          startDate: [2026, 7, 1],
          endDate: [2026, 7, 16],
        },
      ],
      day(2026, 7, 16)
    )
    expect(isCurrentPause(rows[0], rows, day(2026, 7, 16))).toBe(true)
  })

  it('places dates by calendar day', () => {
    // Jul 1st is day 181 of 2026
    expect(todayMarker(2026, day(2026, 7, 1))).toBeCloseTo(
      60 + 181 * (1140 / 365)
    )
  })

  it('keeps a short year-end bar inside the timeline', () => {
    const rows = actionRows(
      [
        {
          id: 1,
          action: 'PAUSE',
          startDate: [2026, 1, 1],
          endDate: [2026, 1, 2],
        },
        {
          id: 2,
          action: 'PAUSE',
          startDate: [2026, 12, 30],
          endDate: [2026, 12, 31],
        },
      ],
      day(2026, 7, 1)
    )
    const bar = timelineBars(rows, day(2026, 7, 1))[1]
    expect(bar.x + bar.width).toBeLessThanOrEqual(1200)
    expect(bar.width).toBeGreaterThanOrEqual(8)
  })

  it('gives the day after a date for the end date minimum', () => {
    expect(dayAfter('2026-07-10')).toBe('2026-07-11')
    expect(dayAfter('2026-12-31')).toBe('2027-01-01')
    expect(dayAfter('')).toBe('')
  })
})
