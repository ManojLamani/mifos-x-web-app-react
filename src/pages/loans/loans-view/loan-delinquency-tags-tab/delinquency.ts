/**
 * Copyright since 2025 Mifos Initiative
 *
 * This Source Code Form is subject to the terms of the Mozilla Public
 * License, v. 2.0. If a copy of the MPL was not distributed with this
 * file, You can obtain one at http://mozilla.org/MPL/2.0/.
 */

/** A date as Fineract sends it: [year, month, day] or yyyy-MM-dd */
export type FineractDate = number[] | string | null | undefined

/** One entry of GET /loans/{loanId}/delinquency-actions */
export type LoanDelinquencyAction = {
  id: number
  action: string
  startDate?: FineractDate
  endDate?: FineractDate
  /** Set when a pause was ended early by a RESUME */
  effectiveEndDate?: FineractDate
  createdOn?: FineractDate | string
  createdById?: number
}

/** One entry of GET /loans/{loanId}/delinquencytags */
export type LoanDelinquencyTag = {
  id: number
  delinquencyRange?: {
    classification?: string
    minimumAgeDays?: number
    maximumAgeDays?: number
  }
  addedOnDate?: FineractDate
  liftedOnDate?: FineractDate
}

/** One entry of delinquent.installmentLevelDelinquency on the loan */
export type InstallmentLevelDelinquency = {
  rangeId?: number
  classification?: string
  minimumAgeDays?: number
  maximumAgeDays?: number
  delinquentAmount?: number
}

export type DelinquencyActionStatus = 'active' | 'scheduled' | 'expired'
export type DelinquencyActionFilter = 'all' | DelinquencyActionStatus

export type DelinquencyActionRow = {
  raw: LoanDelinquencyAction
  id: number
  action: string
  start: Date
  /** The end date the action was recorded with, as the table shows it */
  end: Date | null
  /**
   * When the action stopped applying: the end date, or for a pause ended
   * early, the date it was resumed
   */
  effectiveEnd: Date | null
  /** Whether the action type has an end date at all */
  hasEndDate: boolean
  status: DelinquencyActionStatus
  isOngoing: boolean
  durationDays: number
}

export type DelinquencyTimelineBar = {
  label: string
  status: DelinquencyActionStatus
  x: number
  width: number
  midX: number
  tooltip: string
}

const MS_PER_DAY = 86_400_000
export const TIMELINE_PADDING_LEFT = 60
export const TIMELINE_INNER_WIDTH = 1140

/** Actions that record a moment rather than a window, so they have no end date */
const POINT_IN_TIME_ACTIONS = ['RESUME', 'ENABLE', 'UNDO_RESET']

/** A Fineract date as a local Date at midnight, or null */
export const parseFineractDate = (value: unknown): Date | null => {
  if (Array.isArray(value) && value.length >= 3) {
    return new Date(Number(value[0]), Number(value[1]) - 1, Number(value[2]))
  }
  if (typeof value === 'string') {
    const ymd = /^(\d{4})-(\d{2})-(\d{2})/.exec(value)
    if (ymd) return new Date(+ymd[1], +ymd[2] - 1, +ymd[3])
    const parsed = new Date(value)
    if (!Number.isNaN(parsed.getTime())) {
      return new Date(parsed.getFullYear(), parsed.getMonth(), parsed.getDate())
    }
  }
  return null
}

/** A yyyy-MM-dd value as a local Date at midnight, or null */
export const parseInputDate = (value?: string | null): Date | null =>
  value ? parseFineractDate(value) : null

const sameOrBefore = (a: Date, b: Date) => a.getTime() <= b.getTime()

export const actionStatus = (
  start: Date,
  end: Date | null,
  businessDate: Date | null
): DelinquencyActionStatus => {
  if (!businessDate) return 'active'
  if (businessDate.getTime() < start.getTime()) return 'scheduled'
  if (end && businessDate.getTime() > end.getTime()) return 'expired'
  return 'active'
}

/** Sorts the actions oldest first, as the Angular web app does */
export const sortActions = (actions: LoanDelinquencyAction[]) =>
  [...actions].sort(
    (a, b) =>
      (parseFineractDate(a.startDate)?.getTime() ?? 0) -
      (parseFineractDate(b.startDate)?.getTime() ?? 0)
  )

