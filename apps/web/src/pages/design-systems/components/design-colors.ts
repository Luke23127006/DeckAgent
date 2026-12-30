import type { BrandAssetView, DesignSystemSlideLayout, DesignSystemView } from '@deckagent/host-contracts'

type ThemeValues = DesignSystemView['theme']

export interface PaletteEntry {
  readonly key: string
  readonly label: string
  readonly hex: string
  readonly group: 'slide' | 'supporting'
}

export interface StylePreset {
  readonly id: string
  readonly label: string
  readonly words: string
  readonly theme: ThemeValues
}

export const QUICK_SWATCHES = [
  '#16223b',
  '#1460cd',
  '#633fcc',
  '#c72e63',
  '#d35232',
  '#e49f1b',
  '#1d705c',
  '#ffffff',
] as const

const BASE_TYPE: Pick<
  ThemeValues,
  'type.display' | 'type.heading' | 'type.body' | 'type.caption' | 'space.unit' | 'type.lineHeight'
> = {
  'type.display': 48,
  'type.heading': 36,
  'type.body': 24,
  'type.caption': 16,
  'space.unit': 8,
  'type.lineHeight': 1.35,
}

/** Visual style examples shown in the setup screen. Calm, Bold and Warm keep the product prompt copy. */
export const STYLE_PRESETS: readonly StylePreset[] = [
  {
    id: 'calm',
    label: 'Calm',
    words: 'Use soft greens, a light background and plenty of space.',
    theme: {
      ...BASE_TYPE,
      'color.background': '#EFF5E8',
      'color.surface': '#D9EBDE',
      'color.text': '#103933',
      'color.muted': '#476A62',
      'color.accent': '#1D705C',
      'color.accent2': '#65A894',
      'color.accent3': '#E99D53',
      'color.onAccent': '#FFFFFF',
      'color.border': '#C6DDD0',
      'font.heading': 'Georgia, serif',
      'font.body': 'system-ui, sans-serif',
    },
  },
  {
    id: 'bold',
    label: 'Bold',
    words: 'Use a dark background, bold white headings and bright orange accents.',
    theme: {
      ...BASE_TYPE,
      'color.background': '#14161B',
      'color.surface': '#292C32',
      'color.text': '#F6F7EF',
      'color.muted': '#B2B7C4',
      'color.accent': '#F97316',
      'color.accent2': '#8B92FB',
      'color.accent3': '#F27FAB',
      'color.onAccent': '#14161B',
      'color.border': '#3B3F4A',
      'font.heading': 'Arial, sans-serif',
      'font.body': 'system-ui, sans-serif',
    },
  },
  {
    id: 'warm',
    label: 'Warm',
    words: 'Use a cream background, warm brown text and rounded shapes.',
    theme: {
      ...BASE_TYPE,
      'color.background': '#FCECD8',
      'color.surface': '#F2DAC2',
      'color.text': '#592B20',
      'color.muted': '#7D5345',
      'color.accent': '#BD4929',
      'color.accent2': '#F39352',
      'color.accent3': '#6A473D',
      'color.onAccent': '#FFFFFF',
      'color.border': '#E4C5A8',
      'font.heading': 'Georgia, serif',
      'font.body': 'system-ui, sans-serif',
    },
  },
  {
    id: 'minimal',
    label: 'Minimal',
    words: 'Keep it minimal with a white background and blue accents.',
    theme: {
      ...BASE_TYPE,
      'color.background': '#FFFFFF',
      'color.surface': '#EEF4FF',
      'color.text': '#14223D',
      'color.muted': '#556582',
      'color.accent': '#1767E3',
      'color.accent2': '#0A9689',
      'color.accent3': '#DA821C',
      'color.onAccent': '#FFFFFF',
      'color.border': '#D5E0F2',
      'font.heading': 'system-ui, sans-serif',
      'font.body': 'system-ui, sans-serif',
    },
  },
  {
    id: 'creative',
    label: 'Creative',
    words: 'Use playful violet graphics and strong modern typography.',
    theme: {
      ...BASE_TYPE,
      'color.background': '#EEEAFF',
      'color.surface': '#DDD8FA',
      'color.text': '#271559',
      'color.muted': '#5D4C8A',
      'color.accent': '#6741E9',
      'color.accent2': '#DC7199',
      'color.accent3': '#342693',
      'color.onAccent': '#FFFFFF',
      'color.border': '#CCC3F5',
      'font.heading': 'Arial, sans-serif',
      'font.body': 'system-ui, sans-serif',
    },
  },
  {
    id: 'academic',
    label: 'Academic',
    words: 'Use academic serif headings and a restrained navy palette.',
    theme: {
      ...BASE_TYPE,
      'color.background': '#E8F1FB',
      'color.surface': '#D6E4F5',
      'color.text': '#0B285D',
      'color.muted': '#425982',
      'color.accent': '#24458D',
      'color.accent2': '#3D82AF',
      'color.accent3': '#C37246',
      'color.onAccent': '#FFFFFF',
      'color.border': '#BDD1EB',
      'font.heading': 'Georgia, serif',
      'font.body': 'system-ui, sans-serif',
    },
  },
]

