/**
 * Copyright since 2025 Mifos Initiative
 *
 * This Source Code Form is subject to the terms of the Mozilla Public
 * License, v. 2.0. If a copy of the MPL was not distributed with this
 * file, You can obtain one at http://mozilla.org/MPL/2.0/.
 */
import { useCallback, useEffect, useState, type ReactNode } from 'react'
import { Link, useParams } from 'react-router-dom'

import { Button } from '@/components/ui/button'
import { Card, CardContent } from '@/components/ui/card'
import fineract from '@/lib/axios'
import { formatDate } from '@/lib/date-utils'
import { cn } from '@/lib/utils'
import { TabMessage } from '@/pages/loans/loans-view/loan-view-components'

import {
  faCheck,
  faCircleExclamation,
  faCircleInfo,
  faExclamation,
  faFileLines,
  faFolderOpen,
  faNoteSticky,
  faRotateRight,
  faUser,
} from '@fortawesome/free-solid-svg-icons'
import { FontAwesomeIcon } from '@fortawesome/react-fontawesome'

import {
  agingLabel,
  boardTimeline,
  componentLabel,
  componentStatusLabel,
  creditOriginationError,
  entrySourceLabel,
  ERROR_MESSAGES,
  normalizeCreditOriginationBoard,
  sortedScoreComponents,
  stageLabel,
  stageStatusLabel,
  TERMINAL_STATUSES,
  type CreditOriginationBoard,
  type CreditOriginationError,
  type CreditOriginationScoreComponent,
} from './credit-origination'

/** A timestamp as "Dec 5, 2026, 10:30:00 AM" */
const formatTimestamp = (value?: string | null) =>
  value
    ? new Date(value).toLocaleString(undefined, {
        dateStyle: 'medium',
        timeStyle: 'medium',
      })
    : 'Not available'

/** Chip colors by stage or component status */
const statusTone = (status?: string | null) => {
  if (status === 'COMPLETED')
    return 'bg-emerald-50 text-emerald-700 border-emerald-200 dark:bg-emerald-950 dark:text-emerald-300 dark:border-emerald-800'
  if (status === 'CURRENT' || status === 'IN_PROGRESS')
    return 'bg-sky-50 text-sky-700 border-sky-200 dark:bg-sky-950 dark:text-sky-300 dark:border-sky-800'
  if (TERMINAL_STATUSES.includes(status ?? ''))
    return 'bg-red-50 text-red-700 border-red-200 dark:bg-red-950 dark:text-red-300 dark:border-red-800'
  return 'bg-zinc-100 text-zinc-600 border-zinc-200 dark:bg-zinc-800 dark:text-zinc-300 dark:border-zinc-700'
}

const Chip = ({ tone, children }: { tone: string; children: ReactNode }) => (
  <span
    className={cn(
      'inline-flex items-center rounded-full border px-2 py-0.5 text-xs font-medium',
      tone
    )}
  >
    {children}
  </span>
)

const Facts = ({ items }: { items: [string, ReactNode][] }) => (
  <dl className="grid grid-cols-[auto_1fr] gap-x-4 gap-y-1.5 text-sm">
    {items.map(([label, value]) => (
      <div key={label} className="contents">
        <dt className="text-zinc-500 dark:text-zinc-400">{label}</dt>
        <dd className="break-words">{value}</dd>
      </div>
    ))}
  </dl>
)

const Note = ({ children }: { children: ReactNode }) => (
  <p className="text-xs text-zinc-500 dark:text-zinc-400">{children}</p>
)

const StateCard = ({
  icon,
  children,
  alert,
}: {
  icon: typeof faCircleInfo
  children: ReactNode
  alert?: boolean
}) => (
  <Card className="shadow-none">
    <CardContent
      role={alert ? 'alert' : 'status'}
      className="flex flex-col items-center gap-3 py-6 text-center text-sm"
    >
      <FontAwesomeIcon
        icon={icon}
        className={cn('text-2xl', alert ? 'text-red-500' : 'text-zinc-400')}
      />
      {children}
    </CardContent>
  </Card>
)

