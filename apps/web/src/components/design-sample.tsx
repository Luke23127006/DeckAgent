import type { BrandAssetView, DesignSystemView } from '@deckagent/host-contracts'
import { useBrandAssets } from '../hooks/use-brand-assets.ts'
import { designSystemsText } from '../text.ts'
import { cn } from './ui/cn.ts'

type ThemeValues = DesignSystemView['theme']

const swatchRoles = ['color.accent', 'color.text', 'color.muted', 'color.surface', 'color.border'] as const

/** The logo of a design system on its sample slide. It also loads the fonts of the design system into the page. */
function SampleLogo(props: { readonly assets: readonly BrandAssetView[] }) {
  const { logoUrl } = useBrandAssets(props.assets)
  if (!logoUrl) return null
  return (
    <img
      data-part="sample-logo"
      alt=""
      src={logoUrl}
      className="absolute top-[8%] right-[6%] h-[14%] w-auto object-contain"
    />
  )
}

/** A small slide drawn from the theme values of a design system, with its logo and fonts (FR-099.f). */
export function DesignSample(props: {
  readonly theme: ThemeValues
  readonly size: 'card' | 'row'
  readonly assets?: readonly BrandAssetView[]
}) {
  const { theme } = props
  return (
    <div
      data-part="design-sample"
      aria-hidden
      className={cn(
        '@container relative aspect-video shrink-0 overflow-hidden rounded-md border border-(--line)',
        props.size === 'row' ? 'w-16' : 'w-full',
      )}
      style={{ backgroundColor: theme['color.background'] }}
    >
      <span
        data-part="sample-accent"
        className="absolute top-0 left-[7.5%] h-[42%] w-[1%]"
        style={{ backgroundColor: theme['color.accent'] }}
      />
      <p
        data-part="sample-title"
        className="absolute top-[46%] right-[9%] left-[7.5%] m-0 truncate text-[9cqw]/[1.1] font-semibold"
        style={{ color: theme['color.text'], fontFamily: theme['font.heading'] }}
      >
        {designSystemsText.sampleTitle}
      </p>
      <p
        className="absolute top-[64%] right-[9%] left-[7.5%] m-0 truncate text-[4.5cqw]"
        style={{ color: theme['color.muted'], fontFamily: theme['font.body'] }}
      >
        {designSystemsText.sampleBody}
      </p>
      {props.assets && props.assets.length > 0 && <SampleLogo assets={props.assets} />}
    </div>
  )
}

/** The main colors of a design system, as small circles. */
export function Swatches(props: { readonly theme: ThemeValues }) {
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
}