const HEX_SIX = /^#([0-9a-f]{6})$/i
const HEX_THREE = /^#([0-9a-f]{3})$/i

export function normalizeHex(value: string): string {
  const trimmed = value.trim()
  if (HEX_SIX.test(trimmed)) return trimmed.toLowerCase()
  const short = HEX_THREE.exec(trimmed)
  if (short?.[1]) {
    const [r, g, b] = short[1]
    return `#${r}${r}${g}${g}${b}${b}`.toLowerCase()
  }
  return '#000000'
}

export function normalizeSearch(value: string): string {
  return value
    .toLowerCase()
    .normalize('NFD')
    .replace(/[\u0300-\u036f]/g, '')
    .replace(/\u0111/g, 'd')
}

export function mixHex(first: string, second: string, ratio: number): string {
  const a = normalizeHex(first)
  const b = normalizeHex(second)
  const channels = [1, 3, 5].map(offset => {
    const x = parseInt(a.slice(offset, offset + 2), 16)
    const y = parseInt(b.slice(offset, offset + 2), 16)
    return Math.round(x * (1 - ratio) + y * ratio)
      .toString(16)
      .padStart(2, '0')
  })
  return `#${channels.join('')}`
}

export function relativeLuminance(value: string): number {
  const hex = normalizeHex(value)
  return [1, 3, 5].reduce((sum, offset, index) => {
    const channel = parseInt(hex.slice(offset, offset + 2), 16) / 255
    const linear = channel < 0.04045 ? channel / 12.92 : ((channel + 0.055) / 1.055) ** 2.4
    const weight = [0.2126, 0.7152, 0.0722][index] ?? 0
    return sum + weight * linear
  }, 0)
}

export function toHsl(value: string): readonly [number, number, number] {
  const hex = normalizeHex(value)
  const r = parseInt(hex.slice(1, 3), 16) / 255
  const g = parseInt(hex.slice(3, 5), 16) / 255
  const b = parseInt(hex.slice(5, 7), 16) / 255
  const hi = Math.max(r, g, b)
  const lo = Math.min(r, g, b)
  const span = hi - lo
  const l = (hi + lo) / 2
  if (!span) return [0, 0, l * 100]
  const hue = hi === r ? (g - b) / span : hi === g ? (b - r) / span + 2 : (r - g) / span + 4
  return [(hue * 60 + 360) % 360, (100 * span) / (1 - Math.abs(2 * l - 1)), 100 * l]
}

export function fromHsl(channels: readonly [number, number, number]): string {
  const [h, s, l] = channels
  const amp = (s / 100) * Math.min(l, 100 - l)
  const parts = [0, 8, 4].map(offset => {
    const k = (offset + h / 30) % 12
    const v = l - amp * Math.max(-1, Math.min(1, k - 3, 9 - k))
    return Math.round((v * 255) / 100)
      .toString(16)
      .padStart(2, '0')
  })
  return `#${parts.join('')}`
}

const HUE_FAMILIES: readonly (readonly [number, string])[] = [
  [15, 'red'],
  [39, 'orange'],
  [53, 'gold'],
  [70, 'yellow'],
  [93, 'lime'],
  [152, 'green'],
  [180, 'teal'],
  [198, 'cyan'],
  [248, 'blue'],
  [286, 'purple'],
  [320, 'magenta'],
  [347, 'pink'],
  [360, 'red'],
]

