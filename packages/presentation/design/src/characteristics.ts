import { isRecord, only, text } from './json-values.ts'

export const characteristicGroups = [
  'type',
  'color',
  'geometry',
  'layout',
  'table',
  'chart',
  'card',
  'callout',
  'image',
  'icon',
  'logo',
  'chrome',
  'voice',
] as const

const evidenceKinds = ['user', 'guideline', 'declared', 'observed', 'screenshot', 'logo', 'base'] as const
export type EvidenceKind = (typeof evidenceKinds)[number]

export interface Provenance {
  readonly kind: EvidenceKind
  readonly file: string | null
  readonly locator: string | null
  readonly method: string
  readonly scope: string
  readonly hash: string | null
}

export interface Characteristic {
  readonly key: string
  readonly status: 'known' | 'unknown' | 'unsupported' | 'unmapped'
  readonly value: string | number | boolean | null
  readonly provenance: Provenance | null
}

export interface DesignCharacteristics {
  readonly version: 1
  readonly items: readonly Characteristic[]
}

export interface EvidenceItem extends Provenance {
  readonly id: string
  readonly key: string
  readonly value: string | number | boolean
  readonly weight: number
}

const characteristicKey = new RegExp(`^(${characteristicGroups.join('|')})(\\.[a-z0-9-]{1,40}){1,4}$`)

function boundedText(value: unknown, limit: number) {
  return text(value) && value.length <= limit
}

function validProvenance(value: unknown): value is Provenance {
  return (
    isRecord(value) &&
    only(value, ['kind', 'file', 'locator', 'method', 'scope', 'hash']) &&
    evidenceKinds.some(kind => kind === value.kind) &&
    (value.file === null || boundedText(value.file, 255)) &&
    (value.locator === null || boundedText(value.locator, 100)) &&
    boundedText(value.method, 100) &&
    boundedText(value.scope, 100) &&
    (value.hash === null || (text(value.hash) && /^[0-9a-f]{64}$/.test(value.hash)))
  )
}

function validCharacteristic(item: unknown): item is Characteristic {
  if (
    !isRecord(item) ||
    !only(item, ['key', 'status', 'value', 'provenance']) ||
    !text(item.key) ||
    !characteristicKey.test(item.key) ||
    (item.provenance !== null && !validProvenance(item.provenance))
  )
    return false

  const { status, value, provenance } = item
  if (status === 'known')
    return provenance !== null && (boundedText(value, 200) || Number.isFinite(value) || typeof value === 'boolean')
  return value === null && (status === 'unknown' || status === 'unsupported' || status === 'unmapped')
}

export function readCharacteristics(value: unknown): DesignCharacteristics | null {
  if (
    !isRecord(value) ||
    !only(value, ['version', 'items']) ||
    value.version !== 1 ||
    !Array.isArray(value.items) ||
    value.items.length > 500
  )
    return null

  const items: Characteristic[] = []
  const keys = new Set<string>()
  for (const item of value.items) {
    if (!validCharacteristic(item) || keys.has(item.key)) return null
    keys.add(item.key)
    items.push(item)
  }
  return { version: 1, items }
}
