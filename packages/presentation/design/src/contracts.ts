import type { DesignCharacteristics } from './characteristics.ts'
import type { LayoutId } from './layouts.ts'

export interface CatalogRef {
  readonly id: string
  readonly version: number
}

export interface ThemeValues {
  readonly 'color.background': string
  readonly 'color.surface': string
  readonly 'color.text': string
  readonly 'color.muted': string
  readonly 'color.accent': string
  readonly 'color.accent2': string
  readonly 'color.accent3': string
  readonly 'color.onAccent': string
  readonly 'color.border': string
  readonly 'font.heading': string
  readonly 'font.body': string
  readonly 'type.display': number
  readonly 'type.heading': number
  readonly 'type.body': number
  readonly 'type.caption': number
  readonly 'space.unit': number
  readonly 'type.lineHeight': number
}

export type ThemeRole = keyof ThemeValues

/** `kept`: the value of the starting design system. `words`: a value that the brand rules of the user set. `file`: a value that a brand file sets. */
/** Where a theme value comes from. The Host gives `inferred` to a changed value without evidence (FR-170). */
export type ThemeValueSource = 'kept' | 'words' | 'file' | 'inferred'

export interface BrandSource {
  readonly file: string
  readonly location: string
}

export type NotUsedRule =
  | { readonly kind: 'font'; readonly role: 'font.heading' | 'font.body'; readonly value: string }
  | { readonly kind: 'other'; readonly text: string; readonly reason: string; readonly from: BrandSource | null }

export interface RuleConflict {
  readonly subject: string
  readonly values: readonly string[]
  /** The layout ID or `all` for the whole design. An absent scope is the whole design. */
  readonly scope?: string
}

export interface BrandReading {
  readonly theme: ThemeValues
  readonly sources: Readonly<Record<ThemeRole, ThemeValueSource>>
  readonly rules: readonly string[]
  readonly notUsed: readonly NotUsedRule[]
  readonly conflicts: readonly RuleConflict[]
  readonly fileSources: Readonly<Partial<Record<ThemeRole, BrandSource>>>
  readonly ruleSources: readonly (BrandSource | null)[]
  readonly logoPlacementFrom: 'kept' | 'words' | 'file' | null
  readonly logoPlacementFile: BrandSource | null
}

/** Where the logo goes on each slide: a corner and a size (BR-017.V8). */
export interface LogoPlacement {
  readonly corner: 'top-left' | 'top-right' | 'bottom-left' | 'bottom-right'
  readonly size: 'small' | 'medium' | 'large'
}

/** A picture of a sample PPTX. `hash` is the SHA-256 hex of its bytes. The box is in fractions of the slide size. */
export interface PptxPicture {
  readonly hash: string
  readonly part: 'master' | 'layout' | 'slide'
  readonly index: number
  readonly x: number
  readonly y: number
  readonly width: number
  readonly height: number
}

export interface PptxPictureFile {
  readonly name: string
  readonly pictures: readonly PptxPicture[]
}

/** A filled shape of the slide frame, drawn behind the content (BR-017.V9). The box is in fractions of the slide. */
export interface FrameShape {
  readonly kind: 'rect' | 'roundRect' | 'ellipse'
  readonly x: number
  readonly y: number
  readonly width: number
  readonly height: number
  /** `null` only with a stroke. */
  readonly fill: string | null
  /** 0.05 to 1. */
  readonly opacity?: number
  /** A line of 1 to 8 px on the edge of the shape. */
  readonly stroke?: { readonly color: string; readonly width: number }
}

/** A filled shape of a sample PPTX, with its box in fractions of the slide size and whether it has text. */
export interface PptxShape {
  readonly part: 'master' | 'layout' | 'slide'
  readonly index: number
  readonly kind: FrameShape['kind']
  readonly x: number
  readonly y: number
  readonly width: number
  readonly height: number
  readonly fill: string
  readonly text: boolean
}

/** The look of a cover slide or a section slide (BR-017.V10). */
export interface SlideKindStyle {
  readonly background: string
  readonly text: string
  readonly align: 'left' | 'center'
  /** `true`: the frame of the design system. A list: the frame of this slide kind. */
  readonly frame: boolean | readonly FrameShape[]
  /** The end colour of a 135° gradient from `background`. */
  readonly gradient?: string
  /** Only on section slides: the browser numbers the parts (FR-099.m). */
  readonly numbered?: boolean
}

/** A text that the browser shows in a corner of each slide, except a cover slide (FR-099.l). */
export type ChromeRole = 'page-number' | 'deck-title' | 'section-title'

export interface ChromeItem {
  readonly role: ChromeRole
  readonly corner: LogoPlacement['corner']
}

/** The slide layout of a design system (BR-017.V10). Each key is optional, and at least one key is present. */
export interface SlideLayout {
  readonly margin?: number
  readonly titleAlign?: 'left' | 'center'
  readonly cover?: SlideKindStyle
  readonly section?: SlideKindStyle
  readonly chrome?: readonly ChromeItem[]
}

/** A text box of a sample slide. The box is in fractions of the slide, and `size` is in px of a 1280 px slide. */
export interface PptxSlideText {
  readonly text: string
  readonly x: number
  readonly y: number
  readonly width: number
  readonly height: number
  readonly size: number
  readonly align: 'left' | 'center' | 'right'
  readonly colour: string | null
}

/** The facts of one sample slide: its solid background, a picture that fills it, and its text boxes. */
export interface PptxSlideFacts {
  readonly background: string | null
  readonly picture: boolean
  readonly texts: readonly PptxSlideText[]
}