/** Plain-language name for a hex color, matching the design-systems studio prototype. */
export function colorName(value: string): string {
  const [h, s, l] = toHsl(value)
  if (l < 3) return 'Black'
  if (l > 99) return 'White'
  if (s < 9) return l > 78 ? 'Light gray' : l < 35 ? 'Dark gray' : 'Gray'
  const family = HUE_FAMILIES.find(([limit]) => h < limit)?.[1] ?? 'gray'
  if (l > 90) return `Pale ${family}`
  if (l > 67) return `Light ${family}`
  if (family === 'blue') {
    if (l < 24) return 'Navy'
    if (s < 34) return l < 42 ? 'Slate blue' : 'Blue gray'
    if (l < 38) return 'Deep blue'
    if (h < 210) return 'Ocean blue'
    if (s > 64) return 'Royal blue'
  }
  if (l < 25) return `Dark ${family}`
  if (s < 38) return `Muted ${family}`
  return family.charAt(0).toUpperCase() + family.slice(1)
}

export const SLIDE_COLOR_ROLES = [
  'color.accent',
  'color.accent2',
  'color.accent3',
  'color.background',
  'color.surface',
  'color.text',
] as const

export const SUPPORTING_COLOR_ROLES = ['color.muted', 'color.border', 'color.onAccent'] as const

/** Builds the grouped palette list (6 primary slide colors + supporting theme/cover/section colors). */
export function paletteEntries(
  theme: ThemeValues,
  labels: Readonly<Record<string, string>>,
  slideLayout?: DesignSystemSlideLayout | null,
): readonly PaletteEntry[] {
  const slide: PaletteEntry[] = SLIDE_COLOR_ROLES.map(key => ({
    key,
    label: labels[key] ?? key,
    hex: theme[key],
    group: 'slide',
  }))

  const supporting: PaletteEntry[] = SUPPORTING_COLOR_ROLES.map(key => ({
    key,
    label: labels[key] ?? key,
    hex: theme[key],
    group: 'supporting',
  }))

  if (slideLayout?.cover) {
    supporting.push(
      {
        key: 'cover.background',
        label: labels['cover.background'] ?? 'Cover background',
        hex: slideLayout.cover.background,
        group: 'supporting',
      },
      {
        key: 'cover.text',
        label: labels['cover.text'] ?? 'Cover text',
        hex: slideLayout.cover.text,
        group: 'supporting',
      },
    )
    if (slideLayout.cover.gradient) {
      supporting.push({
        key: 'cover.gradient',
        label: labels['cover.gradient'] ?? 'Cover gradient',
        hex: slideLayout.cover.gradient,
        group: 'supporting',
      })
    }
  }

  if (slideLayout?.section) {
    supporting.push(
      {
        key: 'section.background',
        label: labels['section.background'] ?? 'Section background',
        hex: slideLayout.section.background,
        group: 'supporting',
      },
      {
        key: 'section.text',
        label: labels['section.text'] ?? 'Section text',
        hex: slideLayout.section.text,
        group: 'supporting',
      },
    )
  }

  return [...slide, ...supporting]
}

/** Human-readable font name: uploaded brand font filename without extension, else first CSS font family. */
export function fontDisplayName(
  role: 'font.heading' | 'font.body',
  theme: ThemeValues,
  brandAssets: readonly BrandAssetView[],
  defaultLabel: string,
): string {
  const file = brandAssets.find(asset => asset.kind === 'font' && asset.role === role)?.name
  if (file) return file.replace(/\.[^.]+$/, '')
  const family = theme[role].split(',')[0]?.replace(/['"]/g, '').trim()
  return !family || family === 'system-ui' ? defaultLabel : family
}

export function spacingLabel(spaceUnit: number): 'Compact' | 'Balanced' | 'Spacious' {
  if (spaceUnit <= 6) return 'Compact'
  if (spaceUnit >= 10) return 'Spacious'
  return 'Balanced'
}

export function themeDescription(
  theme: ThemeValues,
  brandAssets: readonly BrandAssetView[],
  defaultFontLabel: string,
): string {
  const heading = fontDisplayName('font.heading', theme, brandAssets, defaultFontLabel)
  const tone = relativeLuminance(theme['color.background']) > 0.44 ? 'light' : 'dark'
  const spacing = spacingLabel(theme['space.unit']).toLowerCase()
  return `${heading} headings on a ${tone} background with ${spacing} margins.`
}
