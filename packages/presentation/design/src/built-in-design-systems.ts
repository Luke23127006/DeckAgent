import type { DeckKind, DesignSystem, FrameShape, SlideKindStyle, SlideLayout, ThemeValues } from './contracts.ts'

/** The roles of DeckAgent Neutral that the built-in design systems of the deck kinds keep (BR-017.V11). */
const sharedRoles = {
  'font.heading': 'system-ui, sans-serif',
  'font.body': 'system-ui, sans-serif',
  'type.display': 48,
  'type.heading': 36,
  'type.body': 24,
  'type.caption': 16,
  'space.unit': 8,
  'type.lineHeight': 1.35,
} as const

type Kind = FrameShape['kind']

const shape =
  (kind: Kind) =>
  (
    x: number,
    y: number,
    width: number,
    height: number,
    fill: string | null,
    extra: Partial<FrameShape> = {},
  ): FrameShape => ({
    kind,
    x,
    y,
    width,
    height,
    fill,
    ...extra,
  })

const E = shape('ellipse')
const R = shape('rect')
const RR = shape('roundRect')
const line = (color: string, width: number): Partial<FrameShape> => ({ stroke: { color, width } })

const style = (
  background: string,
  text: string,
  align: 'left' | 'center',
  frame: boolean | readonly FrameShape[],
  extra: Partial<SlideKindStyle> = {},
): SlideKindStyle => ({ background, text, align, frame, ...extra })

interface KindData {
  readonly id: string
  readonly name: string
  readonly deckKind: DeckKind
  readonly c: readonly [string, string, string, string, string, string, string, string, string]
  readonly frame: readonly FrameShape[]
  readonly slideLayout: SlideLayout
}

