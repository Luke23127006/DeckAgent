import { memo, type ReactNode } from 'react'
import type {
  BrandAssetView,
  DesignSystemFrameShape,
  DesignSystemSlideLayout,
  DesignSystemView,
  LogoPlacement,
  LogoSize,
  DesignSystemSlideKindStyle,
} from '@deckagent/host-contracts'
import { useBrandAssets } from '../hooks/use-brand-assets.ts'
import { designSystemsText } from '../text.ts'
import { cn } from './ui/cn.ts'

type ThemeValues = DesignSystemView['theme']

const swatchRoles = ['color.accent', 'color.text', 'color.muted', 'color.surface', 'color.border'] as const

/** The logo of a design system on its sample slide. It also loads the fonts of the design system into the page. */
function SampleLogo(props: { readonly assets: readonly BrandAssetView[]; readonly margins: SlideMargins }) {
  const { logoUrl } = useBrandAssets(props.assets)
  const placement = logoPlacementOf(props.assets)
  if (!logoUrl || !placement) return null
  return (
    <img
      data-part="sample-logo"
      alt=""
      src={logoUrl}
      className="absolute"
      style={logoBox(placement, props.margins, LOGO_RATIO)}
    />
  )
}

const logoPlacementOf = (assets: readonly BrandAssetView[] | undefined) =>
  assets?.find(asset => asset.kind === 'logo')?.placement

const LOGO_HEIGHT = { small: 24, medium: 32, large: 40 } as const

/** The width of the logo box, in heights of the logo, as on a slide of a deck. */
const LOGO_RATIO = 8

/** The free space above and below the logo in px, as on a slide of a deck. */
const LOGO_SPACE = 16

/** The margins of a 1280 x 720 slide in px: `side` is left and right, `edge` is top and bottom without a logo. */
interface SlideMargins {
  readonly side: number
  readonly edge: number
}

/** The margins of the slides of a design system. With a frame, all margins are equal (BR-017.V10, BR-017.V17). */
function slideMargins({ theme, slideLayout }: SampleDesign, hasFrame: boolean): SlideMargins {
  const side = slideLayout?.margin ?? Math.min(96, Math.max(24, theme['space.unit'] * 4))
  return { side, edge: hasFrame ? side : 32 }
}

/** The top or bottom margin at the edge of the logo. It has space for the logo (BR-017.V17). */
const logoMargin = (edge: number, size: LogoSize) => Math.max(edge, LOGO_HEIGHT[size] + 2 * LOGO_SPACE)

const percent = (value: number, total: number) => `${Number(((value / total) * 100).toFixed(3))}%`

/** The box of the logo in the margin of a 1280 x 720 slide, as percents of the sample (BR-017.V8). */
function logoBox(placement: LogoPlacement, margins: SlideMargins, ratio: number) {
  const height = LOGO_HEIGHT[placement.size]
  const vertical = placement.corner.startsWith('top') ? 'top' : 'bottom'
  const side = placement.corner.endsWith('left') ? 'left' : 'right'
  return {
    [vertical]: percent((logoMargin(margins.edge, placement.size) - height) / 2, 720),
    [side]: percent(margins.side, 1280),
    height: percent(height, 720),
    width: percent(height * ratio, 1280),
    objectFit: 'contain' as const,
    objectPosition: `${side} center`,
  }
}

/** A length in px of the 1280 x 720 slide. The sample is a container, so the length scales with it. */
export const slidePx = (value: number) => `${Number((value / 12.8).toFixed(3))}cqw`

/** The part of a design that gives the content area of a slide. */
export interface SampleDesign {
  readonly theme: ThemeValues
  readonly slideLayout?: DesignSystemSlideLayout | null | undefined
  readonly brandAssets?: readonly BrandAssetView[] | undefined
  readonly frame?: readonly DesignSystemFrameShape[] | undefined
}