/**
 * The date a RESUME recorded after this pause ended it early, if one did.
 * Fineract does not always send effectiveEndDate, so the resume actions are
 * read instead.
 */
const resumeDateOf = (
  pause: LoanDelinquencyAction,
  start: Date,
  end: Date | null,
  actions: LoanDelinquencyAction[]
): Date | null => {
  if (pause.action !== 'PAUSE') return null
  const resumes = actions
    .filter(item => item.action === 'RESUME' && item.id > pause.id)
    .map(item => parseFineractDate(item.startDate))
    .filter(
      (date): date is Date =>
        !!date && sameOrBefore(start, date) && (!end || sameOrBefore(date, end))
    )
    .sort((a, b) => a.getTime() - b.getTime())
  return resumes[0] ?? null
}

/**
 * The actions with what the tab shows for each: dates, status, and duration.
 * Both boundary days count (a pause from Jul 1st to Jul 16th lasts 16 days),
 * except for a pause ended by a RESUME, since the loan is already active
 * again on the resume date.
 */
export const actionRows = (
  actions: LoanDelinquencyAction[],
  businessDate: Date | null
): DelinquencyActionRow[] =>
  actions.map(item => {
    const isPointInTime = POINT_IN_TIME_ACTIONS.includes(item.action)
    const isReschedule = item.action === 'RESCHEDULE'
    const start =
      parseFineractDate(item.startDate) ?? businessDate ?? new Date()
    const end = isPointInTime
      ? null
      : parseFineractDate(item.effectiveEndDate ?? item.endDate)
    const resumedOn =
      isPointInTime || item.effectiveEndDate
        ? null
        : resumeDateOf(item, start, end, actions)
    const isResumedPause =
      item.action === 'PAUSE' && (!!item.effectiveEndDate || !!resumedOn)
    const effectiveEnd = resumedOn ?? end
    const reference = effectiveEnd ?? businessDate ?? start
    const elapsed = Math.round(
      (reference.getTime() - start.getTime()) / MS_PER_DAY
    )
    // the loan is active again from the resume date itself
    const status =
      isResumedPause &&
      effectiveEnd &&
      businessDate &&
      sameOrBefore(effectiveEnd, businessDate)
        ? 'expired'
        : actionStatus(start, effectiveEnd, businessDate)
    return {
      raw: item,
      id: item.id,
      action: item.action,
      start,
      end,
      effectiveEnd,
      hasEndDate: !isPointInTime && !isReschedule,
      status,
      isOngoing: !effectiveEnd && status === 'active',
      durationDays: Math.max(1, isResumedPause ? elapsed : elapsed + 1),
    }
  })

export const delinquencyKpis = (rows: DelinquencyActionRow[]) => {
  const pauses = rows.filter(row => row.action === 'PAUSE')
  const last = rows.reduce<DelinquencyActionRow | null>(
    (latest, row) =>
      !latest || row.start.getTime() > latest.start.getTime() ? row : latest,
    null
  )
  return {
    total: rows.length,
    activePauses: pauses.filter(row => row.status === 'active').length,
    totalDaysPaused: pauses.reduce((sum, row) => sum + row.durationDays, 0),
    lastActionDate: last?.start ?? null,
  }
}

/**
 * Whether a pause is in force on the business date and is the latest action:
 * then the tab offers Resume instead of a new pause.
 */
export const isCurrentPause = (
  row: DelinquencyActionRow,
  rows: DelinquencyActionRow[],
  businessDate: Date | null
) => {
  const latest = rows[rows.length - 1]
  if (!latest || latest.id !== row.id || row.action !== 'PAUSE') return false
  // a pause that has already ended (by a resume) cannot be resumed again
  if (row.status !== 'active') return false
  const today = businessDate ?? new Date()
  return (
    sameOrBefore(row.start, today) &&
    (!row.effectiveEnd || sameOrBefore(today, row.effectiveEnd))
  )
}

const isLeapYear = (year: number) =>
  (year % 4 === 0 && year % 100 !== 0) || year % 400 === 0