/**
 * Loan account > Credit Origination Status tab, as in the Angular web app: a
 * read-only view of the credit application's origination workflow (its nine
 * stages, the time in the current stage, the responsible staff, the
 * parametric score evidence and the recorded stage timestamps). The board
 * comes from the credit origination module of the savings plugin.
 */
const LoansCreditOriginationStatusTab = () => {
  const { loanId } = useParams()
  const [board, setBoard] = useState<CreditOriginationBoard | null>(null)
  const [loading, setLoading] = useState(true)
  const [error, setError] = useState<CreditOriginationError | null>(null)
  const [selectedCode, setSelectedCode] = useState<string | null>(null)
  const [attempt, setAttempt] = useState(0)
  const reload = useCallback(() => setAttempt(n => n + 1), [])

  const validId = !!loanId && /^[1-9]\d*$/.test(loanId)

  useEffect(() => {
    if (!validId) {
      setLoading(false)
      return
    }
    let cancelled = false
    setLoading(true)
    setError(null)
    setBoard(null)
    fineract
      .get<unknown>(`v2/credit-applications/${loanId}/origination-board`)
      .then(res => {
        if (cancelled) return
        const result = normalizeCreditOriginationBoard(res.data)
        if (!result) {
          setError('invalid')
          return
        }
        setBoard(result)
        setSelectedCode(result.currentStage ?? result.stages[0]?.code ?? null)
      })
      .catch(e => {
        if (!cancelled) setError(creditOriginationError(e))
      })
      .finally(() => {
        if (!cancelled) setLoading(false)
      })
    return () => {
      cancelled = true
    }
  }, [loanId, validId, attempt])

  const header = (
    <div className="flex items-center justify-between gap-3">
      <h3 className="text-lg font-semibold">Credit Origination Status</h3>
      {board && (
        <Button type="button" variant="outline" size="sm" onClick={reload}>
          <FontAwesomeIcon icon={faRotateRight} />
          Refresh
        </Button>
      )}
    </div>
  )

  let body: ReactNode
  if (loading) {
    body = <TabMessage>Loading credit origination status...</TabMessage>
  } else if (error) {
    body = (
      <StateCard icon={faCircleExclamation} alert>
        <p>{ERROR_MESSAGES[error]}</p>
        {error !== 'unauthorized' && error !== 'forbidden' && (
          <Button type="button" variant="outline" size="sm" onClick={reload}>
            Retry
          </Button>
        )}
      </StateCard>
    )
  } else if (!board?.stages.length) {
    body = (
      <StateCard icon={faCircleInfo}>
        <p>No credit origination status is available for this application.</p>
      </StateCard>
    )
  } else {
    body = (
      <Board
        board={board}
        selectedCode={selectedCode}
        onSelect={setSelectedCode}
      />
    )
  }

  return (
    <section className="space-y-4" aria-busy={loading}>
      {header}
      {body}
    </section>
  )
}

