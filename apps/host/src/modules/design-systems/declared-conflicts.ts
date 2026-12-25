import type { BrandReading, RuleConflict } from '@deckagent/design'
import type { BrandTextFile } from './brand-files.store.ts'
import { deltaE00, hexToLab } from './color-difference.ts'
import type { DesignInstruction } from './design-instructions.ts'
import { DECLARED_THEME } from './ooxml-theme.ts'

/** Two declared colors with a larger CIEDE2000 difference do not agree. The owner approved the value. */
export const COLOR_TOLERANCE = 2

/** The declared colors of the theme of a file, by their slot, as `accent1`. */
export function declaredColors(file: BrandTextFile): Map<string, string> {
  const lines = file.parts
    .filter(part => part.label === 'style summary')
    .flatMap(part => part.text.split('\n'))
    .filter(line => line.startsWith(DECLARED_THEME.colours))
  const found = lines.flatMap(line =>
    Array.from(line.matchAll(/(\w+) (#[0-9a-f]{6})(?=;|$)/giu), ([, slot = '', value = '']) => {
      return [slot, value.toUpperCase()] as const
    }),
  )
  return new Map(found)
}

/**
 * The conflicts between the declared themes of the brand files (FR-164). A role that cites a declared color has a
 * conflict when the files declare different colors for the same slot. Each value names its file and slot. A role that
 * the user decided has no conflict, and a color that the user bans is not a value.
 */
export function declaredConflicts(
  reading: Pick<BrandReading, 'theme' | 'fileSources'>,
  files: readonly BrandTextFile[],
  active: readonly DesignInstruction[],
): RuleConflict[] {
  const global = active.filter(item => item.scope === 'all')
  const declared = files.map(file => ({ file: file.name, colors: declaredColors(file) }))
  const values = new Map(Object.entries(reading.theme))
  return Object.entries(reading.fileSources).flatMap(([subject, cite]) => {
    const value = values.get(subject)
    if (!subject.startsWith('color.') || typeof value !== 'string') return []
    if (global.some(item => item.subject === subject && (item.operator === 'set' || item.operator === 'require')))
      return []
    const cited = declared.find(item => item.file === cite.file)
    const slot = [...(cited?.colors ?? [])].find(([, color]) => color === value.toUpperCase())?.[0]
    if (!cited || slot === undefined) return []
    const banned = new Set(
      global
        .filter(item => item.operator === 'forbid' && (item.subject === subject || item.subject === 'color.any'))
        .map(item => String(item.value).toUpperCase()),
    )
    const items = [cited, ...declared.filter(item => item !== cited)].flatMap(({ file, colors }) => {
      const color = colors.get(slot)
      return color === undefined || banned.has(color) ? [] : [{ file, color, lab: hexToLab(color) }]
    })
    if (!items.some(a => items.some(b => deltaE00(a.lab, b.lab) > COLOR_TOLERANCE))) return []
    const distinct = items.filter((item, at) => items.findIndex(other => other.color === item.color) === at)
    return [{ subject, values: distinct.map(item => `${item.color} (${item.file}, ${slot})`) }]
  })
}