/** The content area of a sample slide, with the margins and the text styles of an HTML slide (FR-151). */
export function SampleSlide(props: {
  readonly design: SampleDesign
  readonly hasFrame?: boolean
  readonly part: string
  readonly className?: string
  readonly children: ReactNode
}) {
  const { theme, slideLayout, brandAssets, frame } = props.design
  const isCentered = slideLayout?.titleAlign === 'center'
  const logo = logoPlacementOf(brandAssets)
  const { side, edge } = slideMargins(props.design, props.hasFrame ?? !!frame?.length)
  const [top, bottom] = (['top', 'bottom'] as const).map(name =>
    slidePx(logo?.corner.startsWith(name) ? logoMargin(edge, logo.size) : edge),
  )
  return (
    <div
      data-part={props.part}
      className={cn('absolute inset-0 grid wrap-anywhere', props.className)}
      style={{
        justifyItems: isCentered ? 'center' : undefined,
        textAlign: isCentered ? 'center' : undefined,
        padding: `${top} ${slidePx(side)} ${bottom}`,
        gap: slidePx(32),
        color: theme['color.text'],
        fontFamily: theme['font.body'],
        fontSize: slidePx(theme['type.body']),
        lineHeight: theme['type.lineHeight'],
      }}
    >
      {props.children}
    </div>
  )
}

const ROUND_CORNER = 0.16667

/** The slide frame behind the sample, in px of the 1280 x 720 slide (BR-017.V9). */
function SampleFrame(props: { readonly frame: readonly DesignSystemFrameShape[] }) {
  return (
    <svg
      data-part="slide-frame"
      aria-hidden
      viewBox="0 0 1280 720"
      preserveAspectRatio="none"
      className="absolute inset-0 size-full"
    >
      {props.frame.map((shape, index) => {
        const x = shape.x * 1280
        const y = shape.y * 720
        const width = shape.width * 1280
        const height = shape.height * 720
        const key = `${index}-${shape.kind}`
        if (shape.kind === 'ellipse')
          return (
            <ellipse
              key={key}
              cx={x + width / 2}
              cy={y + height / 2}
              rx={width / 2}
              ry={height / 2}
              fill={shape.fill ?? 'none'}
              opacity={shape.opacity}
              stroke={shape.stroke?.color}
              strokeWidth={shape.stroke?.width}
            />
          )
        return (
          <rect
            key={key}
            x={x}
            y={y}
            width={width}
            height={height}
            rx={shape.kind === 'roundRect' ? Math.min(width, height) * ROUND_CORNER : undefined}
            fill={shape.fill ?? 'none'}
            opacity={shape.opacity}
            stroke={shape.stroke?.color}
            strokeWidth={shape.stroke?.width}
          />
        )
      })}
    </svg>
  )
}

const corners = ['top-left', 'top-right', 'bottom-left', 'bottom-right'] as const

/**
 * The 4 places that the logo can take in the margins, with the chosen place marked. `color` is a color of the slide,
 * because a color of the app can be the color of the slide background.
 */
function LogoSlots(props: {
  readonly placement: LogoPlacement | undefined
  readonly margins: SlideMargins
  readonly color: string
}) {
  const size = props.placement?.size ?? 'large'
  return corners.map(corner => {
    const isChosen = props.placement?.corner === corner
    return (
      <span
        key={corner}
        data-part="logo-slot"
        data-chosen={isChosen || undefined}
        className={cn(
          'absolute rounded-xs border border-dashed',
          isChosen && 'border-solid border-(--accent-fill) bg-(--accent-soft)',
        )}
        style={{
          ...logoBox({ corner, size }, props.margins, 4),
          borderColor: isChosen ? undefined : props.color,
        }}
      />
    )
  })
}

/**
 * A small slide drawn from the theme values of a design system, with its logo and fonts (FR-099.f). The size `cover`
 * is a real cover slide at a smaller scale. The other sizes are too small for real text, so they show large text.
 */