const data: readonly KindData[] = [
  {
    id: 'pitch-minimal',
    name: 'Pitch Minimal',
    deckKind: 'pitch',
    c: ['#FAFAF7', '#EFEEE8', '#161616', '#5C5C57', '#2563EB', '#16A34A', '#F59E0B', '#FFFFFF', '#E2E1DA'],
    frame: [R(0.05, 0.07, 0.04, 0.008, '#2563EB')],
    slideLayout: {
      titleAlign: 'left',
      cover: style('#FAFAF7', '#161616', 'left', [
        R(0.05, 0.86, 0.9, 0.003, '#161616'),
        R(0.05, 0.855, 0.08, 0.012, '#2563EB'),
      ]),
      section: style('#161616', '#FAFAF7', 'left', false, { numbered: true }),
    },
  },
  {
    id: 'pitch-bold',
    name: 'Pitch Bold Dark',
    deckKind: 'pitch',
    c: ['#0E0F13', '#1B1D24', '#F4F4F5', '#A1A1AA', '#C6F432', '#7DD3FC', '#F472B6', '#0E0F13', '#2E313B'],
    frame: [E(0.82, -0.2, 0.3, 0.53, null, line('#C6F432', 2))],
    slideLayout: {
      titleAlign: 'left',
      cover: style('#0E0F13', '#F4F4F5', 'left', [
        E(0.6, -0.3, 0.6, 1.07, null, line('#C6F432', 2)),
        E(0.7, 0.5, 0.4, 0.71, null, line('#7DD3FC', 2)),
      ]),
      section: style('#C6F432', '#0E0F13', 'left', false, { numbered: true }),
    },
  },
  {
    id: 'pitch-playful',
    name: 'Pitch Playful',
    deckKind: 'pitch',
    c: ['#FFF8EE', '#FFFFFF', '#2B2135', '#6B5E78', '#7C3AED', '#F97316', '#0EA5A4', '#FFFFFF', '#EADFCF'],
    frame: [
      E(0.85, -0.12, 0.25, 0.44, '#7C3AED', { opacity: 0.1 }),
      E(-0.06, 0.82, 0.18, 0.32, '#F97316', { opacity: 0.12 }),
    ],
    slideLayout: {
      titleAlign: 'center',
      cover: style(
        '#7C3AED',
        '#FFFFFF',
        'center',
        [
          E(-0.08, -0.15, 0.35, 0.6, '#FFFFFF', { opacity: 0.15 }),
          E(0.78, 0.6, 0.32, 0.57, '#FFFFFF', { opacity: 0.12 }),
        ],
        { gradient: '#C026D3' },
      ),
      section: style('#C2410C', '#FFFFFF', 'center', false, { numbered: true }),
    },
  },
  {
    id: 'lecture-calm',
    name: 'Lecture Calm',
    deckKind: 'lecture',
    c: ['#FFFDF7', '#F3EFE4', '#1F2933', '#52606D', '#1F6F8B', '#B45309', '#4D7C0F', '#FFFFFF', '#E2DCCB'],
    frame: [R(0, 0, 0.012, 1, '#1F6F8B')],
    slideLayout: {
      titleAlign: 'left',
      cover: style('#1F6F8B', '#FFFFFF', 'left', [R(0.05, 0.8, 0.12, 0.008, '#FFFFFF')]),
      section: style('#F3EFE4', '#1F2933', 'left', [R(0, 0, 0.012, 1, '#B45309')], { numbered: true }),
    },
  },
  {
    id: 'lecture-kids',
    name: 'Lecture Kids',
    deckKind: 'lecture',
    c: ['#F2FBFF', '#FFFFFF', '#173042', '#4A6578', '#0369A1', '#F59E0B', '#E11D48', '#FFFFFF', '#CFE8F5'],
    frame: [E(-0.1, 0.92, 0.6, 0.3, '#BAE6FD'), E(0.45, 0.94, 0.7, 0.3, '#BBF7D0')],
    slideLayout: {
      titleAlign: 'center',
      cover: style('#FDE68A', '#173042', 'center', [
        E(0.8, 0.08, 0.14, 0.25, '#F59E0B'),
        E(-0.1, 0.8, 0.7, 0.45, '#86EFAC'),
        E(0.4, 0.84, 0.8, 0.45, '#4ADE80'),
      ]),
      section: style('#0369A1', '#FFFFFF', 'center', false, { numbered: true }),
    },
  },
  {
    id: 'student-report',
    name: 'Student Report',
    deckKind: 'student',
    c: ['#FFFFFF', '#EEF2FF', '#1E1B4B', '#4B5563', '#4F46E5', '#0D9488', '#DB2777', '#FFFFFF', '#E0E7FF'],
    frame: [E(0.88, -0.15, 0.22, 0.39, '#EEF2FF')],
    slideLayout: {
      titleAlign: 'left',
      cover: style('#EEF2FF', '#1E1B4B', 'left', [
        E(0.7, -0.25, 0.45, 0.8, '#4F46E5', { opacity: 0.12 }),
        E(0.82, 0.55, 0.25, 0.44, '#0D9488', { opacity: 0.15 }),
      ]),
      section: style('#4F46E5', '#FFFFFF', 'left', false, { numbered: true }),
    },
  },
  {
    id: 'student-creative',
    name: 'Student Creative',
    deckKind: 'student',
    c: ['#FFF9E6', '#FFFFFF', '#1F1A14', '#5E554A', '#C2410C', '#2563EB', '#16A34A', '#FFFFFF', '#EADFC4'],
    frame: [
      R(0, 0, 0.333, 0.012, '#EA580C'),
      R(0.333, 0, 0.334, 0.012, '#2563EB'),
      R(0.667, 0, 0.333, 0.012, '#16A34A'),
    ],
    slideLayout: {
      titleAlign: 'left',
      cover: style('#FFF9E6', '#1F1A14', 'left', [
        R(0, 0, 0.333, 0.012, '#EA580C'),
        R(0.333, 0, 0.334, 0.012, '#2563EB'),
        R(0.667, 0, 0.333, 0.012, '#16A34A'),
        R(0.74, 0.64, 0.2, 0.28, '#EA580C'),
        R(0.72, 0.6, 0.2, 0.28, null, line('#1F1A14', 3)),
      ]),
      section: style('#2563EB', '#FFFFFF', 'left', false, { numbered: true }),
    },
  },
  {
    id: 'student-heritage',
    name: 'Heritage',
    deckKind: 'student',
    c: ['#FBF6EC', '#F3E8D2', '#2A1A12', '#6B5446', '#9F1D1D', '#B7791F', '#1F5F4A', '#FFFFFF', '#E5D5B5'],
    frame: [
      R(0.02, 0.035, 0.96, 0.93, null, line('#9F1D1D', 2)),
      R(0.03, 0.053, 0.94, 0.894, null, line('#B7791F', 1)),
    ],
    slideLayout: {
      titleAlign: 'center',
      cover: style(
        '#7F1D1D',
        '#FFF7E6',
        'center',
        [R(0.02, 0.035, 0.96, 0.93, null, line('#FFF7E6', 2)), R(0.03, 0.053, 0.94, 0.894, null, line('#B7791F', 1))],
        { gradient: '#B45309' },
      ),
      section: style(
        '#9F1D1D',
        '#FFF7E6',
        'center',
        [R(0.02, 0.035, 0.96, 0.93, null, line('#FFF7E6', 2)), R(0.03, 0.053, 0.94, 0.894, null, line('#B7791F', 1))],
        { numbered: true },
      ),
    },
  },
  {
    id: 'business-corporate',
    name: 'Business Corporate',
    deckKind: 'business',
    c: ['#FFFFFF', '#F2F4F7', '#101828', '#475467', '#0B4F8A', '#0E9384', '#DC6803', '#FFFFFF', '#EAECF0'],
    frame: [R(0, 0, 1, 0.011, '#0B4F8A')],
    slideLayout: {
      titleAlign: 'left',
      cover: style('#0B1F3A', '#FFFFFF', 'left', [R(0.7, 0, 0.3, 1, '#0B4F8A')]),
      section: style('#F2F4F7', '#101828', 'left', [R(0, 0, 1, 0.011, '#0B4F8A')], { numbered: true }),
    },
  },
  {
    id: 'business-green',
    name: 'Business Green',
    deckKind: 'business',
    c: ['#F6FAF6', '#E3F0E5', '#0F2A1D', '#3F5A4B', '#15803D', '#0369A1', '#CA8A04', '#FFFFFF', '#CFE3D3'],
    frame: [E(0.86, -0.1, 0.2, 0.36, '#DCFCE7'), E(0.92, 0.05, 0.12, 0.21, '#BBF7D0')],
    slideLayout: {
      titleAlign: 'left',
      cover: style(
        '#14532D',
        '#F0FDF4',
        'left',
        [
          RR(0.72, 0.12, 0.22, 0.39, '#FFFFFF', { opacity: 0.1 }),
          E(0.8, 0.5, 0.25, 0.44, '#FFFFFF', { opacity: 0.08 }),
        ],
        { gradient: '#15803D' },
      ),
      section: style('#E3F0E5', '#0F2A1D', 'left', false, { numbered: true }),
    },
  },
]