/** The slide layout that a sample PPTX gives, with the counts of the parts that it does not take (FR-099.k). */
export interface SlideLayoutReading {
  readonly slideLayout: SlideLayout
  readonly from: BrandSource
  readonly lowContrast: number
  readonly pictures: number
  readonly sharedCorners: number
}

/** The frame that a sample PPTX gives, with the counts of the repeated shapes that it does not take (FR-099.j). */
export interface SlideFrameReading {
  readonly frame: readonly FrameShape[]
  readonly from: BrandSource
  readonly textShapes: number
  readonly lowContrast: number
  readonly overLimit: number
}

/** The filled shapes of one sample PPTX and the count of its slides. */
export interface PptxShapeFile {
  readonly name: string
  readonly slideCount: number
  readonly shapes: readonly PptxShape[]
}

/** The logo placement that a sample PPTX gives: one corner, or `unclear` when the logo is in no corner or in two. */
export type PptxLogoPlacement =
  | { readonly kind: 'placed'; readonly placement: LogoPlacement; readonly from: BrandSource }
  | { readonly kind: 'unclear'; readonly from: BrandSource }

/** A logo or font that a design system keeps. The Host keeps the bytes under the ID: `ba-` and the SHA-256 hex. */
export interface BrandAsset {
  readonly id: string
  readonly kind: 'logo' | 'font'
  readonly name: string
  readonly mediaType: 'image/png' | 'image/jpeg' | 'image/svg+xml' | 'font/ttf' | 'font/otf' | 'font/woff2'
  readonly role: 'font.heading' | 'font.body' | null
  /** Only a logo has a placement. A logo without one is not on the slides. */
  readonly placement?: LogoPlacement
}

export interface DesignSystem extends CatalogRef {
  readonly name: string
  readonly theme: ThemeValues
  readonly rules: readonly string[]
  readonly brandAssets: readonly BrandAsset[]
  readonly frame?: readonly FrameShape[]
  readonly slideLayout?: SlideLayout
  readonly profile?: DesignProfile
}

export interface DesignCatalog {
  readonly designSystems: readonly DesignSystem[]
}

export interface Layout {
  readonly id: LayoutId
  readonly contentKinds: readonly ContentBlock['kind'][]
  readonly capacity: Readonly<Record<string, number>>
}

export type DeckFormat = 'html' | 'pptx'

export interface Template extends CatalogRef {
  readonly name: string
  readonly format: DeckFormat
  readonly layouts: readonly Layout[]
}

export interface DesignSnapshot {
  readonly format: DeckFormat
  readonly designSystem: CatalogRef
  readonly template: CatalogRef
  readonly theme: ThemeValues
  readonly rules: readonly string[]
  /** One kind for each rule. A snapshot from before the kinds has none. */
  readonly ruleKinds?: DesignProfile['ruleKinds']
  readonly brandAssets: readonly BrandAsset[]
  readonly frame?: readonly FrameShape[]
  readonly slideLayout?: SlideLayout
  readonly viewport: { readonly width: 1280; readonly height: 720 }
  readonly fingerprint: string
}

export type ContentBlock =
  | { readonly kind: 'subtitle' | 'lead' | 'text' | 'source-note'; readonly text: string }
  | { readonly kind: 'bullets'; readonly items: readonly string[] }
  | { readonly kind: 'columns'; readonly columns: readonly { readonly bullets: readonly string[] }[] }
  | { readonly kind: 'metrics'; readonly items: readonly { readonly value: string; readonly label: string }[] }
  | { readonly kind: 'image'; readonly attachmentId: string; readonly caption?: string }
  | {
      readonly kind: 'web-image'
      readonly query: string
      readonly caption?: string
      readonly required?: boolean
      readonly intent?: WebImageIntent
      readonly provider?: 'tavily' | 'commons'
      readonly replace?: boolean
    }

export interface WebImageIntent {
  readonly subject: string
  readonly role: string
  readonly mustInclude: readonly string[]
  readonly mustAvoid: readonly string[]
  readonly aspect: 'landscape' | 'portrait' | 'square' | 'any'
}

export interface SlideContentPlan {
  readonly title: string
  readonly blocks: readonly ContentBlock[]
}

export interface LayoutIssue {
  readonly code: 'DESIGN_LAYOUT_INCOMPATIBLE'
  readonly slideIndex: number
  readonly path: string
  readonly message: string
  readonly expected: string
  readonly layoutId?: Layout['id']
  readonly actual?: number
  readonly limit?: number
}

export class DesignError extends Error {
  /** `reason` tells a model what to repair in a refused reading. The Host does not send it over HTTP. */
  constructor(
    readonly code: string,
    readonly reason?: string,
  ) {
    super(code)
    this.name = 'DesignError'
  }
}

export interface SurfaceStyle {
  readonly radius?: number
  readonly gap?: number
  readonly border?: number
}

export interface DesignProfile {
  readonly characteristics?: DesignCharacteristics
  readonly components?: Readonly<
    Partial<Record<'card' | 'table' | 'chart' | 'badge' | 'callout' | 'quote', SurfaceStyle>>
  >
  readonly layouts: readonly (SurfaceStyle & {
    readonly id: LayoutId
    readonly source: 'agent' | 'sample' | 'deck' | 'user'
  })[]
  readonly tokens: SurfaceStyle & {
    readonly gridColumns?: number
    readonly shadow?: 'none' | 'soft' | 'strong'
  }
  readonly visual: Readonly<
    Partial<Record<'image' | 'icon' | 'illustration' | 'chart' | 'table' | 'motion' | 'staticFallback', string>>
  >
  readonly ruleKinds: readonly ('required' | 'preferred' | 'forbidden')[]
}