const clamp = (value: number, min: number, max: number) =>
  Math.min(Math.max(value, min), max)

/**
 * Calendar days from Jan 1st of the year to the date. Counted on UTC dates, so
 * a daylight-saving change in between does not lose a day.
 */
const dayOfYear = (date: Date, year: number) =>
  Math.round(
    (Date.UTC(date.getFullYear(), date.getMonth(), date.getDate()) -
      Date.UTC(year, 0, 1)) /
      MS_PER_DAY
  )

const TIMELINE_END = TIMELINE_PADDING_LEFT + TIMELINE_INNER_WIDTH
const MIN_BAR_WIDTH = 8

const shortDate = (date: Date) =>
  date.toLocaleDateString('en-US', { month: 'short', day: '2-digit' })

/** The year the pause timeline shows: that of the first action */
export const timelineYear = (
  rows: DelinquencyActionRow[],
  businessDate: Date | null
) => (rows[0]?.start ?? businessDate ?? new Date()).getFullYear()

/** The pauses as bars on a one-year timeline 1200 units wide */
export const timelineBars = (
  rows: DelinquencyActionRow[],
  businessDate: Date | null
): DelinquencyTimelineBar[] => {
  const year = timelineYear(rows, businessDate)
  const yearStart = new Date(year, 0, 1).getTime()
  const daysInYear = isLeapYear(year) ? 366 : 365
  const pxPerDay = TIMELINE_INNER_WIDTH / daysInYear
  const yearEnd = new Date(year + 1, 0, 1).getTime()
  return (
    rows
      .filter(row => row.action === 'PAUSE')
      // number every pause, so P1, P2... match the order of the table
      .map((row, index) => ({
        row,
        index,
        endRef: row.effectiveEnd ?? businessDate ?? row.start,
      }))
      // only the pauses that overlap the year shown
      .filter(
        ({ row, endRef }) =>
          row.start.getTime() < yearEnd && endRef.getTime() >= yearStart
      )
      .map(({ row, index, endRef }) => {
        const startDay = clamp(dayOfYear(row.start, year), 0, daysInYear)
        const endDay = clamp(dayOfYear(endRef, year), 0, daysInYear)
        const width = Math.max(MIN_BAR_WIDTH, (endDay - startDay) * pxPerDay)
        // a short bar at the end of the year moves left to stay in view
        const x = Math.min(
          TIMELINE_PADDING_LEFT + startDay * pxPerDay,
          TIMELINE_END - width
        )
        const label = `P${index + 1}`
        const endLabel = row.end ? shortDate(row.end) : 'Ongoing'
        return {
          label,
          status: row.status,
          x,
          width,
          midX: x + width / 2,
          tooltip: `${label} · ${shortDate(row.start)} → ${endLabel} (${row.durationDays}d)`,
        }
      })
  )
}

/** Where the business date falls on the timeline, if it is in that year */
export const todayMarker = (year: number, businessDate: Date | null) => {
  if (!businessDate || businessDate.getFullYear() !== year) return null
  const daysInYear = isLeapYear(year) ? 366 : 365
  const day = dayOfYear(businessDate, year)
  return TIMELINE_PADDING_LEFT + day * (TIMELINE_INNER_WIDTH / daysInYear)
}

/** "PAUSE" → "Pause", "UNDO_RESET" → "Undo reset" */
export const actionLabel = (action: string) => {
  const text = action.toLowerCase().replace(/_/g, ' ')
  return text.charAt(0).toUpperCase() + text.slice(1)
}

/** 1 → "1 day", 3 → "3 days"; an ongoing pause reads "3+ days" */
export const daysLabel = (days: number, ongoing = false) =>
  ongoing ? `${days}+ days` : `${days} ${days === 1 ? 'day' : 'days'}`

/** The yyyy-MM-dd day after a yyyy-MM-dd date, or '' for an empty value */
export const dayAfter = (value: string) => {
  const ymd = /^(\d{4})-(\d{2})-(\d{2})$/.exec(value)
  if (!ymd) return ''
  const next = new Date(Date.UTC(+ymd[1], +ymd[2] - 1, +ymd[3] + 1))
  return next.toISOString().slice(0, 10)
}