const kindRules: Readonly<Record<DeckKind, readonly string[]>> = {
  pitch: [
    'One message per slide. The title states the claim.',
    'Show one number large when a number proves the claim.',
    'End with the ask on a closing slide.',
  ],
  lecture: [
    'Start with the learning objectives.',
    'Explain one concept per slide, then give an example.',
    'End with a summary and practice.',
  ],
  student: [
    'Name the method before the results.',
    'Give the source of each number.',
    'Keep the language formal and short.',
  ],
  business: [
    'Start with the executive summary.',
    'Each slide title states the result, not the topic.',
    'Name the decision that the slide asks for.',
  ],
}

function themeOf(c: KindData['c']): ThemeValues {
  const [background, surface, text, muted, accent, accent2, accent3, onAccent, border] = c
  return {
    'color.background': background,
    'color.surface': surface,
    'color.text': text,
    'color.muted': muted,
    'color.accent': accent,
    'color.accent2': accent2,
    'color.accent3': accent3,
    'color.onAccent': onAccent,
    'color.border': border,
    ...sharedRoles,
  }
}

/** The 10 built-in design systems of the deck kinds, after DeckAgent Neutral in the catalog (BR-017.V11). */
export const kindDesignSystems: readonly DesignSystem[] = data.map(item => ({
  id: item.id,
  version: 1,
  name: item.name,
  deckKind: item.deckKind,
  theme: themeOf(item.c),
  rules: kindRules[item.deckKind],
  brandAssets: [],
  frame: item.frame,
  slideLayout: item.slideLayout,
}))