export function DesignSample(props: {
  readonly theme: ThemeValues
  readonly size: 'card' | 'row' | 'cover'
  readonly cover?: DesignSystemSlideKindStyle | undefined
  readonly slideLayout?: DesignSystemSlideLayout | null | undefined
  readonly children?: ReactNode
  readonly assets?: readonly BrandAssetView[]
  /** Shows the places of the logo in the margins. Only the setup review uses it. */
  readonly logoSlots?: boolean
  /** The slide frame behind the content of the sample. */
  readonly frame?: readonly DesignSystemFrameShape[]
  /** Tells that the design system has a frame. A cover without the frame has the margins of the other slides. */
  readonly hasFrame?: boolean
}) {
  const { theme, cover, slideLayout } = props
  const hasFrame = props.hasFrame ?? !!props.frame?.length
  const margins = slideMargins({ theme, slideLayout }, hasFrame)
  return (
    <div
      data-part="design-sample"
      aria-hidden
      className={cn(
        '@container relative aspect-video shrink-0 overflow-hidden rounded-md border border-(--line)',
        props.size === 'row' ? 'w-16' : 'w-full',
      )}
      style={{
        // A sample is often in a button, and a button centers its text.
        textAlign: 'left',
        backgroundColor: theme['color.background'],
        backgroundImage: cover?.gradient
          ? `linear-gradient(135deg, ${theme['color.background']}, ${cover.gradient})`
          : undefined,
      }}
    >
      {props.frame && props.frame.length > 0 && <SampleFrame frame={props.frame} />}
      {props.children ??
        (props.size === 'cover' ? (
          <SampleSlide
            part="cover-sample"
            className="content-center"
            design={{ theme, slideLayout, brandAssets: props.assets }}
            hasFrame={hasFrame}
          >
            <p
              data-part="sample-title"
              className="m-0 font-bold text-wrap"
              style={{
                maxWidth: slidePx(1080),
                color: theme['color.text'],
                fontFamily: theme['font.heading'],
                fontSize: slidePx(theme['type.display']),
              }}
            >
              {designSystemsText.sampleTitle}
            </p>
            <p className="m-0 text-wrap" style={{ maxWidth: slidePx(1000) }}>
              {designSystemsText.sampleBody}
            </p>
          </SampleSlide>
        ) : (
          <>
            {!props.frame?.length && (
              <span
                data-part="sample-accent"
                className="absolute top-0 left-[7.5%] h-[30%] w-[1.5%]"
                style={{ backgroundColor: theme['color.accent'] }}
              />
            )}
            <p
              data-part="sample-title"
              className="absolute inset-x-[7.5%] top-[39%] m-0 truncate text-[8cqw]/[1.1] font-semibold text-wrap"
              style={{ color: theme['color.text'], fontFamily: theme['font.heading'] }}
            >
              {designSystemsText.sampleTitle}
            </p>
            <p
              className="absolute inset-x-[7.5%] top-[60%] m-0 truncate text-[4cqw] text-wrap"
              style={{ color: theme['color.muted'], fontFamily: theme['font.body'] }}
            >
              {designSystemsText.sampleBody}
            </p>
          </>
        ))}
      {props.logoSlots && (
        <LogoSlots placement={logoPlacementOf(props.assets)} margins={margins} color={theme['color.muted']} />
      )}
      {props.assets && props.assets.length > 0 && <SampleLogo assets={props.assets} margins={margins} />}
    </div>
  )
}

/** The main colors of a design system, as small circles. */
export const Swatches = memo(function Swatches(props: { readonly theme: ThemeValues }) {
  return (
    <span aria-hidden className="flex items-center gap-1">
      {swatchRoles.map(role => (
        <span
          key={role}
          data-part="swatch"
          className="size-3 rounded-full border border-(--line)"
          style={{ backgroundColor: props.theme[role] }}
        />
      ))}
    </span>
  )
})
