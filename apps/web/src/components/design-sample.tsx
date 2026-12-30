import { memo, type ReactNode } from 'react'
import type {
  BrandAssetView,
  DesignSystemFrameShape,
  DesignSystemView,
  LogoPlacement,
  DesignSystemSlideKindStyle,
} from '@deckagent/host-contracts'
import { useBrandAssets } from '../hooks/use-brand-assets.ts'
import { designSystemsText } from '../text.ts'
import { cn } from './ui/cn.ts'

type ThemeValues = DesignSystemView['theme']

const swatchRoles = ['color.accent', 'color.text', 'color.muted', 'color.surface', 'color.border'] as const

/** The logo of a design system on its sample slide. It also loads the fonts of the design system into the page. */
function SampleLogo(props: { readonly assets: readonly BrandAssetView[]; readonly spaceUnit: number }) {
  const { logoUrl } = useBrandAssets(props.assets)
  const placement = props.assets.find(asset => asset.kind === 'logo')?.placement
  if (!logoUrl || !placement) return null
  return (
    <img
      data-part="sample-logo"
      alt=""
      src={logoUrl}
      className="absolute"
      style={logoBox(placement, props.spaceUnit)}
    />
  )
}

const LOGO_HEIGHT = { small: 24, medium: 32, large: 40 } as const
const percent = (value: number, total: number) => `${Number(((value / total) * 100).toFixed(3))}%`

/** The box of the logo in the margin of a 1280 x 720 slide, as percents of the sample (BR-017.V8). */
function logoBox(placement: LogoPlacement, spaceUnit: number) {
  const margin = spaceUnit * 4
  const height = Math.min(LOGO_HEIGHT[placement.size], margin - 8)
  const vertical = placement.corner.startsWith('top') ? 'top' : 'bottom'
  const side = placement.corner.endsWith('left') ? 'left' : 'right'
  return {
    [vertical]: percent((margin - height) / 2, 720),
    [side]: percent(margin, 1280),
    height: percent(height, 720),
    width: percent(height * 4, 1280),
    objectFit: 'contain' as const,
    objectPosition: `${side} center`,
  }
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

/** The 4 places that the logo can take in the margins, with the chosen place marked. */
function LogoSlots(props: { readonly placement: LogoPlacement | null; readonly spaceUnit: number }) {
  const size = props.placement?.size ?? 'large'
  return corners.map(corner => (
    <span
      key={corner}
      data-part="logo-slot"
      data-chosen={props.placement?.corner === corner || undefined}
      className={cn(
        'absolute rounded-xs border border-dashed border-(--line-strong)',
        props.placement?.corner === corner && 'border-solid border-(--accent-fill) bg-(--accent-soft)',
      )}
      style={logoBox({ corner, size }, props.spaceUnit)}
    />
  ))
}

/** A small slide drawn from the theme values of a design system, with its logo and fonts (FR-099.f). */
export function DesignSample(props: {
  readonly theme: ThemeValues
  readonly size: 'card' | 'row' | 'cover'
  readonly cover?: DesignSystemSlideKindStyle | undefined
  readonly children?: ReactNode
  readonly assets?: readonly BrandAssetView[]
  /** Shows the places of the logo in the margins. Only the setup review uses it. */
  readonly logoSlots?: boolean
  /** The slide frame behind the content of the sample. */
  readonly frame?: readonly DesignSystemFrameShape[]
}) {
  const { theme, cover } = props
  const illustrated = props.size === 'cover' && !props.frame?.length && !cover
  return (
    <div
      data-part="design-sample"
      aria-hidden
      className={cn(
        '@container relative aspect-video shrink-0 overflow-hidden rounded-md border border-(--line)',
        props.size === 'row' ? 'w-16' : 'w-full',
      )}
      style={{
        backgroundColor: theme['color.background'],
        backgroundImage: cover?.gradient
          ? `linear-gradient(135deg, ${theme['color.background']}, ${cover.gradient})`
          : undefined,
      }}
    >
      {props.frame && props.frame.length > 0 && <SampleFrame frame={props.frame} />}
      {props.children ?? (
        <>
          {illustrated ? (
            <svg aria-hidden className="absolute inset-0 size-full" viewBox="0 0 1280 720">
              <path fill={theme['color.accent']} d="M776 630V342a203 203 0 0 1 406 0v288Z" />
              <path fill={theme['color.accent2']} d="M776 630V405a225 225 0 0 1 225 225Z" />
              <circle fill={theme['color.accent3']} cx="1080" cy="248" r="68" />
              <path
                fill="none"
                stroke={theme['color.onAccent']}
                strokeWidth="4"
                d="M855 630a327 327 0 0 1 327-327M920 630a262 262 0 0 1 262-262M985 630a197 197 0 0 1 197-197M1050 630a132 132 0 0 1 132-132"
              />
              <path fill={theme['color.accent']} d="M96 112h74v14H96z" />
            </svg>
          ) : (
            !cover &&
            !props.frame?.length && (
              <span
                data-part="sample-accent"
                className="absolute top-0 left-[7.5%] h-[42%] w-[1%]"
                style={{ backgroundColor: theme['color.accent'] }}
              />
            )
          )}
          <p
            data-part="sample-title"
            className={cn(
              'absolute left-[7.5%] m-0 font-semibold text-wrap',
              illustrated
                ? 'top-[33%] right-[42%] text-[7.4cqw]/[1.02] tracking-tight'
                : 'top-[39%] right-[7.5%] truncate text-[8cqw]/[1.1]',
            )}
            style={{ color: theme['color.text'], fontFamily: theme['font.heading'], textAlign: cover?.align }}
          >
            {designSystemsText.sampleTitle}
          </p>
          <p
            className={cn(
              'absolute left-[7.5%] m-0 truncate text-wrap',
              illustrated ? 'top-[69%] right-[42%] text-[3.3cqw]' : 'top-[60%] right-[7.5%] text-[4cqw]',
            )}
            style={{ color: theme['color.muted'], fontFamily: theme['font.body'], textAlign: cover?.align }}
          >
            {designSystemsText.sampleBody}
          </p>
        </>
      )}
      {props.logoSlots && (
        <LogoSlots
          placement={props.assets?.find(asset => asset.kind === 'logo')?.placement ?? null}
          spaceUnit={theme['space.unit']}
        />
      )}
      {props.assets && props.assets.length > 0 && <SampleLogo assets={props.assets} spaceUnit={theme['space.unit']} />}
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
