/**
 * Copyright since 2025 Mifos Initiative
 *
 * This Source Code Form is subject to the terms of the Mozilla Public
 * License, v. 2.0. If a copy of the MPL was not distributed with this
 * file, You can obtain one at http://mozilla.org/MPL/2.0/.
 */
import { useCallback, useEffect, useMemo, useRef, useState } from 'react'
import { useParams } from 'react-router-dom'

import {
  AlertDialog,
  AlertDialogAction,
  AlertDialogCancel,
  AlertDialogContent,
  AlertDialogDescription,
  AlertDialogFooter,
  AlertDialogHeader,
  AlertDialogTitle,
} from '@/components/ui/alert-dialog'
import { Button } from '@/components/ui/button'
import {
  Dialog,
  DialogContent,
  DialogFooter,
  DialogHeader,
  DialogTitle,
} from '@/components/ui/dialog'
import { Input } from '@/components/ui/input'
import { Label } from '@/components/ui/label'
import {
  Table,
  TableBody,
  TableCell,
  TableHead,
  TableHeader,
  TableRow,
} from '@/components/ui/table'
import fineract from '@/lib/axios'
import { currentBusinessDate } from '@/lib/business-date'
import { datatableErrorMessage } from '@/lib/datatables-api'
import {
  formatDate,
  inputToFineractDate,
  todayInputValue,
} from '@/lib/date-utils'
import { cn } from '@/lib/utils'
import {
  ErrorMessage,
  TabMessage,
} from '@/pages/loans/loans-view/loan-view-components'
import {
  formatAmount,
  useLoanView,
} from '@/pages/loans/loans-view/loan-view-shared'

import { faPause, faPlay } from '@fortawesome/free-solid-svg-icons'
import { FontAwesomeIcon } from '@fortawesome/react-fontawesome'

import {
  actionLabel,
  dayAfter,
  daysLabel,
  actionRows,
  delinquencyKpis,
  isCurrentPause,
  parseInputDate,
  sortActions,
  TIMELINE_INNER_WIDTH,
  TIMELINE_PADDING_LEFT,
  timelineBars,
  timelineYear,
  todayMarker,
  type DelinquencyActionFilter,
  type DelinquencyActionStatus,
  type InstallmentLevelDelinquency,
  type LoanDelinquencyAction,
  type LoanDelinquencyTag,
} from './delinquency'

type DelinquencyData = {
  tags: LoanDelinquencyTag[]
  actions: LoanDelinquencyAction[]
  installments: InstallmentLevelDelinquency[]
  currencySymbol: string
}

const FILTERS: { value: DelinquencyActionFilter; label: string }[] = [
  { value: 'all', label: 'All' },
  { value: 'active', label: 'Active' },
  { value: 'scheduled', label: 'Scheduled' },
  { value: 'expired', label: 'Expired' },
]

const STATUS_LABEL: Record<DelinquencyActionStatus, string> = {
  active: 'Active',
  scheduled: 'Scheduled',
  expired: 'Expired',
}

const STATUS_PILL: Record<DelinquencyActionStatus, string> = {
  active:
    'bg-emerald-50 text-emerald-700 dark:bg-emerald-950 dark:text-emerald-300',
  scheduled: 'bg-sky-50 text-sky-700 dark:bg-sky-950 dark:text-sky-300',
  expired: 'bg-zinc-100 text-zinc-600 dark:bg-zinc-700 dark:text-zinc-300',
}

const STATUS_DOT: Record<DelinquencyActionStatus, string> = {
  active: 'bg-emerald-500',
  scheduled: 'bg-sky-500',
  expired: 'bg-zinc-400',
}

/** The colors of the pause bars on the timeline */
const STATUS_FILL: Record<DelinquencyActionStatus, string> = {
  active: '#10b981',
  scheduled: '#0ea5e9',
  expired: '#a1a1aa',
}

const MONTHS = [
  'Jan',
  'Feb',
  'Mar',
  'Apr',
  'May',
  'Jun',
  'Jul',
  'Aug',
  'Sep',
  'Oct',
  'Nov',
  'Dec',
]

const DATE_FORMAT = 'dd MMMM yyyy'

