/**
 * Copyright since 2025 Mifos Initiative
 *
 * This Source Code Form is subject to the terms of the Mozilla Public
 * License, v. 2.0. If a copy of the MPL was not distributed with this
 * file, You can obtain one at http://mozilla.org/MPL/2.0/.
 */
import { describe, expect, it } from 'vitest'

import {
  boardTimeline,
  creditOriginationError,
  normalizeCreditOriginationBoard,
  normalizeLocalDate,
  normalizeTimestamp,
  sortedScoreComponents,
  stageLabel,
  stageStatusLabel,
} from '../credit-origination'

const board = {
  creditApplicationId: 7,
  clientId: 3,
  currentStage: 'PARAMETRIC_SCORE',
  responsibleStaffId: null,
  stages: [
    {
      code: 'ONBOARDING',
      status: 'COMPLETED',
      enteredOn: '2026-11-01T10:00:00Z',
      completedOn: '2026-11-02T10:00:00Z',
      lastUpdatedOn: '2026-11-02T10:00:00Z',
      details: { source: 'm_credit_origination_stage_event' },
    },
    {
      code: 'PARAMETRIC_SCORE',
      status: 'CURRENT',
      enteredOn: '2026-11-03T10:00:00Z',
      pendingRequirements: ['SYNTAGE'],
      scoreComponents: [
        { code: 'SYNTAGE', required: true, status: 'PENDING' },
        { code: 'SAT', required: true, status: 'COMPLETED' },
        { code: 'RUG', required: false, status: 'UNAVAILABLE' },
      ],
    },
  ],
  currentStageAging: {
    status: 'STALLED',
    daysInStage: 12,
    thresholdDays: 7,
    businessDate: [2026, 11, 15],
  },
}

describe('normalizeCreditOriginationBoard', () => {
  it('accepts a valid board', () => {
    const result = normalizeCreditOriginationBoard(board)
    expect(result?.creditApplicationId).toBe(7)
    // no loan id on the board: the application id is the loan id
    expect(result?.loanId).toBe(7)
    expect(result?.stages).toHaveLength(2)
    expect(result?.currentStageAging?.businessDate).toBe('2026-11-15')
    // the field is there but empty: no loan officer is assigned
    expect(result?.responsibleStaffName).toBeNull()
  })

  it('does not call an officer with a known id unassigned', () => {
    const result = normalizeCreditOriginationBoard({
      ...board,
      responsibleStaffId: 42,
    })
    expect(result?.responsibleStaffId).toBe(42)
    expect(result?.responsibleStaffName).toBeUndefined()
  })

  it('rejects a board it cannot trust', () => {
    expect(normalizeCreditOriginationBoard(null)).toBeNull()
    expect(
      normalizeCreditOriginationBoard({ ...board, clientId: 0 })
    ).toBeNull()
    expect(
      normalizeCreditOriginationBoard({ ...board, stages: [{ code: 1 }] })
    ).toBeNull()
    expect(
      normalizeCreditOriginationBoard({ ...board, currentStageAging: {} })
    ).toBeNull()
  })

  it('keeps unknown codes and gives them neutral labels', () => {
    const result = normalizeCreditOriginationBoard({
      ...board,
      stages: [{ code: 'NEW_STAGE', status: 'ODD' }],
    })
    expect(result?.stages[0].code).toBe('NEW_STAGE')
    expect(stageLabel('NEW_STAGE')).toBe('Unrecognized stage')
    expect(stageStatusLabel('ODD')).toBe('Unrecognized status')
  })
})

describe('dates', () => {
  it('reads epoch seconds and ISO timestamps', () => {
    expect(normalizeTimestamp(0)).toBe('1970-01-01T00:00:00.000Z')
    expect(normalizeTimestamp('2026-11-01T10:00:00Z')).toBe(
      '2026-11-01T10:00:00Z'
    )
    expect(normalizeTimestamp('nope')).toBeNull()
  })

  it('reads local dates as arrays or text', () => {
    expect(normalizeLocalDate([2026, 1, 5])).toBe('2026-01-05')
    expect(normalizeLocalDate('2026-01-05')).toBe('2026-01-05')
    expect(normalizeLocalDate('05/01/2026')).toBeNull()
  })
})

describe('board helpers', () => {
  const result = normalizeCreditOriginationBoard(board)!

  it('lists the score components in display order', () => {
    expect(sortedScoreComponents(result)?.map(c => c.code)).toEqual([
      'SAT',
      'RUG',
      'SYNTAGE',
    ])
  })

  it('lists the timestamps newest first, without repeating a completion', () => {
    expect(boardTimeline(result).map(e => `${e.stage} ${e.kind}`)).toEqual([
      'PARAMETRIC_SCORE entered',
      'ONBOARDING completed',
      'ONBOARDING entered',
    ])
  })
})

describe('creditOriginationError', () => {
  it('maps the HTTP status', () => {
    expect(creditOriginationError({ response: { status: 401 } })).toBe(
      'unauthorized'
    )
    expect(creditOriginationError({ response: { status: 403 } })).toBe(
      'forbidden'
    )
    expect(creditOriginationError({ response: { status: 404 } })).toBe(
      'not-found'
    )
    expect(creditOriginationError({ request: {} })).toBe('network')
    expect(creditOriginationError({ response: { status: 500 } })).toBe(
      'generic'
    )
  })
})

describe('review fixes', () => {
  it('treats inherited keys as unknown codes', () => {
    expect(stageLabel('__proto__')).toBe('Unrecognized stage')
    expect(stageLabel('toString')).toBe('Unrecognized stage')
    expect(stageStatusLabel('constructor')).toBe('Unrecognized status')
  })

  it('does not list a completion again when only the format differs', () => {
    const result = normalizeCreditOriginationBoard({
      ...board,
      stages: [
        {
          code: 'ONBOARDING',
          status: 'COMPLETED',
          enteredOn: '2026-11-01T10:00:00Z',
          completedOn: '2026-11-02T10:00:00Z',
          lastUpdatedOn: '2026-11-02T10:00:00.000Z',
        },
      ],
    })!
    expect(boardTimeline(result).map(e => e.kind)).toEqual([
      'completed',
      'entered',
    ])
  })
})
