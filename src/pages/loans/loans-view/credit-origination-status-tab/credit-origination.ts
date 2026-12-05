/**
 * Copyright since 2025 Mifos Initiative
 *
 * This Source Code Form is subject to the terms of the Mozilla Public
 * License, v. 2.0. If a copy of the MPL was not distributed with this
 * file, You can obtain one at http://mozilla.org/MPL/2.0/.
 */

/**
 * The credit origination board of a loan application, from
 * GET /v2/credit-applications/{loanId}/origination-board, and how the tab
 * reads it. Ported from the Angular web app, which validates the response
 * before showing it: unknown codes keep their value and get a neutral label.
 */

export const CREDIT_ORIGINATION_STAGE_CODES = [
  'ONBOARDING',
  'COMPLIANCE',
  'PARAMETRIC_SCORE',
  'FILE_INTEGRATION',
  'CREDIT_ANALYSIS',
  'APPROVAL',
  'LEGAL_INSTRUMENTATION',
  'DISBURSEMENT',
  'RECOVERY',
] as const

export const TERMINAL_STATUSES = [
  'REJECTED',
  'BLOCKED',
  'FAILED',
  'CANCELLED',
  'WITHDRAWN',
  'WRITTEN_OFF',
]

/** The order the score components are listed in */
export const SCORE_DISPLAY_ORDER = [
  'SAT',
  'CREDIT_BUREAU',
  'RUG',
  'RPC',
  'SYNTAGE',
]

export type CreditOriginationScoreComponent = {
  code: string
  displayName: string
  required: boolean
  status: string
  evidenceSource?: string | null
  evidenceReference?: string | null
  occurredOn?: string | null
  lastUpdatedOn?: string | null
  reason?: string | null
}

export type CreditOriginationAging = {
  stage: string | null
  enteredOn: string | null
  enteredOnSource: string | null
  businessDate: string | null
  daysInStage: number | null
  status: string
  thresholdDays: number
  unit: string
}

export type CreditOriginationStageDetails = {
  source?: string | null
  sourceStatus?: string | null
  actorId?: number | null
  actorName?: string | null
  sourceReference?: string | null
  reason?: string | null
  transactionId?: number | null
  amount?: number | null
  currencyCode?: string | null
  loanStatus?: string | null
}

export type CreditOriginationStage = {
  code: string
  displayName: string
  status: string
  completedOn?: string | null
  details?: CreditOriginationStageDetails | null
  enteredOn?: string | null
  lastUpdatedOn?: string | null
  /** Null when the server has no requirement model for the stage */
  pendingRequirements?: string[] | null
  scoreComponents?: CreditOriginationScoreComponent[] | null
}

export type CreditOriginationBoard = {
  creditApplicationId: number
  clientId: number
  loanId: number
  prospectId?: number | null
  currentStage?: string | null
  stages: CreditOriginationStage[]
  officeId?: number | null
  productId?: number | null
  responsibleStaffId?: number | null
  /** Undefined when the server predates the field, null when nobody is assigned */
  responsibleStaffName?: string | null
  currentStageAging?: CreditOriginationAging | null
}

const isPositiveId = (value: unknown): value is number =>
  typeof value === 'number' && Number.isSafeInteger(value) && value > 0

const isCount = (value: unknown): value is number =>
  typeof value === 'number' && Number.isSafeInteger(value) && value >= 0

const isRecord = (value: unknown): value is Record<string, unknown> =>
  typeof value === 'object' && value !== null && !Array.isArray(value)

const optionalString = (value: unknown) =>
  value === null || value === undefined || typeof value === 'string'

const stringOrNull = (value: unknown): string | null =>
  typeof value === 'string' ? value : null

const numberOrNull = (value: unknown): number | null =>
  typeof value === 'number' && Number.isFinite(value) ? value : null

const idOrNull = (value: unknown): number | null =>
  isPositiveId(value) ? value : null

