import type { DesignSystemProposal } from '@deckagent/host-contracts'
import { designReviewText as text, designSystemSetupText as setupText } from '../../../text.ts'
import { relativeLuminance } from './design-colors.ts'

export type PreviewDesign = Pick<DesignSystemProposal, 'theme' | 'brandAssets' | 'frame' | 'profile' | 'review'> & {
  readonly slideLayout?: DesignSystemProposal['slideLayout']
  readonly preview?: DesignSystemProposal['preview']
}

export const SAMPLE_SLIDES = ['cover', 'content', 'cards', 'chart', 'table', 'quote'] as const

export type SampleSlideId = (typeof SAMPLE_SLIDES)[number]

export function sampleSlideLabel(id: SampleSlideId): string {
  switch (id) {
    case 'cover':
      return setupText.coverPreview
    case 'content':
      return setupText.contentPreview
    case 'cards':
      return setupText.cardsPreview
    case 'chart':
      return setupText.chartPreview
    case 'table':
      return setupText.tablePreview
    case 'quote':
      return setupText.quotePreview
  }
}

/** Miniature visual representation for slide strip thumbnails (avoids unreadable 2px text and duplicate text nodes). */
export function ThumbnailSlide({ design, kind }: { readonly design: PreviewDesign; readonly kind: SampleSlideId }) {
  const isCover = kind === 'cover'
  const resolved = design.preview?.[isCover ? 'cover' : 'content'] ?? design
  const { theme } = resolved
  const { profile } = design
  const coverStyle = isCover ? resolved.slideLayout?.cover : undefined
  const accents = [theme['color.accent'], theme['color.accent2'], theme['color.accent3']]
  const radius = Math.min(6, Math.round((profile?.tokens.radius ?? 8) / 3))

  return (
    <div
      aria-hidden
      className="relative aspect-video w-full overflow-hidden border border-(--line)"
      style={{
        backgroundColor: theme['color.background'],
        backgroundImage: coverStyle?.gradient
          ? `linear-gradient(135deg, ${theme['color.background']}, ${coverStyle.gradient})`
          : undefined,
      }}
    >
      {kind === 'cover' && (
        <svg className="absolute inset-0 size-full" viewBox="0 0 160 90">
          <path fill={theme['color.accent']} d="M97 79V43a26 26 0 0 1 51 0v36Z" />
          <path fill={theme['color.accent2']} d="M97 79V51a28 28 0 0 1 28 28Z" />
          <circle fill={theme['color.accent3']} cx="135" cy="31" r="8.5" />
          <rect x="12" y="16" width="12" height="2.5" rx="1" fill={theme['color.accent']} />
          <rect x="12" y="34" width="54" height="7" rx="2" fill={theme['color.text']} />
          <rect x="12" y="45" width="40" height="7" rx="2" fill={theme['color.text']} />
          <rect x="12" y="61" width="38" height="3.5" rx="1.5" fill={theme['color.muted']} />
        </svg>
      )}
      {kind === 'content' && (
        <div className="absolute inset-[13%] grid grid-rows-[auto_1fr] gap-1.5">
          <span className="block h-1.5 w-2/3 rounded-xs" style={{ backgroundColor: theme['color.text'] }} />
          <div className="grid gap-1">
            {[72, 48, 61].map((pct, index) => (
              <div
                key={pct}
                className="flex items-center gap-1 rounded-xs px-1"
                style={{ backgroundColor: index % 2 === 0 ? theme['color.surface'] : undefined }}
              >
                <span className="h-1 w-1/4 rounded-xs" style={{ backgroundColor: theme['color.muted'] }} />
                <span
                  className="block h-1.5 flex-1 overflow-hidden rounded-xs"
                  style={{ backgroundColor: theme['color.border'] }}
                >
                  <span className="block h-full" style={{ width: `${pct}%`, backgroundColor: accents[index] }} />
                </span>
              </div>
            ))}
          </div>
        </div>
      )}
      {kind === 'cards' && (
        <div className="absolute inset-[13%] grid grid-rows-[auto_1fr] gap-1.5">
          <span className="block h-1.5 w-1/2 rounded-xs" style={{ backgroundColor: theme['color.text'] }} />
          <div className="grid grid-cols-3 gap-1">
            {accents.map((accent, index) => (
              <div
                key={index}
                className="grid content-start gap-1 border p-1"
                style={{
                  backgroundColor: theme['color.surface'],
                  borderColor: theme['color.border'],
                  borderRadius: radius,
                }}
              >
                <span className="block size-2 rounded-full" style={{ backgroundColor: accent }} />
                <span className="block h-1 w-3/4 rounded-xs" style={{ backgroundColor: theme['color.text'] }} />
                <span className="block h-0.5 w-full rounded-xs" style={{ backgroundColor: theme['color.muted'] }} />
              </div>
            ))}
          </div>
        </div>
      )}
      {kind === 'chart' && (
        <div className="absolute inset-[13%] grid grid-rows-[auto_1fr] gap-1.5">
          <span className="block h-1.5 w-1/2 rounded-xs" style={{ backgroundColor: theme['color.text'] }} />
          <div className="grid content-center gap-1.5">
            {[72, 48, 61].map((pct, index) => (
              <div key={pct} className="flex items-center gap-1">
                <span className="h-1 w-1/5 rounded-xs" style={{ backgroundColor: theme['color.muted'] }} />
                <span
                  className="block h-1.5 flex-1 overflow-hidden rounded-full"
                  style={{ backgroundColor: theme['color.surface'] }}
                >
                  <span
                    className="block h-full rounded-full"
                    style={{ width: `${pct}%`, backgroundColor: accents[index] }}
                  />
                </span>
              </div>
            ))}
          </div>
        </div>
      )}
      {kind === 'table' && (
        <div className="absolute inset-[13%] grid grid-rows-[auto_1fr] gap-1.5">
          <span className="block h-1.5 w-1/2 rounded-xs" style={{ backgroundColor: theme['color.text'] }} />
          <div
            className="grid grid-rows-4 overflow-hidden border"
            style={{ borderColor: theme['color.border'], borderRadius: radius }}
          >
            <span className="block" style={{ backgroundColor: theme['color.accent'] }} />
            <span className="block" style={{ backgroundColor: theme['color.background'] }} />
            <span className="block" style={{ backgroundColor: theme['color.surface'] }} />
            <span className="block" style={{ backgroundColor: theme['color.background'] }} />
          </div>
        </div>
      )}
      {kind === 'quote' && (
        <div className="absolute inset-[15%] flex flex-col justify-center gap-1.5">
          <span className="block h-0.5 w-4" style={{ backgroundColor: theme['color.accent'] }} />
          <span className="block h-1.5 w-11/12 rounded-xs" style={{ backgroundColor: theme['color.text'] }} />
          <span className="block h-1.5 w-3/4 rounded-xs" style={{ backgroundColor: theme['color.text'] }} />
          <span className="block h-1 w-1/3 rounded-xs" style={{ backgroundColor: theme['color.muted'] }} />
        </div>
      )}
    </div>
  )
}

