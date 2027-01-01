import type { ReactNode } from 'react'
import type { DesignSystemProposal } from '@deckagent/host-contracts'
import { type SampleDesign, SampleSlide, slidePx } from '../../../components/design-sample.tsx'
import { designSystemSetupText as setupText } from '../../../text.ts'

export type PreviewDesign = Pick<DesignSystemProposal, 'theme' | 'brandAssets' | 'frame' | 'profile' | 'review'> & {
  readonly slideLayout?: DesignSystemProposal['slideLayout']
  readonly preview?: DesignSystemProposal['preview']
}

export const SAMPLE_SLIDES = ['cover', 'content', 'cards', 'figures', 'table', 'quote'] as const

export type SampleSlideId = (typeof SAMPLE_SLIDES)[number]

export function sampleSlideLabel(id: SampleSlideId): string {
  switch (id) {
    case 'cover':
      return setupText.coverPreview
    case 'content':
      return setupText.contentPreview
    case 'cards':
      return setupText.cardsPreview
    case 'figures':
      return setupText.figuresPreview
    case 'table':
      return setupText.tablePreview
    case 'quote':
      return setupText.quotePreview
  }
}

/** A line of text of a thumbnail, as a bar. */
function Bar(props: { readonly color: string; readonly className: string }) {
  return <span className={`block rounded-xs ${props.className}`} style={{ backgroundColor: props.color }} />
}

/** The slide as bars and boxes at the places of the real slide, because text is not readable at this size. */
export function ThumbnailSlide({ design, kind }: { readonly design: PreviewDesign; readonly kind: SampleSlideId }) {
  const isCover = kind === 'cover'
  const resolved = design.preview?.[isCover ? 'cover' : 'content'] ?? design
  const { theme, slideLayout } = resolved
  const gradient = isCover ? slideLayout?.cover?.gradient : undefined
  const isCentered = slideLayout?.titleAlign === 'center'
  const surface = {
    backgroundColor: theme['color.surface'],
    borderColor: theme['color.border'],
  }
  const title = <Bar color={theme['color.text']} className="h-1.5 w-1/2" />

  let content: ReactNode
  if (kind === 'cover')
    content = (
      <div className={`grid h-full content-center gap-1.5 ${isCentered ? 'justify-items-center' : ''}`}>
        <Bar color={theme['color.text']} className="h-2 w-3/5" />
        <Bar color={theme['color.text']} className="h-1 w-2/5" />
      </div>
    )
  else if (kind === 'quote')
    content = (
      <div className={`grid h-full content-center gap-1.5 ${isCentered ? 'justify-items-center' : ''}`}>
        {title}
        <div className="grid w-full gap-1 border-l-2 pl-1.5" style={{ borderColor: theme['color.accent'] }}>
          <Bar color={theme['color.text']} className="h-2 w-11/12" />
          <Bar color={theme['color.text']} className="h-2 w-2/3" />
        </div>
        <Bar color={theme['color.muted']} className="h-1 w-1/3" />
      </div>
    )
  else
    content = (
      <div className={`grid h-full grid-rows-[auto_1fr] gap-1 ${isCentered ? 'justify-items-center' : ''}`}>
        {title}
        {kind === 'content' && (
          <div className="grid w-full content-center gap-1.5">
            {['w-3/4', 'w-3/5', 'w-2/3'].map(width => (
              <div key={width} className="flex items-center gap-1">
                <Bar color={theme['color.text']} className="size-1 rounded-full" />
                <Bar color={theme['color.text']} className={`h-1 ${width}`} />
              </div>
            ))}
          </div>
        )}
        {(kind === 'cards' || kind === 'figures') && (
          <div className="grid w-full grid-cols-3 content-center gap-1">
            {[0, 1, 2].map(index => (
              <div
                key={index}
                className={`grid content-center gap-1 rounded-sm border p-1 ${kind === 'figures' ? 'h-8' : 'h-6'}`}
                style={surface}
              >
                <Bar color={theme['color.accent']} className={kind === 'figures' ? 'h-1.5 w-1/2' : 'h-1 w-2/3'} />
                <Bar color={theme['color.text']} className="h-0.5 w-full" />
              </div>
            ))}
          </div>
        )}
        {kind === 'table' && (
          <div className="grid w-full content-center">
            {[0, 1, 2, 3].map(row => (
              <span
                key={row}
                className="block h-2 border-b"
                style={{
                  borderColor: theme['color.border'],
                  backgroundColor: row === 0 ? theme['color.accent'] : undefined,
                }}
              />
            ))}
          </div>
        )}
      </div>
    )

  return (
    <div
      aria-hidden
      className="aspect-video w-full overflow-hidden border border-(--line) p-[5%]"
      style={{
        backgroundColor: theme['color.background'],
        backgroundImage: gradient ? `linear-gradient(135deg, ${theme['color.background']}, ${gradient})` : undefined,
      }}
    >
      {content}
    </div>
  )
}

