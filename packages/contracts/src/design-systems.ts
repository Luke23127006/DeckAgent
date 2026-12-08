import type { ThemeValues } from './brief.ts'
import type { ModelSelection } from './requests.ts'

export type DesignSystemOrigin = 'built-in' | 'custom'

export interface DesignSystemView {
  readonly id: string
  readonly version: number
  readonly name: string
  readonly origin: DesignSystemOrigin
  readonly theme: ThemeValues
  readonly rules: readonly string[]
  readonly brandAssets: readonly string[]
  readonly savedAt: string | null
}

export interface DesignSystemList {
  readonly version: number
  readonly designSystems: readonly DesignSystemView[]
}

export interface DesignSystemDeleteBody {
  readonly expectedVersion: number
}

export interface DesignSystemRef {
  readonly id: string
  readonly version: number
}

export interface DesignSystemProposalStart {
  readonly setupId: string
  readonly selection: ModelSelection
  readonly words: string
  readonly from: DesignSystemRef
  readonly change: boolean
}

export type DesignSystemThemeRole = keyof ThemeValues

export type DesignSystemNotUsed =
  | { readonly kind: 'font'; readonly role: 'font.heading' | 'font.body'; readonly value: string }
  | { readonly kind: 'other'; readonly text: string; readonly reason: string }

export interface DesignSystemConflict {
  readonly subject: string
  readonly values: readonly string[]
}

export interface DesignSystemProposal {
  readonly from: DesignSystemRef & { readonly name: string }
  readonly target: (DesignSystemRef & { readonly name: string }) | null
  readonly theme: ThemeValues
  readonly sources: Readonly<Record<DesignSystemThemeRole, 'kept' | 'words'>>
  readonly rules: readonly string[]
  readonly notUsed: readonly DesignSystemNotUsed[]
  readonly conflicts: readonly DesignSystemConflict[]
}

export type DesignSystemProposalStatus = 'reading' | 'proposed' | 'failed' | 'stopped'

export interface DesignSystemProposalView {
  readonly requestId: string
  readonly setupId: string
  readonly status: DesignSystemProposalStatus
  readonly selection: ModelSelection
  readonly errorCode: string | null
  readonly proposal: DesignSystemProposal | null
}

export interface DesignSystemSaveBody {
  readonly requestId: string
  readonly name: string | null
  readonly expectedVersion: number
}

export interface DesignSystemSaveResult {
  readonly saved: DesignSystemRef
  readonly list: DesignSystemList
}
