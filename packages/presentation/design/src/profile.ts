import { readCharacteristics } from './characteristics.ts'
import type { DesignProfile, SurfaceStyle } from './contracts.ts'
import { isRecord, only, text } from './json-values.ts'
import { isLayoutId } from './layouts.ts'

const visualKeys = ['image', 'icon', 'illustration', 'chart', 'table', 'motion', 'staticFallback']
const surfaceKeys = ['radius', 'gap', 'border']

function inRange(n: unknown, min: number, max: number) {
  return typeof n === 'number' && Number.isSafeInteger(n) && n >= min && n <= max
}

function surface(row: Record<string, unknown>): row is Record<string, unknown> & SurfaceStyle {
  return surfaceKeys.every(key => !Object.hasOwn(row, key) || inRange(row[key], 0, key === 'border' ? 8 : 96))
}

const isRuleKind = (value: unknown): value is DesignProfile['ruleKinds'][number] =>
  value === 'required' || value === 'preferred' || value === 'forbidden'

/** The kinds when the value has one known kind for each of `count` rules, or `undefined`. */
export function validRuleKinds(value: unknown, count: number): DesignProfile['ruleKinds'] | undefined {
  return Array.isArray(value) && value.length === count && value.every(isRuleKind) ? value : undefined
}

function valid(value: unknown, rules: readonly string[]): value is DesignProfile {
  if (!isRecord(value) || !only(value, ['tokens', 'layouts', 'visual', 'ruleKinds', 'components', 'characteristics']))
    return false
  if ('characteristics' in value && readCharacteristics(value.characteristics) === null) return false
  const { tokens, layouts, visual, ruleKinds, components } = value
  if (
    'components' in value &&
    (!isRecord(components) ||
      !only(components, ['card', 'table', 'chart', 'badge', 'callout', 'quote']) ||
      !Object.values(components).every(c => isRecord(c) && only(c, surfaceKeys) && surface(c)))
  )
    return false
  if (
    !isRecord(tokens) ||
    !only(tokens, [...surfaceKeys, 'gridColumns', 'shadow']) ||
    !surface(tokens) ||
    ('gridColumns' in tokens && !inRange(tokens.gridColumns, 1, 24)) ||
    ('shadow' in tokens && (!text(tokens.shadow) || !['none', 'soft', 'strong'].includes(tokens.shadow)))
  )
    return false
  if (
    !isRecord(visual) ||
    !only(visual, visualKeys) ||
    !Object.values(visual).every(text) ||
    (visual.motion && !visual.staticFallback)
  )
    return false
  if (!validRuleKinds(ruleKinds, rules.length)) return false

  const ids = new Set<string>()
  return (
    Array.isArray(layouts) &&
    layouts.every((row: unknown) => {
      if (
        !isRecord(row) ||
        !only(row, ['id', 'source', ...surfaceKeys]) ||
        !surface(row) ||
        !text(row.id) ||
        !isLayoutId(row.id) ||
        !text(row.source) ||
        !['agent', 'sample', 'deck', 'user'].includes(row.source) ||
        ids.has(row.id)
      )
        return false
      ids.add(row.id)
      return true
    })
  )
}

/** Copy a validated profile before the catalog freezes its data. */
export function readProfile(value: unknown, rules: readonly string[]): DesignProfile | null {
  return valid(value, rules) ? structuredClone(value) : null
}