const Board = ({
  board,
  selectedCode,
  onSelect,
}: {
  board: CreditOriginationBoard
  selectedCode: string | null
  onSelect: (code: string) => void
}) => {
  const stages = board.stages
  const completed = stages.filter(s => s.status === 'COMPLETED').length
  const selected = stages.find(s => s.code === selectedCode) ?? null
  const scoring = stages.find(s => s.code === 'PARAMETRIC_SCORE')
  const components = sortedScoreComponents(board)
  const timeline = boardTimeline(board)
  const aging = board.currentStageAging
  const isMissing = (component: CreditOriginationScoreComponent) =>
    !!scoring?.pendingRequirements?.includes(component.code)

  return (
    <div className="space-y-4">
      {/* stage tracker */}
      <Card className="gap-3 shadow-none">
        <CardContent className="space-y-3">
          <h4 id="origination-tracker" className="font-semibold">
            Origination workflow
          </h4>
          <ol
            aria-labelledby="origination-tracker"
            className="grid gap-2 sm:grid-cols-3 lg:grid-cols-5 xl:grid-cols-9"
          >
            {stages.map((stage, index) => {
              const current = board.currentStage === stage.code
              const isSelected = selectedCode === stage.code
              return (
                <li key={stage.code}>
                  <button
                    type="button"
                    aria-pressed={isSelected}
                    aria-current={current ? 'step' : undefined}
                    onClick={() => onSelect(stage.code)}
                    className={cn(
                      'flex h-full w-full flex-col items-center gap-1.5 rounded-lg border p-2 text-center text-xs transition-colors hover:bg-zinc-50 dark:hover:bg-zinc-700/50',
                      isSelected
                        ? 'border-[#0e77b7] ring-1 ring-[#0e77b7]'
                        : 'border-zinc-200 dark:border-zinc-700'
                    )}
                  >
                    <span
                      aria-hidden="true"
                      className={cn(
                        'flex h-7 w-7 items-center justify-center rounded-full border text-xs font-semibold',
                        statusTone(stage.status)
                      )}
                    >
                      {stage.status === 'COMPLETED' ? (
                        <FontAwesomeIcon icon={faCheck} />
                      ) : TERMINAL_STATUSES.includes(stage.status) ? (
                        <FontAwesomeIcon icon={faExclamation} />
                      ) : (
                        index + 1
                      )}
                    </span>
                    <span className="font-medium">
                      {stageLabel(stage.code)}
                    </span>
                    <Chip tone={statusTone(stage.status)}>
                      {stageStatusLabel(stage.status)}
                    </Chip>
                    {current && (
                      <span className="text-[11px] font-semibold text-[#0e77b7]">
                        Current stage
                      </span>
                    )}
                  </button>
                </li>
              )
            })}
          </ol>
        </CardContent>
      </Card>

      {/* summary */}
      <div className="grid gap-4 md:grid-cols-3">
        <Card className="gap-2 shadow-none">
          <CardContent className="space-y-2">
            <h4 className="font-semibold">Stage completion</h4>
            <p className="text-lg font-semibold">
              {completed} of {stages.length} stages completed
            </p>
            <div
              className="h-2 overflow-hidden rounded-full bg-zinc-100 dark:bg-zinc-700"
              role="progressbar"
              aria-label="Stage completion"
              aria-valuenow={completed}
              aria-valuemin={0}
              aria-valuemax={stages.length}
            >
              <div
                className="h-full rounded-full bg-emerald-500"
                style={{ width: `${(completed / stages.length) * 100}%` }}
              />
            </div>
            <Note>
              Counts only stages the server reports as completed. This is not
              the dashboard progress rate.
            </Note>
          </CardContent>
        </Card>

        <Card className="gap-2 shadow-none">
          <CardContent className="space-y-2">
            <h4 className="font-semibold">Time in current stage</h4>
            {!board.currentStage ? (
              <p className="text-sm">
                {stages.length > 0 && completed === stages.length
                  ? 'Every stage reports completion, so no stage is being aged.'
                  : 'The server did not report a current stage.'}
              </p>
            ) : aging ? (
              <>
                <div className="flex flex-wrap items-center gap-2">
                  <p className="text-lg font-semibold">
                    {aging.daysInStage !== null
                      ? `${aging.daysInStage.toLocaleString()} calendar days`
                      : 'Unknown'}
                  </p>
                  <Chip
                    tone={
                      aging.status === 'STALLED'
                        ? statusTone('FAILED')
                        : aging.status === 'ON_TIME'
                          ? statusTone('COMPLETED')
                          : statusTone()
                    }
                  >
                    {agingLabel(aging.status)}
                  </Chip>
                </div>
                <Facts
                  items={[
                    ['Current stage', stageLabel(board.currentStage)],
                    ['Entered on', formatTimestamp(aging.enteredOn)],
                    ...(aging.enteredOnSource
                      ? ([
                          [
                            'Entry evidence',
                            entrySourceLabel(aging.enteredOnSource),
                          ],
                        ] as [string, ReactNode][])
                      : []),
                    ...(aging.businessDate
                      ? ([
                          ['Business date', formatDate(aging.businessDate)],
                        ] as [string, ReactNode][])
                      : []),
                  ]}
                />
                {aging.status === 'UNKNOWN' && (
                  <Note>
                    Stage-entry evidence is missing or invalid, so the time in
                    stage cannot be determined.
                  </Note>
                )}
                <Note>
                  Stalled after more than {aging.thresholdDays} calendar days,
                  measured to the business date.
                </Note>
              </>
            ) : (
              <p className="text-sm">
                Stage aging is not available from this server.
              </p>
            )}
          </CardContent>
        </Card>

        <Card className="gap-2 shadow-none">
          <CardContent className="space-y-2">
            <h4 className="font-semibold">Responsible staff</h4>
            <div className="flex items-center gap-2 text-sm">
              <FontAwesomeIcon icon={faUser} className="text-zinc-400" />
              {board.responsibleStaffName ? (
                <strong>{board.responsibleStaffName}</strong>
              ) : board.responsibleStaffId ? (
                <strong>Staff #{board.responsibleStaffId}</strong>
              ) : board.responsibleStaffName === null ? (
                <span>No loan officer is assigned.</span>
              ) : (
                <span>
                  Responsible staff is not available from this server.
                </span>
              )}
            </div>
            <Note>The Fineract loan officer assigned to this application.</Note>
          </CardContent>
        </Card>
      </div>

      <div className="grid gap-4 lg:grid-cols-2">
        {/* selected stage */}
        {selected && (
          <Card className="gap-2 shadow-none">
            <CardContent className="space-y-3">
              <div className="flex items-start justify-between gap-2">
                <div>
                  <span className="text-xs uppercase tracking-wide text-zinc-500">
                    {board.currentStage === selected.code
                      ? 'Current stage'
                      : 'Selected stage'}
                  </span>
                  <h4 className="font-semibold">{stageLabel(selected.code)}</h4>
                </div>
                <Chip tone={statusTone(selected.status)}>
                  {stageStatusLabel(selected.status)}
                </Chip>
              </div>
              <Facts
                items={(
                  [
                    ['Entered on', formatTimestamp(selected.enteredOn)],
                    selected.completedOn && [
                      'Completed on',
                      formatTimestamp(selected.completedOn),
                    ],
                    selected.lastUpdatedOn && [
                      'Last updated',
                      formatTimestamp(selected.lastUpdatedOn),
                    ],
                    selected.details?.source && [
                      'Source',
                      selected.details.source,
                    ],
                    selected.details?.sourceStatus && [
                      'Source status',
                      selected.details.sourceStatus,
                    ],
                    (selected.details?.actorName ||
                      selected.details?.actorId) && [
                      'Actor',
                      selected.details?.actorName || selected.details?.actorId,
                    ],
                    selected.details?.sourceReference && [
                      'Source reference',
                      selected.details.sourceReference,
                    ],
                    selected.details?.transactionId && [
                      'Transaction ID',
                      selected.details.transactionId,
                    ],
                    selected.details?.amount != null && [
                      'Amount',
                      `${selected.details.amount} ${selected.details.currencyCode ?? ''}`,
                    ],
                    selected.details?.loanStatus && [
                      'Loan status',
                      selected.details.loanStatus,
                    ],
                    selected.details?.reason && [
                      'Reason',
                      selected.details.reason,
                    ],
                  ] as ([string, ReactNode] | null | undefined | false)[]
                ).filter((item): item is [string, ReactNode] => !!item)}
              />
              <h5 className="text-sm font-semibold">Pending requirements</h5>
              {selected.pendingRequirements == null ? (
                <Note>
                  The server does not publish requirements for this stage.
                </Note>
              ) : selected.pendingRequirements.length ? (
                <>
                  <ul className="space-y-1 text-sm">
                    {selected.pendingRequirements.map(requirement => (
                      <li key={requirement} className="flex items-center gap-2">
                        <span>{componentLabel(requirement)}</span>
                        <Chip tone={statusTone('FAILED')}>Required</Chip>
                      </li>
                    ))}
                  </ul>
                  <Note>
                    These must be completed before the stage can complete.
                  </Note>
                </>
              ) : (
                <Note>
                  No pending mandatory requirements are reported for this stage.
                </Note>
              )}
            </CardContent>
          </Card>
        )}

        {/* parametric score */}
        <Card className="gap-2 shadow-none">
          <CardContent className="space-y-3">
            <h4 className="font-semibold">Parametric score</h4>
            <Note>
              SAT, Credit Bureau and Syntage Score are mandatory. RUG and RPC
              are informational and do not block progression.
            </Note>
            {components ? (
              <ul className="space-y-3">
                {components.map(component => (
                  <li
                    key={component.code}
                    className={cn(
                      'space-y-1 rounded-md border p-2',
                      isMissing(component)
                        ? 'border-red-300 dark:border-red-800'
                        : 'border-zinc-200 dark:border-zinc-700'
                    )}
                  >
                    <div className="flex flex-wrap items-center gap-2 text-sm">
                      <strong>{componentLabel(component.code)}</strong>
                      <Chip
                        tone={
                          component.required
                            ? statusTone('FAILED')
                            : statusTone()
                        }
                      >
                        {component.required ? 'Required' : 'Optional'}
                      </Chip>
                      <Chip tone={statusTone(component.status)}>
                        {componentStatusLabel(component.status)}
                      </Chip>
                    </div>
                    {isMissing(component) && (
                      <p className="text-xs text-red-600 dark:text-red-400">
                        Mandatory evidence is missing.
                      </p>
                    )}
                    <Facts
                      items={(
                        [
                          component.evidenceSource && [
                            'Evidence source',
                            component.evidenceSource,
                          ],
                          component.evidenceReference && [
                            'Evidence reference',
                            component.evidenceReference,
                          ],
                          component.occurredOn && [
                            'Evidence date',
                            formatTimestamp(component.occurredOn),
                          ],
                          component.reason && ['Reason', component.reason],
                        ] as ([string, ReactNode] | null | undefined)[]
                      ).filter((item): item is [string, ReactNode] => !!item)}
                    />
                  </li>
                ))}
              </ul>
            ) : (
              <p className="text-sm">
                Score component evidence is not available from this server.
              </p>
            )}
          </CardContent>
        </Card>

        {/* quick links */}
        <Card className="gap-2 shadow-none">
          <CardContent className="space-y-3">
            <h4 className="font-semibold">Quick actions</h4>
            <nav aria-label="Quick actions" className="flex flex-wrap gap-2">
              <Button asChild variant="outline" size="sm">
                <Link to={`/clients/${board.clientId}/general`}>
                  <FontAwesomeIcon icon={faUser} />
                  Client profile
                </Link>
              </Button>
              <Button asChild variant="outline" size="sm">
                <Link to="../accountdetail" relative="path">
                  <FontAwesomeIcon icon={faFileLines} />
                  Account details
                </Link>
              </Button>
              <Button asChild variant="outline" size="sm">
                <Link to="../loan-documents" relative="path">
                  <FontAwesomeIcon icon={faFolderOpen} />
                  Loan documents
                </Link>
              </Button>
              <Button asChild variant="outline" size="sm">
                <Link to="../notes" relative="path">
                  <FontAwesomeIcon icon={faNoteSticky} />
                  Notes
                </Link>
              </Button>
            </nav>
            <Note>
              This board is read-only. Stage progress is recorded by the
              workflows that own each stage.
            </Note>
          </CardContent>
        </Card>

        {/* timestamps */}
        <Card className="gap-2 shadow-none">
          <CardContent className="space-y-3">
            <h4 className="font-semibold">Recorded stage timestamps</h4>
            <Note>
              Built only from timestamps on this board. It is not a complete
              activity history.
            </Note>
            {timeline.length ? (
              <ol className="space-y-2 border-l border-zinc-200 pl-4 dark:border-zinc-700">
                {timeline.map((entry, index) => (
                  <li key={index} className="text-sm">
                    <strong>
                      {stageLabel(entry.stage)} {entry.kind}
                    </strong>
                    <div className="text-xs text-zinc-500 dark:text-zinc-400">
                      {formatTimestamp(entry.on)}
                      {entry.source && ` · ${entry.source}`}
                    </div>
                  </li>
                ))}
              </ol>
            ) : (
              <p className="text-sm">No stage timestamps have been recorded.</p>
            )}
          </CardContent>
        </Card>
      </div>
    </div>
  )
}

export default LoansCreditOriginationStatusTab
