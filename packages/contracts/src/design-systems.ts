import type { ThemeValues } from './brief.ts'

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
