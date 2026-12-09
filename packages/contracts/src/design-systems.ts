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

export type BrandFileState = 'ready' | 'rejected'

export interface BrandFileView {
  readonly fileId: string
  readonly name: string
  readonly byteSize: number
  readonly state: BrandFileState
  readonly rejectionCode: string | null
  readonly read: boolean
}

export interface BrandFileList {
  readonly setupId: string
  readonly files: readonly BrandFileView[]
}

export interface BrandSource {
  readonly file: string
  readonly location: string
}

export type DesignSystemNotUsed =
  | { readonly kind: 'font'; readonly role: 'font.heading' | 'font.body'; readonly value: string }
  | { readonly kind: 'other'; readonly text: string; readonly reason: string; readonly from: BrandSource | null }

export interface DesignSystemConflict {
  readonly subject: string
  readonly values: readonly string[]
}

export interface DesignSystemProposal {
  readonly from: DesignSystemRef & { readonly name: string }
  readonly target: (DesignSystemRef & { readonly name: string }) | null
  readonly theme: ThemeValues
  readonly sources: Readonly<Record<DesignSystemThemeRole, 'kept' | 'words' | 'file'>>
  readonly fileSources: Readonly<Partial<Record<DesignSystemThemeRole, BrandSource>>>
  readonly ruleSources: readonly (BrandSource | null)[]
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
