import type { BrandSource, DesignReviewPatch } from '@deckagent/host-contracts'
import { X } from 'lucide-react'
import { Button } from '../../../components/ui/button.tsx'
import { designReviewText, designSystemSetupText as text, designSystemsText } from '../../../text.ts'

export type RuleChange = NonNullable<DesignReviewPatch['changeRule']>
type RuleKind = Exclude<RuleChange['kind'], 'removed'>

const ruleKinds = ['required', 'preferred', 'forbidden'] as const

/** One rule of a design with its kind and its source. In the review, the user changes the kind or removes the rule. */
export function RuleRow(props: {
  readonly rule: string
  readonly kind: RuleKind | undefined
  readonly from: BrandSource | null
  readonly above: string | null
  readonly isInherited: boolean
  readonly onChange: ((change: RuleChange) => void) | undefined
  readonly busy: boolean
}) {
  const { rule, kind, from, above, onChange } = props
  return (
    <li className="grid gap-0.5">
      {above && <span className="text-xs wrap-anywhere text-(--mut)">{text.ruleBelow(above)}</span>}
      <div className="flex min-w-0 items-start gap-2">
        {onChange ? (
          <select
            className="shrink-0 rounded-md border border-(--line) bg-(--card) px-1 py-0.5 font-medium text-(--ink) focus-visible:outline-2 focus-visible:outline-(--ring)"
            aria-label={text.ruleKind(rule)}
            value={kind ?? 'preferred'}
            disabled={props.busy}
            onChange={event => {
              const next = ruleKinds.find(item => item === event.target.value)
              if (next) onChange({ text: rule, kind: next })
            }}
          >
            {ruleKinds.map(item => (
              <option key={item} value={item}>
                {designSystemsText.roles[item]}
              </option>
            ))}
          </select>
        ) : (
          kind && <span className="shrink-0 font-medium">{designSystemsText.roles[kind]}</span>
        )}
        <span className="min-w-0 flex-1 wrap-anywhere">
          <span>{rule}</span>
          {props.isInherited && <span className="ml-1 text-xs text-(--mut)">{designReviewText.inherited}</span>}
          {from && <span className="ml-1.5 text-xs text-(--mut)">{text.fromFile(from.file, from.location)}</span>}
        </span>
        {onChange && (
          <Button
            type="button"
            variant="ghost"
            size="compact"
            aria-label={text.removeRule(rule)}
            title={text.removeRule(rule)}
            disabled={props.busy}
            onClick={() => onChange({ text: rule, kind: 'removed' })}
          >
            <X size={14} strokeWidth={1.75} aria-hidden />
          </Button>
        )}
      </div>
    </li>
  )
}