/** A timestamp sent as ISO text or epoch seconds, as ISO text */
export const normalizeTimestamp = (value: unknown): string | null => {
  if (typeof value === 'number' && Number.isFinite(value)) {
    const date = new Date(value * 1000)
    return Number.isNaN(date.getTime()) ? null : date.toISOString()
  }
  return typeof value === 'string' && !Number.isNaN(Date.parse(value))
    ? value
    : null
}

/** A date sent as yyyy-MM-dd or [yyyy, M, d], as yyyy-MM-dd */
export const normalizeLocalDate = (value: unknown): string | null => {
  if (
    Array.isArray(value) &&
    value.length === 3 &&
    value.every(part => Number.isInteger(part))
  ) {
    const [year, month, day] = value as number[]
    return `${year}-${String(month).padStart(2, '0')}-${String(day).padStart(2, '0')}`
  }
  return typeof value === 'string' && /^\d{4}-\d{2}-\d{2}$/.test(value)
    ? value
    : null
}

// undefined marks a present but malformed value
const normalizeAging = (
  value: unknown
): CreditOriginationAging | null | undefined => {
  if (value === null || value === undefined) return null
  if (!isRecord(value) || typeof value.status !== 'string') return undefined
  return {
    stage: stringOrNull(value.stage),
    enteredOn: normalizeTimestamp(value.enteredOn),
    enteredOnSource: stringOrNull(value.enteredOnSource),
    businessDate: normalizeLocalDate(value.businessDate),
    // missing days stay unknown, they never become zero
    daysInStage: isCount(value.daysInStage) ? value.daysInStage : null,
    status: value.status,
    thresholdDays: isCount(value.thresholdDays) ? value.thresholdDays : 7,
    unit: stringOrNull(value.unit) ?? '',
  }
}

const normalizeComponent = (
  item: unknown
): CreditOriginationScoreComponent | null => {
  if (
    !isRecord(item) ||
    typeof item.code !== 'string' ||
    typeof item.required !== 'boolean' ||
    typeof item.status !== 'string' ||
    ![
      item.displayName,
      item.evidenceSource,
      item.evidenceReference,
      item.reason,
    ].every(optionalString)
  ) {
    return null
  }
  return {
    code: item.code,
    displayName: stringOrNull(item.displayName) ?? item.code,
    required: item.required,
    status: item.status,
    evidenceSource: stringOrNull(item.evidenceSource),
    evidenceReference: stringOrNull(item.evidenceReference),
    occurredOn: normalizeTimestamp(item.occurredOn),
    lastUpdatedOn: normalizeTimestamp(item.lastUpdatedOn),
    reason: stringOrNull(item.reason),
  }
}

const normalizeComponents = (
  value: unknown
): CreditOriginationScoreComponent[] | null | undefined => {
  if (value === null || value === undefined) return null
  if (!Array.isArray(value)) return undefined
  const components = value.map(normalizeComponent)
  return components.every(component => component !== null)
    ? (components as CreditOriginationScoreComponent[])
    : undefined
}

const normalizeDetails = (
  value: unknown
): CreditOriginationStageDetails | null => {
  if (!isRecord(value)) return null
  return {
    source: stringOrNull(value.source),
    sourceStatus: stringOrNull(value.sourceStatus),
    actorId: idOrNull(value.actorId),
    actorName: stringOrNull(value.actorName),
    sourceReference: stringOrNull(value.sourceReference),
    reason: stringOrNull(value.reason),
    transactionId: idOrNull(value.transactionId),
    amount: numberOrNull(value.amount),
    currencyCode: stringOrNull(value.currencyCode),
    loanStatus: stringOrNull(value.loanStatus),
  }
}

