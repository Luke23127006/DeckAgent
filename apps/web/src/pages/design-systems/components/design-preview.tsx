import type { DesignSystemProposal } from '@deckagent/host-contracts'
import { designReviewText as text } from '../../../text.ts'

export type PreviewDesign = Pick<DesignSystemProposal, 'theme' | 'brandAssets' | 'frame' | 'profile' | 'review'> & {
  readonly slideLayout?: DesignSystemProposal['slideLayout']
}

/** Sample data uses the same 16:9 frame and logo as the cover. */
export function DesignPreview({ proposal }: { readonly proposal: PreviewDesign }) {
  const { theme, profile, review } = proposal
  const layout = profile?.layouts.find(row => row.id === 'table')
  const table = { ...profile?.tokens, ...profile?.components?.table, ...layout }
  const showTable = !review?.excludedLayouts?.includes('table')
  const accents = [theme['color.accent'], theme['color.accent2'], theme['color.accent3']]
  const heading = { fontFamily: theme['font.heading'], fontSize: Math.min(theme['type.heading'] / 8, 5.4) + 'cqw' }
  const gap = Math.min(3, (table.gap ?? theme['space.unit']) / 12) + 'cqw'
  return (
    <div
      data-part="content-sample"
      className="absolute inset-x-[7.5%] inset-y-[14%] grid grid-rows-[auto_1fr] gap-[3cqw] leading-tight"
      style={{
        color: theme['color.text'],
        fontFamily: theme['font.body'],
        fontSize: Math.min(theme['type.body'] / 9, 3) + 'cqw',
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
            className="grid grid-cols-[26%_1fr_15%] items-center px-[3cqw]"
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
