import type { BrandAsset, DesignSystem, ThemeValues } from './contracts.ts'
import { DesignError } from './contracts.ts'
import { brandFontValue } from './brand-reading.ts'
import { immutable, isRecord } from './json-values.ts'

export const system: DesignSystem = immutable({
  id: 'deckagent-neutral',
  version: 1,
  name: 'DeckAgent Neutral',
  theme: {
    'color.background': '#FFFFFF',
    'color.surface': '#F1F5F9',
    'color.text': '#0F172A',
    'color.muted': '#475569',
    'color.accent': '#2563EB',
    'color.accent2': '#0D9488',
    'color.accent3': '#D97706',
    'color.onAccent': '#FFFFFF',
    'color.border': '#CBD5E1',
    'font.heading': 'system-ui, sans-serif',
    'font.body': 'system-ui, sans-serif',
    'type.display': 48,
    'type.heading': 36,
    'type.body': 24,
    'type.caption': 16,
    'space.unit': 8,
    'type.lineHeight': 1.35,
  },
  rules: [
    'Keep content readable with little decoration.',
    'Use accent colour deliberately.',
    'Do not invent theme roles or conceal missing content.',
  ],
  brandAssets: [],
})

/** Roles that a theme of Revision 10 does not have. Each takes the value of `color.accent` (BR-017.V1). */
const LATER_ROLES: readonly (keyof ThemeValues)[] = ['color.accent2', 'color.accent3']

export function validateTheme(value: unknown, assets: readonly BrandAsset[] = []): ThemeValues {
  if (!isRecord(value) || Object.keys(value).some(key => !Object.hasOwn(system.theme, key)))
    throw new DesignError('DESIGN_THEME_INVALID')
  const result = { ...system.theme }
  for (const role of Object.keys(system.theme) as (keyof ThemeValues)[]) {
    const item = !Object.hasOwn(value, role) && LATER_ROLES.includes(role) ? value['color.accent'] : value[role]
    if (!Object.hasOwn(value, role) && !LATER_ROLES.includes(role)) throw new DesignError('DESIGN_THEME_INVALID')
    if (role.startsWith('color.')) {
      if (typeof item !== 'string' || !/^#[a-f0-9]{6}$/i.test(item)) throw new DesignError('DESIGN_THEME_INVALID')
    } else if (role.startsWith('font.')) {
      if (
        item !== 'system-ui, sans-serif' &&
        !assets.some(asset => asset.kind === 'font' && asset.role === role && brandFontValue(asset) === item)
      )
        throw new DesignError('DESIGN_FONT_UNAVAILABLE')
    } else if (typeof item !== 'number' || !Number.isFinite(item) || item <= 0)
      throw new DesignError('DESIGN_THEME_INVALID')
    Object.assign(result, { [role]: item })
  }
  return immutable(result)
}