const normalizeStage = (stage: unknown): CreditOriginationStage | null => {
  if (
    !isRecord(stage) ||
    typeof stage.code !== 'string' ||
    typeof stage.status !== 'string'
  )
    return null
  const components = normalizeComponents(stage.scoreComponents)
  const pending = stage.pendingRequirements
  if (
    components === undefined ||
    !(
      pending === null ||
      pending === undefined ||
      (Array.isArray(pending) &&
        pending.every(item => typeof item === 'string'))
    )
  ) {
    return null
  }
  return {
    code: stage.code,
    displayName: stringOrNull(stage.displayName) ?? stage.code,
    status: stage.status,
    completedOn: normalizeTimestamp(stage.completedOn),
    details: normalizeDetails(stage.details),
    enteredOn: normalizeTimestamp(stage.enteredOn),
    lastUpdatedOn: normalizeTimestamp(stage.lastUpdatedOn),
    pendingRequirements: (pending as string[] | null | undefined) ?? null,
    scoreComponents: components,
  }
}

/**
 * The board, or null when the response can't be trusted (missing ids,
 * malformed stages or aging).
 */
export const normalizeCreditOriginationBoard = (
  value: unknown
): CreditOriginationBoard | null => {
  if (
    !isRecord(value) ||
    !isPositiveId(value.creditApplicationId) ||
    !isPositiveId(value.clientId) ||
    !Array.isArray(value.stages)
  ) {
    return null
  }
  const stages = value.stages.map(normalizeStage)
  if (stages.some(stage => stage === null)) return null
  const aging = normalizeAging(value.currentStageAging)
  if (aging === undefined) return null
  return {
    creditApplicationId: value.creditApplicationId,
    clientId: value.clientId,
    loanId: idOrNull(value.loanId) ?? value.creditApplicationId,
    prospectId: idOrNull(value.prospectId),
    currentStage: stringOrNull(value.currentStage),
    stages: stages as CreditOriginationStage[],
    officeId: idOrNull(value.officeId),
    productId: idOrNull(value.productId),
    responsibleStaffId: idOrNull(value.responsibleStaffId),
    // null only when the board says no officer is assigned; a staff id without
    // a name leaves the name unknown
    responsibleStaffName:
      typeof value.responsibleStaffName === 'string' &&
      value.responsibleStaffName.trim()
        ? value.responsibleStaffName
        : idOrNull(value.responsibleStaffId) !== null
          ? undefined
          : 'responsibleStaffId' in value || 'responsibleStaffName' in value
            ? null
            : undefined,
    currentStageAging: aging,
  }
}

export type CreditOriginationError =
  | 'unauthorized'
  | 'forbidden'
  | 'not-found'
  | 'network'
  | 'invalid'
  | 'generic'

/** What went wrong loading the board, from the HTTP status */
export const creditOriginationError = (
  error: unknown
): CreditOriginationError => {
  const e = error as { response?: { status?: number }; request?: unknown }
  const status = e?.response?.status
  if (status === 401) return 'unauthorized'
  if (status === 403) return 'forbidden'
  if (status === 404) return 'not-found'
  if (!e?.response && e?.request) return 'network'
  return 'generic'
}

export const ERROR_MESSAGES: Record<CreditOriginationError, string> = {
  unauthorized: 'Please sign in to view this credit origination status.',
  forbidden:
    'You do not have permission to view this credit origination status.',
  'not-found': 'The credit application or its origination board was not found.',
  network:
    'The server could not be reached. Check your connection and try again.',
  invalid:
    'The server returned an origination board that could not be verified.',
  generic: 'Unable to load credit origination status. Please try again.',
}

const STAGE_LABELS: Record<string, string> = {
  ONBOARDING: 'Onboarding',
  COMPLIANCE: 'Compliance',
  PARAMETRIC_SCORE: 'Parametric Score',
  FILE_INTEGRATION: 'File Integration',
  CREDIT_ANALYSIS: 'Credit Analysis',
  APPROVAL: 'Approval',
  LEGAL_INSTRUMENTATION: 'Legal Instrumentation',
  DISBURSEMENT: 'Disbursement',
  RECOVERY: 'Recovery',
}

const STATUS_LABELS: Record<string, string> = {
  COMPLETED: 'Completed',
  CURRENT: 'Current',
  PENDING: 'Pending',
  REJECTED: 'Rejected',
  BLOCKED: 'Blocked',
  FAILED: 'Failed',
  CANCELLED: 'Cancelled',
  WITHDRAWN: 'Withdrawn',
  WRITTEN_OFF: 'Written Off',
}