/** createdOn is a date-time: [y, m, d, h, min, s] or an ISO string */
const formatDateTime = (value: unknown) => {
  if (Array.isArray(value) && value.length >= 3) {
    const [y, m, d, h = 0, min = 0, s = 0] = value as number[]
    return new Date(y, m - 1, d, h, min, s).toLocaleString()
  }
  if (typeof value === 'string' && value) {
    const date = new Date(value)
    return Number.isNaN(date.getTime()) ? value : date.toLocaleString()
  }
  return '—'
}

/**
 * Loan account > Delinquency Tags tab, as in the Angular web app: the loan's
 * delinquency actions (pauses and resumes) with a timeline of the pauses,
 * the delinquency classifications the loan went through, and the
 * installment-level delinquency. A pause can be added, and resumed early.
 */
const LoansDelinquencyTagsTab = () => {
  const { loanId } = useParams()
  const { canCreateDelinquencyAction } = useLoanView()

  const [data, setData] = useState<DelinquencyData | null>(null)
  const [error, setError] = useState<string | null>(null)
  const [businessDateValue, setBusinessDateValue] = useState<string | null>(
    null
  )
  const [filter, setFilter] = useState<DelinquencyActionFilter>('all')

  const [pauseOpen, setPauseOpen] = useState(false)
  const [pauseStart, setPauseStart] = useState('')
  const [pauseEnd, setPauseEnd] = useState('')
  const [resumeOpen, setResumeOpen] = useState(false)
  const [submitting, setSubmitting] = useState(false)
  const [actionError, setActionError] = useState<string | null>(null)
  // set when an action was saved but the list could not be reloaded
  const [refreshError, setRefreshError] = useState<string | null>(null)

  // set when the business date could not be read: Pause and Resume stay off,
  // since Fineract only accepts a resume dated on the business date
  const [businessDateFailed, setBusinessDateFailed] = useState(false)
  const loadBusinessDate = useCallback(async () => {
    setBusinessDateFailed(false)
    try {
      // null means business dates are turned off, so today is the business date
      const value = await currentBusinessDate()
      return value ?? todayInputValue()
    } catch {
      setBusinessDateFailed(true)
      return null
    }
  }, [])

  useEffect(() => {
    let active = true
    loadBusinessDate().then(value => {
      if (active && value) setBusinessDateValue(value)
    })
    return () => {
      active = false
    }
  }, [loadBusinessDate])

  const retryBusinessDate = async () => {
    const value = await loadBusinessDate()
    if (value) setBusinessDateValue(value)
  }

  // the loan on screen, so a reload that finishes after a switch is dropped
  const loanRef = useRef(loanId)
  useEffect(() => {
    loanRef.current = loanId
  }, [loanId])

  const fetchActions = useCallback(
    () =>
      fineract
        .get<LoanDelinquencyAction[]>(`v1/loans/${loanId}/delinquency-actions`)
        .then(res => sortActions(res.data ?? [])),
    [loanId]
  )

  useEffect(() => {
    if (!loanId) return
    let cancelled = false
    setData(null)
    setError(null)
    Promise.all([
      fineract.get<LoanDelinquencyTag[]>(`v1/loans/${loanId}/delinquencytags`),
      // the delinquency figures of the loan, as the Angular web app reads them
      fineract.get<{
        currency?: { displaySymbol?: string }
        delinquent?: {
          installmentLevelDelinquency?: InstallmentLevelDelinquency[]
        }
      }>(`v1/loans/${loanId}`, {
        params: {
          associations: 'collection',
          exclude: 'guarantors,futureSchedule',
        },
      }),
      fetchActions(),
    ])
      .then(([tags, loan, actions]) => {
        if (cancelled) return
        setData({
          tags: tags.data ?? [],
          actions,
          installments: loan.data.delinquent?.installmentLevelDelinquency ?? [],
          currencySymbol: loan.data.currency?.displaySymbol ?? '',
        })
      })
      .catch(e => {
        if (cancelled) return
        setError(
          datatableErrorMessage(e) ??
            'Could not load the delinquency details of this loan.'
        )
      })
    return () => {
      cancelled = true
    }
  }, [loanId, fetchActions])

  const businessDate = useMemo(
    () => parseInputDate(businessDateValue),
    [businessDateValue]
  )
  const rows = useMemo(
    () => actionRows(data?.actions ?? [], businessDate),
    [data, businessDate]
  )
  const filteredRows =
    filter === 'all' ? rows : rows.filter(row => row.status === filter)
  const kpis = delinquencyKpis(rows)
  const bars = timelineBars(rows, businessDate)
  const year = timelineYear(rows, businessDate)
  const today = todayMarker(year, businessDate)
  const maxDuration = Math.max(1, ...rows.map(row => row.durationDays))
  const currentPause = rows.find(row => isCurrentPause(row, rows, businessDate))
  const pauseActiveToday = rows.some(
    row => row.action === 'PAUSE' && row.status === 'active'
  )

  const reloadActions = async () => {
    const requestedFor = loanId
    setRefreshError(null)
    try {
      const actions = await fetchActions()
      if (loanRef.current !== requestedFor) return
      setData(prev => (prev ? { ...prev, actions } : prev))
    } catch (e) {
      if (loanRef.current !== requestedFor) return
      setRefreshError(
        datatableErrorMessage(e) ??
          'The action was saved, but the list could not be reloaded.'
      )
    }
  }

  const sendAction = async (payload: Record<string, unknown>) => {
    setSubmitting(true)
    setActionError(null)
    try {
      await fineract.post(`v1/loans/${loanId}/delinquency-actions`, {
        locale: 'en',
        dateFormat: DATE_FORMAT,
        ...payload,
      })
    } catch (e) {
      setActionError(
        datatableErrorMessage(e) ?? 'The delinquency action failed.'
      )
      setSubmitting(false)
      return false
    }
    // the action is saved: a failed reload must not offer to send it again
    await reloadActions()
    setSubmitting(false)
    return true
  }

  const openPause = () => {
    setActionError(null)
    setPauseStart(businessDateValue ?? '')
    setPauseEnd('')
    setPauseOpen(true)
  }

  const submitPause = async () => {
    const ok = await sendAction({
      action: 'pause',
      startDate: inputToFineractDate(pauseStart),
      endDate: inputToFineractDate(pauseEnd),
    })
    if (ok) setPauseOpen(false)
  }

  // Fineract only takes a resume on the current business date
  const submitResume = async () => {
    if (!businessDateValue) return
    const ok = await sendAction({
      action: 'resume',
      startDate: inputToFineractDate(businessDateValue),
    })
    if (ok) setResumeOpen(false)
  }

  if (error) return <ErrorMessage>{error}</ErrorMessage>
  if (!data) return <TabMessage>Loading...</TabMessage>

  // both actions are dated from the business date, so wait until it is known
  const canPause =
    canCreateDelinquencyAction && !!businessDateValue && !currentPause
  const canResume = canCreateDelinquencyAction && !!businessDateValue

  return (
    <div className="space-y-8">
      {/* key figures */}
      <div className="flex flex-wrap items-center gap-x-10 gap-y-4 rounded-lg border border-zinc-200 p-4 dark:border-zinc-700">
        {(
          [
            ['Total Actions', String(kpis.total)],
            ['Active Pause', String(kpis.activePauses)],
            ['Total Days Paused', daysLabel(kpis.totalDaysPaused)],
            [
              'Last Action',
              kpis.lastActionDate ? formatDate(kpis.lastActionDate) : '—',
            ],
          ] as const
        ).map(([label, value]) => (
          <div key={label} className="space-y-1">
            <div className="text-xs uppercase tracking-wide text-zinc-500 dark:text-zinc-400">
              {label}
            </div>
            <div className="text-lg font-semibold tabular-nums">{value}</div>
          </div>
        ))}
        {pauseActiveToday && (
          <span className="ml-auto inline-flex items-center gap-2 rounded-full bg-amber-50 px-3 py-1 text-sm font-medium text-amber-700 dark:bg-amber-950 dark:text-amber-300">
            <span className="h-2 w-2 rounded-full bg-amber-500" />
            Pause Active
          </span>
        )}
      </div>

      {/* pause timeline */}
      {bars.length > 0 && (
        <section className="space-y-2">
          <div className="flex flex-wrap items-center justify-between gap-2">
            <h3 className="text-base font-semibold">Pause Timeline · {year}</h3>
            <div className="flex gap-4 text-xs text-zinc-500 dark:text-zinc-400">
              {(['active', 'scheduled', 'expired'] as const).map(status => (
                <span key={status} className="flex items-center gap-1.5">
                  <span
                    className="h-2.5 w-2.5 rounded-sm"
                    style={{ backgroundColor: STATUS_FILL[status] }}
                  />
                  {STATUS_LABEL[status]}
                </span>
              ))}
            </div>
          </div>
          <svg
            viewBox="0 0 1200 170"
            preserveAspectRatio="none"
            className="h-40 w-full text-zinc-500 dark:text-zinc-400"
            role="img"
            aria-label={`Pause timeline for ${year}`}
          >
            <text x="6" y="92" className="fill-current text-[13px]">
              Pauses
            </text>
            {Array.from({ length: 13 }, (_, i) => {
              const x = TIMELINE_PADDING_LEFT + (i * TIMELINE_INNER_WIDTH) / 12
              return (
                <line
                  key={i}
                  x1={x}
                  x2={x}
                  y1={28}
                  y2={130}
                  className="stroke-zinc-200 dark:stroke-zinc-700"
                />
              )
            })}
            <line
              x1={TIMELINE_PADDING_LEFT}
              x2={1200}
              y1={130}
              y2={130}
              className="stroke-zinc-300 dark:stroke-zinc-600"
            />
            {MONTHS.map((name, i) => (
              <text
                key={name}
                x={
                  TIMELINE_PADDING_LEFT +
                  (i * TIMELINE_INNER_WIDTH) / 12 +
                  TIMELINE_INNER_WIDTH / 24
                }
                y={152}
                textAnchor="middle"
                className="fill-current text-[12px]"
              >
                {name}
              </text>
            ))}
            {bars.map(bar => (
              <g key={bar.label}>
                <rect
                  x={bar.x}
                  y={68}
                  width={bar.width}
                  height={40}
                  rx={4}
                  fill={STATUS_FILL[bar.status]}
                >
                  <title>{bar.tooltip}</title>
                </rect>
                <text
                  x={bar.midX}
                  y={92}
                  textAnchor="middle"
                  className="fill-white text-[12px] font-semibold"
                >
                  {bar.label}
                </text>
              </g>
            ))}
            {today !== null && (
              <>
                <line
                  x1={today}
                  x2={today}
                  y1={28}
                  y2={140}
                  strokeDasharray="4 3"
                  className="stroke-red-500"
                />
                <text
                  x={today}
                  y={22}
                  textAnchor="middle"
                  className="fill-red-500 text-[12px]"
                >
                  Today
                </text>
              </>
            )}
          </svg>
        </section>
      )}

      {/* delinquency actions */}
      <section className="space-y-3">
        <div className="flex flex-wrap items-center justify-between gap-3">
          <div className="flex flex-wrap items-center gap-3">
            <span className="text-sm text-zinc-600 dark:text-zinc-300">
              Total Records: <strong>{filteredRows.length}</strong>
            </span>
            {rows.length > 0 && (
              <div
                className="flex gap-1"
                role="group"
                aria-label="Filter by status"
              >
                {FILTERS.map(option => (
                  <Button
                    key={option.value}
                    type="button"
                    size="sm"
                    variant={filter === option.value ? 'default' : 'outline'}
                    aria-pressed={filter === option.value}
                    onClick={() => setFilter(option.value)}
                  >
                    {option.label}
                  </Button>
                ))}
              </div>
            )}
          </div>
          {canPause && (
            <Button type="button" onClick={openPause}>
              <FontAwesomeIcon icon={faPause} />
              Pause Delinquency Classification
            </Button>
          )}
        </div>

        {actionError && !pauseOpen && !resumeOpen && (
          <ErrorMessage>{actionError}</ErrorMessage>
        )}

        {businessDateFailed && (
          <div className="flex flex-wrap items-center gap-3">
            <ErrorMessage>
              Could not read the business date, so pausing and resuming are
              turned off.
            </ErrorMessage>
            <Button
              type="button"
              variant="outline"
              size="sm"
              onClick={retryBusinessDate}
            >
              Retry
            </Button>
          </div>
        )}

        {refreshError && (
          <div className="flex flex-wrap items-center gap-3">
            <ErrorMessage>{refreshError}</ErrorMessage>
            <Button
              type="button"
              variant="outline"
              size="sm"
              onClick={reloadActions}
            >
              Reload
            </Button>
          </div>
        )}

        {rows.length === 0 ? (
          <div className="rounded-lg border border-dashed border-zinc-300 py-10 text-center dark:border-zinc-600">
            <FontAwesomeIcon
              icon={faPause}
              className="text-2xl text-zinc-400"
            />
            <h4 className="mt-3 font-semibold">No Delinquency Actions</h4>
            <p className="text-sm text-zinc-500 dark:text-zinc-400">
              No delinquency actions have been recorded for this loan.
            </p>
          </div>
        ) : (
          <Table>
            <TableHeader>
              <TableRow>
                <TableHead>Id</TableHead>
                <TableHead>Action</TableHead>
                <TableHead>Status</TableHead>
                <TableHead>Start Date</TableHead>
                <TableHead>End Date</TableHead>
                <TableHead>Duration</TableHead>
                <TableHead>Created On</TableHead>
                <TableHead>Actions</TableHead>
              </TableRow>
            </TableHeader>
            <TableBody>
              {filteredRows.map(row => (
                <TableRow key={row.id}>
                  <TableCell className="text-zinc-500">#{row.id}</TableCell>
                  <TableCell>
                    <span
                      className={cn(
                        'inline-flex items-center gap-1.5 rounded-md px-2 py-0.5 text-sm font-medium',
                        row.action === 'RESUME'
                          ? 'bg-emerald-50 text-emerald-700 dark:bg-emerald-950 dark:text-emerald-300'
                          : 'bg-sky-50 text-sky-700 dark:bg-sky-950 dark:text-sky-300'
                      )}
                    >
                      <FontAwesomeIcon
                        icon={row.action === 'RESUME' ? faPlay : faPause}
                        className="text-xs"
                      />
                      {actionLabel(row.action)}
                    </span>
                  </TableCell>
                  <TableCell>
                    <span
                      className={cn(
                        'inline-flex items-center gap-1.5 rounded-full px-2 py-0.5 text-xs font-medium',
                        STATUS_PILL[row.status]
                      )}
                    >
                      <span
                        className={cn(
                          'h-1.5 w-1.5 rounded-full',
                          STATUS_DOT[row.status]
                        )}
                      />
                      {STATUS_LABEL[row.status]}
                    </span>
                  </TableCell>
                  <TableCell>{formatDate(row.start)}</TableCell>
                  <TableCell>
                    {!row.hasEndDate ? (
                      '—'
                    ) : row.end ? (
                      formatDate(row.end)
                    ) : (
                      <span className="text-zinc-500">Ongoing</span>
                    )}
                  </TableCell>
                  <TableCell>
                    {row.hasEndDate ? (
                      <div className="flex items-center gap-2">
                        <span className="tabular-nums">
                          {daysLabel(row.durationDays, row.isOngoing)}
                        </span>
                        <span className="h-1.5 w-16 overflow-hidden rounded-full bg-zinc-100 dark:bg-zinc-700">
                          <span
                            className="block h-full rounded-full"
                            style={{
                              width: `${Math.round((row.durationDays / maxDuration) * 100)}%`,
                              backgroundColor: STATUS_FILL[row.status],
                            }}
                          />
                        </span>
                      </div>
                    ) : (
                      '—'
                    )}
                  </TableCell>
                  <TableCell>{formatDateTime(row.raw.createdOn)}</TableCell>
                  <TableCell>
                    {canResume && currentPause?.id === row.id && (
                      <Button
                        type="button"
                        variant="ghost"
                        size="sm"
                        title="Resume Delinquency Classification"
                        aria-label="Resume Delinquency Classification"
                        onClick={() => {
                          setActionError(null)
                          setResumeOpen(true)
                        }}
                      >
                        <FontAwesomeIcon icon={faPlay} />
                      </Button>
                    )}
                  </TableCell>
                </TableRow>
              ))}
              {filteredRows.length === 0 && (
                <TableRow>
                  <TableCell
                    colSpan={8}
                    className="py-6 text-center text-zinc-500"
                  >
                    No records match the selected filter.
                  </TableCell>
                </TableRow>
              )}
            </TableBody>
          </Table>
        )}
      </section>

      {/* delinquency classifications */}
      {data.tags.length > 0 && (
        <section className="space-y-2">
          <h3 className="text-base font-semibold">Loan Delinquency Tags</h3>
          <Table>
            <TableHeader>
              <TableRow>
                <TableHead>Delinquency Classification</TableHead>
                <TableHead>Added On</TableHead>
                <TableHead>Lifted On</TableHead>
              </TableRow>
            </TableHeader>
            <TableBody>
              {data.tags.map(tag => {
                const range = tag.delinquencyRange
                return (
                  <TableRow key={tag.id}>
                    <TableCell>
                      {range?.classification}{' '}
                      <span className="text-zinc-500">
                        (
                        {range?.maximumAgeDays
                          ? `${range.minimumAgeDays} - ${range.maximumAgeDays}`
                          : range?.minimumAgeDays}
                        )
                      </span>
                    </TableCell>
                    <TableCell>{formatDate(tag.addedOnDate)}</TableCell>
                    <TableCell>{formatDate(tag.liftedOnDate)}</TableCell>
                  </TableRow>
                )
              })}
            </TableBody>
          </Table>
        </section>
      )}

      {/* installment-level delinquency */}
      {data.installments.length > 0 && (
        <section className="space-y-2">
          <h3 className="text-base font-semibold">
            Loan Delinquency Installment Tags
          </h3>
          <Table>
            <TableHeader>
              <TableRow>
                <TableHead>Delinquency Classification</TableHead>
                <TableHead className="text-right">Days</TableHead>
                <TableHead className="text-right">Amount</TableHead>
              </TableRow>
            </TableHeader>
            <TableBody>
              {data.installments.map((item, index) => (
                <TableRow key={item.rangeId ?? index}>
                  <TableCell>{item.classification}</TableCell>
                  <TableCell className="text-right tabular-nums">
                    {item.minimumAgeDays}
                  </TableCell>
                  <TableCell className="text-right tabular-nums">
                    {data.currencySymbol}
                    {formatAmount(item.delinquentAmount)}
                  </TableCell>
                </TableRow>
              ))}
            </TableBody>
          </Table>
        </section>
      )}

      {/* pause dialog */}
      <Dialog
        open={pauseOpen}
        onOpenChange={open => !submitting && setPauseOpen(open)}
      >
        <DialogContent>
          <DialogHeader>
            <DialogTitle>Loan Delinquency Actions</DialogTitle>
          </DialogHeader>
          <div className="grid gap-4 sm:grid-cols-2">
            <div className="space-y-2">
              <Label htmlFor="delinquency-pause-start">Start Date*</Label>
              <Input
                id="delinquency-pause-start"
                type="date"
                min="2000-01-01"
                max="2100-01-01"
                value={pauseStart}
                onChange={e => setPauseStart(e.target.value)}
              />
            </div>
            <div className="space-y-2">
              <Label htmlFor="delinquency-pause-end">End Date*</Label>
              <Input
                id="delinquency-pause-end"
                type="date"
                min={dayAfter(pauseStart) || '2000-01-01'}
                max="2100-01-01"
                value={pauseEnd}
                onChange={e => setPauseEnd(e.target.value)}
              />
            </div>
          </div>
          {pauseStart && pauseEnd && pauseEnd <= pauseStart && (
            <p className="text-sm text-red-600 dark:text-red-400">
              The end date must be after the start date: a pause lasts at least
              one day.
            </p>
          )}
          {actionError && <ErrorMessage>{actionError}</ErrorMessage>}
          <DialogFooter>
            <Button
              type="button"
              variant="outline"
              disabled={submitting}
              onClick={() => setPauseOpen(false)}
            >
              Cancel
            </Button>
            <Button
              type="button"
              disabled={
                submitting || !pauseStart || !pauseEnd || pauseEnd <= pauseStart
              }
              onClick={submitPause}
            >
              {submitting ? 'Submitting...' : 'Submit'}
            </Button>
          </DialogFooter>
        </DialogContent>
      </Dialog>

      {/* resume confirmation */}
      <AlertDialog
        open={resumeOpen}
        onOpenChange={open => !submitting && setResumeOpen(open)}
      >
        <AlertDialogContent>
          <AlertDialogHeader>
            <AlertDialogTitle>Loan Delinquency Classification</AlertDialogTitle>
            <AlertDialogDescription>
              Are you sure you want to resume the delinquency classification for
              loan {loanId}?
            </AlertDialogDescription>
          </AlertDialogHeader>
          {actionError && <ErrorMessage>{actionError}</ErrorMessage>}
          <AlertDialogFooter>
            <AlertDialogCancel disabled={submitting}>Cancel</AlertDialogCancel>
            <AlertDialogAction
              disabled={submitting}
              onClick={e => {
                // keep the dialog open until the request finishes
                e.preventDefault()
                submitResume()
              }}
            >
              {submitting ? 'Resuming...' : 'Confirm'}
            </AlertDialogAction>
          </AlertDialogFooter>
        </AlertDialogContent>
      </AlertDialog>
    </div>
  )
}

export default LoansDelinquencyTagsTab
