import type { HttpFailureResponse } from '../../http/route-helpers.ts'

export type DesignSystemErrorCode =
  | 'DESIGN_SYSTEM_NOT_FOUND'
  | 'DESIGN_SYSTEM_BUILT_IN'
  | 'DESIGN_SYSTEMS_STALE'
  | 'DESIGN_SYSTEMS_UNREADABLE'
  | 'MODEL_NOT_SELECTABLE'
  | 'DESIGN_PROPOSAL_NOT_FOUND'
  | 'DESIGN_PROPOSAL_CONFLICT'
  | 'DESIGN_SYSTEM_NAME_TAKEN'
  | 'DESIGN_SYSTEM_NAME_INVALID'
  | 'BRAND_FILE_COUNT_EXCEEDED'
  | 'BRAND_FILE_NOT_FOUND'
  | 'BRAND_FILE_USE_INVALID'
  | 'BRAND_ASSET_TOO_LARGE'
  | 'BRAND_ASSET_NOT_FOUND'
  | 'PRICING_DRAFT_FAILED'
  | 'DESIGN_RULES_EMPTY'
  | 'DESIGN_LOGO_PLACEMENT_MISSING'
  | 'DESIGN_START_DECK_NOT_FOUND'

export class DesignSystemError extends Error {
  constructor(
    readonly code: DesignSystemErrorCode,
    readonly detail?: Readonly<Record<string, string>>,
  ) {
    super(code)
    this.name = 'DesignSystemError'
  }
}

const designSystemStatus: Readonly<Record<DesignSystemErrorCode, number>> = {
  DESIGN_SYSTEM_NOT_FOUND: 404,
  DESIGN_SYSTEM_BUILT_IN: 409,
  DESIGN_SYSTEMS_STALE: 409,
  DESIGN_SYSTEMS_UNREADABLE: 409,
  MODEL_NOT_SELECTABLE: 409,
  DESIGN_PROPOSAL_NOT_FOUND: 404,
  DESIGN_PROPOSAL_CONFLICT: 409,
  DESIGN_SYSTEM_NAME_TAKEN: 409,
  DESIGN_SYSTEM_NAME_INVALID: 400,
  BRAND_FILE_COUNT_EXCEEDED: 409,
  BRAND_FILE_NOT_FOUND: 404,
  DESIGN_LOGO_PLACEMENT_MISSING: 400,
  DESIGN_START_DECK_NOT_FOUND: 404,
  BRAND_FILE_USE_INVALID: 400,
  BRAND_ASSET_TOO_LARGE: 400,
  BRAND_ASSET_NOT_FOUND: 404,
  PRICING_DRAFT_FAILED: 409,
  DESIGN_RULES_EMPTY: 400,
}

export function mapDesignSystemError(error: unknown): HttpFailureResponse | undefined {
  if (!(error instanceof DesignSystemError)) return undefined
  return {
    status: designSystemStatus[error.code],
    code: error.code,
    ...(error.detail ? { detail: error.detail } : {}),
  }
}
