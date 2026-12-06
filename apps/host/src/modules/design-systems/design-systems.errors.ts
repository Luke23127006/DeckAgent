import type { HttpFailureResponse } from '../../http/route-helpers.ts'

export type DesignSystemErrorCode =
  | 'DESIGN_SYSTEM_NOT_FOUND'
  | 'DESIGN_SYSTEM_BUILT_IN'
  | 'DESIGN_SYSTEMS_STALE'
  | 'DESIGN_SYSTEMS_UNREADABLE'

export class DesignSystemError extends Error {
  constructor(readonly code: DesignSystemErrorCode) {
    super(code)
    this.name = 'DesignSystemError'
  }
}

const designSystemStatus: Readonly<Record<DesignSystemErrorCode, number>> = {
  DESIGN_SYSTEM_NOT_FOUND: 404,
  DESIGN_SYSTEM_BUILT_IN: 409,
  DESIGN_SYSTEMS_STALE: 409,
  DESIGN_SYSTEMS_UNREADABLE: 409,
}

export function mapDesignSystemError(error: unknown): HttpFailureResponse | undefined {
  if (!(error instanceof DesignSystemError)) return undefined
  return { status: designSystemStatus[error.code], code: error.code }
}
