import type { DeckSnapshot, LogoCorner, SlidePreviewPayload } from '@deckagent/host-contracts'

type DeckSlide = DeckSnapshot['slides'][number]
type DesignSnapshot = NonNullable<DeckSnapshot['design']>

/**
 * The slide CSP. It comes before the slide HTML in `srcdoc`, so the slide cannot load a network source. The `srcdoc`
 * document also keeps the CSP of the Host.
 */
export const slideCsp = `<meta http-equiv="Content-Security-Policy" content="default-src 'none'; img-src data:; font-src data:; style-src 'unsafe-inline'; base-uri 'none'; form-action 'none'">`

/** A text of the chrome of a shown slide: the page number, the deck title or the section title (FR-099.l). */
export interface ChromeText {
  readonly corner: LogoCorner
  readonly text: string
}

/** The chrome of a shown slide, and the design and layout that give its margin and colour. */
export interface SlideChrome {
  readonly texts: readonly ChromeText[]
  readonly design: DesignSnapshot
  readonly layout: string | undefined
  /** The part number of a numbered section slide (FR-099.m). */
  readonly part?: string
}

/**
 * The chrome texts of slide `index`, in the order of the chrome of the slide layout. A cover slide has none. The page
 * number follows the order of now, and the section title is the title of the last section slide at or before it. The
 * deck title is the title of the cover slide, or `chatTitle` when the deck has no cover slide.
 */
export function slideChromeTexts(
  design: DesignSnapshot | undefined,
  slides: readonly DeckSlide[],
  index: number,
  chatTitle: string,
): readonly ChromeText[] {
  const slide = slides[index]
  const chrome = design?.slideLayout?.chrome
  if (!slide || !chrome || slide.layout === 'cover') return []
  const section = slides.slice(0, index + 1).findLast(item => item.layout === 'section')
  const deckTitle = slides.find(item => item.layout === 'cover')?.title ?? chatTitle
  return chrome.flatMap(item => {
    if (item.role === 'page-number') return [{ corner: item.corner, text: String(index + 1) }]
    if (item.role === 'deck-title') return [{ corner: item.corner, text: deckTitle }]
    return section ? [{ corner: item.corner, text: section.title }] : []
  })
}

/**
 * The part number of slide `index`: the count of section slides up to it in the order of now, with two digits. Only a
 * section slide of a design whose section style is numbered has one (FR-099.m).
 */
export function slidePartNumber(
  design: DesignSnapshot | undefined,
  slides: readonly DeckSlide[],
  index: number,
): string | undefined {
  if (slides[index]?.layout !== 'section' || design?.slideLayout?.section?.numbered !== true) return undefined
  const count = slides.slice(0, index + 1).filter(item => item.layout === 'section').length
  return String(count).padStart(2, '0')
}

const MARGIN = 'var(--slide-margin, calc(var(--space-unit)*4))'
/** The top or bottom margin. A slide from before these margins has one margin on each side. */
const edgeMargin = (edge: 'top' | 'bottom') => `var(--slide-margin-${edge}, ${MARGIN})`
const PSEUDO = ['html::before', 'html::after', 'body::before'] as const

const cssString = (value: string) => `"${value.replaceAll('\\', '\\\\').replaceAll('"', '\\"')}"`

/** The CSS that draws the chrome texts over an HTML slide. It adds no element to the slide. */
function chromeCss(texts: readonly ChromeText[], part: string | undefined): string {
  const number =
    part === undefined
      ? ''
      : `h1::before{content:${cssString(part)};position:absolute;top:${edgeMargin('top')};left:${MARGIN};font-family:var(--font-heading);font-size:var(--type-display);font-weight:700;line-height:1;color:var(--color-text);pointer-events:none}`
  return (
    texts
      .map((item, at) => {
        const vertical = item.corner.startsWith('top') ? 'top' : 'bottom'
        const side = item.corner.endsWith('left') ? 'left' : 'right'
        return `${PSEUDO[at]}{content:${cssString(item.text)};position:absolute;${vertical}:calc((${edgeMargin(vertical)} - var(--type-caption)*1.35)/2);${side}:${MARGIN};font-family:var(--font-body);font-size:var(--type-caption);line-height:1.35;color:var(--color-muted);white-space:nowrap;pointer-events:none}`
      })
      .join('') + number
  )
}