const COMPONENT_LABELS: Record<string, string> = {
  SAT: 'SAT – Tax Authority',
  CREDIT_BUREAU: 'Credit Bureau',
  RUG: 'RUG – Movable Collateral Registry',
  RPC: 'RPC – Public Commercial Registry',
  SYNTAGE: 'Syntage Score',
}

const COMPONENT_STATUS_LABELS: Record<string, string> = {
  PENDING: 'Pending',
  IN_PROGRESS: 'In progress',
  COMPLETED: 'Completed',
  FAILED: 'Failed',
  REJECTED: 'Rejected',
  UNAVAILABLE: 'No evidence',
}

const AGING_LABELS: Record<string, string> = {
  ON_TIME: 'On time',
  STALLED: 'Stalled',
  UNKNOWN: 'Aging unknown',
  NOT_APPLICABLE: 'Not applicable',
}

const ENTRY_SOURCE_LABELS: Record<string, string> = {
  m_credit_origination_stage_event: 'Stage event',
  'm_prospect_registration.created_on_utc': 'Prospect registration',
  PRIOR_STAGE_COMPLETION: 'Completion of the previous stage',
  STAGE_REOPENED: 'Stage reopened',
}

// own keys only, so a code such as "__proto__" falls back like any unknown code
const lookup = (
  labels: Record<string, string>,
  key: string | null | undefined,
  fallback: string
) =>
  key != null && Object.prototype.hasOwnProperty.call(labels, key)
    ? labels[key]
    : fallback

export const stageLabel = (code?: string | null) =>
  lookup(STAGE_LABELS, code, 'Unrecognized stage')
export const stageStatusLabel = (status?: string | null) =>
  lookup(STATUS_LABELS, status, 'Unrecognized status')
export const componentLabel = (code: string) =>
  lookup(COMPONENT_LABELS, code, 'Unrecognized component')
export const componentStatusLabel = (status: string) =>
  lookup(COMPONENT_STATUS_LABELS, status, 'Unrecognized status')
export const agingLabel = (status: string) =>
  lookup(AGING_LABELS, status, AGING_LABELS.UNKNOWN)
export const entrySourceLabel = (source: string) =>
  lookup(ENTRY_SOURCE_LABELS, source, 'Other recorded source')

/** Whether two timestamps are the same instant, however they are written */
const sameInstant = (a?: string | null, b?: string | null) =>
  !!a && !!b && Date.parse(a) === Date.parse(b)

export type TimelineEntry = {
  on: string
  kind: 'entered' | 'completed' | 'updated'
  stage: string
  source?: string | null
}

/** The stage timestamps on the board, newest first */
export const boardTimeline = (board: CreditOriginationBoard) =>
  board.stages
    .flatMap(stage =>
      (
        [
          { on: stage.enteredOn, kind: 'entered' },
          { on: stage.completedOn, kind: 'completed' },
          // only an update that is not the completion itself
          {
            on: sameInstant(stage.lastUpdatedOn, stage.completedOn)
              ? null
              : stage.lastUpdatedOn,
            kind: 'updated',
          },
        ] as { on?: string | null; kind: TimelineEntry['kind'] }[]
      )
        .filter((entry): entry is TimelineEntry => !!entry.on)
        .map(entry => ({
          ...entry,
          stage: stage.code,
          source: stage.details?.source,
        }))
    )
    .sort((a, b) => Date.parse(b.on) - Date.parse(a.on))

/** The score components in their display order */
export const sortedScoreComponents = (board: CreditOriginationBoard) => {
  const scoring = board.stages.find(s => s.code === 'PARAMETRIC_SCORE')
  if (!scoring?.scoreComponents) return null
  const rank = (code: string) => {
    const index = SCORE_DISPLAY_ORDER.indexOf(code)
    return index < 0 ? SCORE_DISPLAY_ORDER.length : index
  }
  return [...scoring.scoreComponents].sort(
    (a, b) => rank(a.code) - rank(b.code)
  )
}