/** Sample data uses the same 16:9 frame and logo as the cover. */
export function DesignPreview({
  proposal,
  kind = 'content',
}: {
  readonly proposal: PreviewDesign
  readonly kind?: Exclude<SampleSlideId, 'cover'>
}) {
  const { theme, profile, review } = proposal
  const layout = profile?.layouts.find(row => row.id === 'table')
  const table = { ...profile?.tokens, ...profile?.components?.table, ...layout }
  const card = { ...profile?.tokens, ...profile?.components?.card }
  const chart = { ...profile?.tokens, ...profile?.components?.chart }
  const showTable = !review?.excludedLayouts?.includes('table')
  const accents = [theme['color.accent'], theme['color.accent2'], theme['color.accent3']]
  const heading = { fontFamily: theme['font.heading'], fontSize: Math.min(theme['type.heading'] / 8, 5.4) + 'cqw' }
  const gap = Math.min(3, (table.gap ?? theme['space.unit']) / 12) + 'cqw'
  const marginPct = Math.max(5.5, Math.min(10, (proposal.slideLayout?.margin ?? theme['space.unit'] * 7) / 10))
  const frameStyle = {
    insetInline: `${marginPct}%`,
    insetBlock: `${Math.max(10, marginPct * 1.4)}%`,
    color: theme['color.text'],
    fontFamily: theme['font.body'],
    fontSize: Math.min(theme['type.body'] / 7.5, 3.2) + 'cqw',
  }

  if (kind === 'cards') {
    const radius = ((card.radius ?? 10) / 12.8).toFixed(2) + 'cqw'
    const borderWidth = Math.max(0.12, (card.border ?? 1) * 0.14) + 'cqw'
    return (
      <div
        data-part="cards-sample"
        className="absolute grid grid-rows-[auto_1fr] gap-[3.5cqw] leading-tight"
        style={frameStyle}
      >
        <strong className="truncate" style={{ ...heading, textAlign: proposal.slideLayout?.titleAlign ?? 'left' }}>
          {setupText.sampleCardsTitle}
        </strong>
        <div className="grid min-h-0 grid-cols-3 gap-[2.4cqw]">
          {setupText.sampleCards.map(([title, body], index) => {
            const fill = accents[index] ?? theme['color.accent']
            const onFill = relativeLuminance(fill) > 0.35 ? theme['color.text'] : theme['color.onAccent']
            return (
              <div
                key={title}
                className="grid content-start gap-[1.8cqw] p-[2.4cqw]"
                style={{
                  backgroundColor: theme['color.surface'],
                  borderColor: theme['color.border'],
                  borderWidth,
                  borderStyle: 'solid',
                  borderRadius: radius,
                }}
              >
                <span
                  className="grid size-[4cqw] place-items-center rounded-full font-semibold"
                  style={{ backgroundColor: fill, color: onFill, fontSize: '2.2cqw' }}
                >
                  {index + 1}
                </span>
                <strong className="truncate" style={{ fontFamily: theme['font.heading'], fontSize: '3cqw' }}>
                  {title}
                </strong>
                <span className="leading-snug" style={{ color: theme['color.muted'], fontSize: '2.1cqw' }}>
                  {body}
                </span>
              </div>
            )
          })}
        </div>
      </div>
    )
  }

  if (kind === 'chart') {
    const barRadius = ((chart.radius ?? 8) / 12.8).toFixed(2) + 'cqw'
    return (
      <div
        data-part="chart-sample"
        className="absolute grid grid-rows-[auto_1fr] gap-[4cqw] leading-tight"
        style={frameStyle}
      >
        <strong className="truncate" style={{ ...heading, textAlign: proposal.slideLayout?.titleAlign ?? 'left' }}>
          {setupText.sampleChartTitle}
        </strong>
        <div className="grid content-center gap-[3.2cqw]">
          {setupText.sampleChartRows.map(([label, value], index) => (
            <div key={label} className="grid grid-cols-[24%_1fr_12%] items-center gap-[2.4cqw]">
              <span className="truncate">{label}</span>
              <div
                className="h-[2.6cqw] overflow-hidden"
                style={{ backgroundColor: theme['color.surface'], borderRadius: barRadius }}
              >
                <div
                  className="h-full"
                  style={{
                    width: `${value}%`,
                    backgroundColor: accents[index] ?? theme['color.accent'],
                    borderRadius: barRadius,
                  }}
                />
              </div>
              <strong className="text-right tabular-nums">{value}%</strong>
            </div>
          ))}
        </div>
      </div>
    )
  }

  if (kind === 'table') {
    const radius = ((table.radius ?? 8) / 12.8).toFixed(2) + 'cqw'
    return (
      <div
        data-part="table-sample"
        className="absolute grid grid-rows-[auto_1fr] gap-[3.2cqw] leading-tight"
        style={frameStyle}
      >
        <strong className="truncate" style={{ ...heading, textAlign: proposal.slideLayout?.titleAlign ?? 'left' }}>
          {setupText.sampleTableTitle}
        </strong>
        <div
          className="grid min-h-0 grid-rows-4 overflow-hidden"
          style={{
            borderColor: theme['color.border'],
            borderWidth: Math.max(0.12, (table.border ?? 1) * 0.14) + 'cqw',
            borderStyle: 'solid',
            borderRadius: radius,
          }}
        >
          {setupText.sampleTableRows.map((row, rowIndex) => (
            <div
              key={row[0]}
              className="grid grid-cols-[1.5fr_1fr_1fr] items-center px-[2.4cqw]"
              style={
                rowIndex === 0
                  ? {
                      backgroundColor: theme['color.accent'],
                      color: theme['color.onAccent'],
                      fontWeight: 600,
                    }
                  : {
                      backgroundColor: rowIndex % 2 === 0 ? theme['color.surface'] : undefined,
                      borderTopColor: theme['color.border'],
                      borderTopWidth: '0.12cqw',
                      borderTopStyle: 'solid',
                    }
              }
            >
              {row.map(cell => (
                <span key={cell} className="truncate">
                  {cell}
                </span>
              ))}
            </div>
          ))}
        </div>
      </div>
    )
  }

  if (kind === 'quote') {
    return (
      <div
        data-part="quote-sample"
        className="absolute flex flex-col justify-center gap-[3.2cqw] leading-tight"
        style={frameStyle}
      >
        <span className="block h-[0.7cqw] w-[6.5cqw]" style={{ backgroundColor: theme['color.accent'] }} />
        <p
          className="m-0 max-w-[92%] font-medium text-wrap"
          style={{ fontFamily: theme['font.heading'], fontSize: '4.8cqw', lineHeight: 1.18 }}
        >
          {setupText.sampleQuote}
        </p>
        <span style={{ color: theme['color.muted'], fontSize: '2.2cqw' }}>{setupText.sampleQuoteBy}</span>
      </div>
    )
  }

  return (
    <div
      data-part="content-sample"
      className="absolute inset-x-[7.5%] inset-y-[14%] grid grid-rows-[auto_1fr] gap-[3cqw] leading-tight"
      style={{
        color: theme['color.text'],
        fontFamily: theme['font.body'],
        fontSize: Math.min(theme['type.body'] / 7.5, 3.5) + 'cqw',
      }}
    >
      <strong className="truncate" style={{ ...heading, textAlign: proposal.slideLayout?.titleAlign ?? 'left' }}>
        {text.cover}
      </strong>
      <div
        className="grid min-h-0 grid-rows-3 overflow-hidden"
        style={{
          borderColor: theme['color.border'],
          borderWidth: showTable ? (table.border ?? 1) / 2 : 0,
          borderRadius: showTable ? (table.radius ?? 0) / 12.8 + 'cqw' : 0,
        }}
      >
        {[text.sampleA, text.sampleB, text.sampleC].map((label, index) => (
          <div
            key={label}
            className="grid grid-cols-[32%_1fr_14%] items-center px-[3cqw]"
            style={{
              gap,
              backgroundColor: showTable && index % 2 === 0 ? theme['color.surface'] : undefined,
            }}
          >
            <span className="truncate">{label}</span>
            <div
              className="h-[2.4cqw] overflow-hidden"
              style={{
                backgroundColor: theme['color.border'],
                borderRadius: (profile?.components?.chart?.radius ?? 0) / 12.8 + 'cqw',
              }}
            >
              <div className="h-full" style={{ width: text.progress[index], backgroundColor: accents[index] }} />
            </div>
            <strong className="text-right tabular-nums">{text.progress[index]}</strong>
          </div>
        ))}
      </div>
    </div>
  )
}