/** A line of 1 px of the slide that stays visible on a small sample. */
const hairline = (color: string) => `max(1px, ${slidePx(1)}) solid ${color}`

/**
 * A content slide with sample text. The sizes and places are the ones of the HTML template (FR-151), so the sample
 * shows only what a slide of a deck can show.
 */
export function DesignPreview({
  proposal,
  kind = 'content',
}: {
  readonly proposal: SampleDesign
  readonly kind?: Exclude<SampleSlideId, 'cover'>
}) {
  const { theme } = proposal
  const heading = { fontFamily: theme['font.heading'], fontSize: slidePx(theme['type.heading']) }
  const box = {
    padding: slidePx(32),
    backgroundColor: theme['color.surface'],
    border: hairline(theme['color.border']),
    borderRadius: slidePx(16),
  }

  if (kind === 'quote')
    return (
      <SampleSlide design={proposal} part="quote-sample" className="content-center">
        <strong style={heading}>{setupText.sampleQuoteTitle}</strong>
        <div className="grid w-full" style={{ gap: slidePx(24) }}>
          <p
            className="m-0 text-wrap"
            style={{
              paddingLeft: slidePx(32),
              borderLeft: `${slidePx(6)} solid ${theme['color.accent']}`,
              fontFamily: theme['font.heading'],
              fontSize: slidePx(theme['type.display']),
            }}
          >
            {setupText.sampleQuote}
          </p>
          <span style={{ color: theme['color.muted'] }}>{setupText.sampleQuoteBy}</span>
        </div>
      </SampleSlide>
    )

  let title: string
  let body: ReactNode
  if (kind === 'cards') {
    title = setupText.sampleCardsTitle
    body = (
      <div className="grid w-full grid-cols-3 content-center text-left" style={{ gap: slidePx(32) }}>
        {setupText.sampleCards.map(([name, text]) => (
          <div key={name} className="grid content-start" style={{ ...box, gap: slidePx(12) }}>
            <strong style={{ color: theme['color.accent'], fontFamily: theme['font.heading'] }}>{name}</strong>
            <span>{text}</span>
          </div>
        ))}
      </div>
    )
  } else if (kind === 'figures') {
    title = setupText.sampleFiguresTitle
    body = (
      <div className="grid w-full content-center" style={{ gap: slidePx(24) }}>
        <div className="grid grid-cols-3" style={{ gap: slidePx(24) }}>
          {setupText.sampleFigures.map(([value, label]) => (
            <div
              key={label}
              className="grid content-center"
              style={{ ...box, minHeight: slidePx(240), gap: slidePx(20) }}
            >
              <strong style={{ ...heading, fontFamily: 'inherit', color: theme['color.accent'] }}>{value}</strong>
              <span>{label}</span>
            </div>
          ))}
        </div>
        <span style={{ color: theme['color.muted'], fontSize: slidePx(theme['type.caption']) }}>
          {setupText.sampleFiguresNote}
        </span>
      </div>
    )
  } else if (kind === 'table') {
    title = setupText.sampleTableTitle
    body = (
      <div className="grid w-full content-center text-left">
        {setupText.sampleTableRows.map((row, index) => (
          <div
            key={row[0]}
            className="grid grid-cols-3"
            style={
              index === 0
                ? { backgroundColor: theme['color.accent'], color: theme['color.onAccent'], fontWeight: 700 }
                : undefined
            }
          >
            {row.map(cell => (
              <span
                key={cell}
                style={{ padding: `${slidePx(12)} ${slidePx(16)}`, borderBottom: hairline(theme['color.border']) }}
              >
                {cell}
              </span>
            ))}
          </div>
        ))}
      </div>
    )
  } else {
    title = setupText.samplePointsTitle
    body = (
      <ul
        className="m-0 grid list-disc content-center text-left"
        style={{ gap: slidePx(16), paddingLeft: slidePx(28) }}
      >
        {setupText.samplePoints.map(point => (
          <li key={point} style={{ paddingLeft: slidePx(4) }}>
            {point}
          </li>
        ))}
      </ul>
    )
  }
  return (
    <SampleSlide design={proposal} part={`${kind}-sample`} className="grid-rows-[auto_minmax(0,1fr)]">
      <strong style={heading}>{title}</strong>
      {body}
    </SampleSlide>
  )
}