const xml = (value: string) =>
  value.replaceAll('&', '&amp;').replaceAll('<', '&lt;').replaceAll('>', '&gt;').replaceAll('"', '&quot;')

/** An SVG image of the preview with the chrome texts over it. */
function chromeImage(dataUrl: string, chrome: SlideChrome): string {
  const { design, layout } = chrome
  const margin = design.slideLayout?.margin ?? design.theme['space.unit'] * 4
  const style =
    layout === 'cover' || layout === 'closing'
      ? design.slideLayout?.cover
      : layout === 'section'
        ? design.slideLayout?.section
        : undefined
  const fill = style?.text ?? design.theme['color.muted']
  const texts = chrome.texts
    .map(item => {
      const left = item.corner.endsWith('left')
      const top = item.corner.startsWith('top')
      return `<text x="${left ? margin : 1280 - margin}" y="${top ? margin / 2 : 720 - margin / 2}" text-anchor="${left ? 'start' : 'end'}" dominant-baseline="middle" font-family="${xml(design.theme['font.body'])}" font-size="${design.theme['type.caption']}" fill="${xml(fill)}">${xml(item.text)}</text>`
    })
    .join('')
  const part =
    chrome.part === undefined
      ? ''
      : `<text x="${margin}" y="${margin}" text-anchor="start" dominant-baseline="hanging" font-family="${xml(design.theme['font.heading'])}" font-size="${design.theme['type.display']}" font-weight="700" fill="${xml(style?.text ?? design.theme['color.text'])}">${xml(chrome.part)}</text>`
  const svg = `<svg xmlns="http://www.w3.org/2000/svg" width="1280" height="720" viewBox="0 0 1280 720"><image href="${xml(dataUrl)}" width="1280" height="720"/>${texts}${part}</svg>`
  return `data:image/svg+xml;charset=utf-8,${encodeURIComponent(svg)}`
}

/**
 * The only owner of a deck preview iframe. Slide HTML never joins the document of the app: it renders in an iframe
 * with an empty `sandbox` attribute, which gives it an opaque origin. A sample slide loads by `src` from the Host, which
 * serves it with a sandbox CSP.
 */
export function SlideFrame(props: {
  readonly html?: string | undefined
  readonly preview?: SlidePreviewPayload | undefined
  readonly src?: string
  readonly title?: string
  readonly hidden?: boolean
  /** A thumbnail: hidden from assistive technology and from the tab order. */
  readonly decorative?: boolean
  readonly interactive?: boolean
  /** The `@font-face` rules of the fonts of the deck design system (FR-099.f). */
  readonly fontCss?: string
  /** The page number, the deck title and the section title over the slide (FR-099.l). */
  readonly chrome?: SlideChrome | undefined
}) {
  const chrome =
    props.chrome && (props.chrome.texts.length > 0 || props.chrome.part !== undefined) ? props.chrome : undefined
  if (props.preview?.kind === 'image') {
    return (
      <img
        src={chrome ? chromeImage(props.preview.dataUrl, chrome) : props.preview.dataUrl}
        alt={props.decorative ? '' : (props.title ?? '')}
        width={1280}
        height={720}
        draggable={false}
        hidden={props.hidden}
        aria-hidden={props.decorative ? 'true' : undefined}
        className={props.interactive === false ? 'pointer-events-none' : undefined}
      />
    )
  }

  const effectiveHtml = props.preview?.kind === 'html' ? props.preview.html : props.html
  return (
    <iframe
      // A frame can keep its first document when `srcdoc` changes while that document loads. The fonts of the deck
      // arrive at that time, so they get a new frame. The length is a short key of the font rules.
      key={props.fontCss?.length}
      sandbox=""
      referrerPolicy="no-referrer"
      title={props.title}
      src={props.src}
      srcDoc={
        effectiveHtml === undefined
          ? undefined
          : `${slideCsp}${props.fontCss ? `<style>${props.fontCss}</style>` : ''}${chrome ? `<style>${chromeCss(chrome.texts, chrome.part)}</style>` : ''}${effectiveHtml}`
      }
      hidden={props.hidden}
      aria-hidden={props.decorative ? 'true' : undefined}
      tabIndex={props.decorative ? -1 : undefined}
      className={props.interactive === false ? 'pointer-events-none' : undefined}
    />
  )
}
