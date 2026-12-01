import { Check, ChevronDown, ChevronUp } from 'lucide-react'
import type { LucideIcon } from 'lucide-react'
import { useMenu } from '../hooks/use-menu.ts'
import { cn } from './ui/cn.ts'

/** The look of every chip of the composer: one height, one radius, one hairline. */
export const chipClass =
  'inline-flex! min-h-[32px]! shrink-0 flex-row! items-center gap-1.5! rounded-[10px]! border! border-(--line)! bg-(--card)! px-2.5! py-0! text-[13px]/4 font-normal! whitespace-nowrap text-(--ink)! shadow-none! narrow:min-h-[44px]!'

/** A quiet text button next to the chips: no border and no fill until the pointer is over it. */
export const ghostClass =
  'inline-flex min-h-[32px]! items-center gap-1.5 rounded-[10px]! border-transparent! bg-transparent! px-2! py-0! text-[13px]/4 font-normal! whitespace-nowrap text-(--mut)! shadow-none! hover:bg-(--hover)! hover:text-(--ink)! disabled:cursor-not-allowed narrow:min-h-[44px]!'

const focusClass = 'outline-offset-2 focus-visible:outline-2 focus-visible:outline-(--legacy-accent)'

export interface ChipOption {
  readonly value: string
  readonly label: string
  /** The text on the chip itself, when the label is too long for it. */
  readonly short?: string
  readonly description?: string
  readonly icon?: LucideIcon
}

/**
 * A chip that opens a menu of radio choices. The menu is a `menu` of `menuitemradio` items; Escape closes it and
 * returns the focus to the chip. `tinted` marks a choice that is not the default one.
 */
export function ChipMenu(props: {
  readonly name: string
  readonly label: string
  readonly title?: string | undefined
  readonly value: string
  readonly options: readonly ChipOption[]
  readonly onChoose: (value: string) => void
  readonly icon?: LucideIcon | undefined
  readonly disabled?: boolean
  readonly tinted?: boolean
  readonly width?: number
  readonly className?: string | undefined
}) {
  const menu = useMenu({ width: props.width ?? 300, align: 'start' })
  const selected = props.options.find(option => option.value === props.value) ?? props.options[0]
  const Icon = props.icon ?? selected?.icon
  const Chevron = menu.menuProps['data-side'] === 'above' ? ChevronUp : ChevronDown
  const shown = selected?.short ?? selected?.label ?? ''
  return (
    <>
      <button
        type="button"
        data-choice={props.name}
        data-tinted={props.tinted ? 'true' : undefined}
        aria-haspopup="menu"
        aria-label={`${props.label}: ${shown}`}
        title={props.title}
        disabled={props.disabled}
        {...menu.triggerProps}
        className={cn(
          chipClass,
          focusClass,
          'hover:bg-(--hover)! disabled:cursor-not-allowed disabled:bg-transparent! disabled:text-(--mut)!',
          props.tinted && 'border-transparent! bg-(--accent-soft)! text-(--accent-text)!',
          props.className,
        )}
      >
        {Icon && (
          <Icon
            size={16}
            strokeWidth={1.5}
            aria-hidden
            className={cn('shrink-0', props.tinted ? 'text-current' : 'text-(--mut)')}
          />
        )}
        <span>{shown}</span>
        <Chevron size={16} strokeWidth={1.5} aria-hidden className="shrink-0 text-(--mut)" />
      </button>
      <div
        {...menu.menuProps}
        role="menu"
        aria-label={props.label}
        className="fixed z-50 grid gap-0.5 overflow-x-hidden overflow-y-auto rounded-[14px] border border-(--edge) bg-[rgba(255,255,255,0.96)] dark:bg-[rgba(38,38,44,0.96)] p-1.5 text-(length:--t-sm) text-(--ink) shadow-(--pop) transition-[opacity,transform] duration-150 ease-(--ease-out) [-webkit-backdrop-filter:var(--blur)] [backdrop-filter:var(--blur)] data-[side=above]:origin-bottom-left data-[side=below]:origin-top-left starting:scale-95 starting:opacity-0 motion-reduce:transition-none"
      >
        {props.options.map(option => {
          const OptionIcon = option.icon
          const checked = option === selected
          return (
            <button
              key={option.value}
              type="button"
              role="menuitemradio"
              aria-checked={checked}
              data-value={option.value}
              className={cn(
                'box-border flex min-h-[44px]! w-full items-center gap-3 rounded-lg! border-transparent! bg-transparent! px-2.5! py-1.5! text-left font-normal! shadow-none! hover:bg-(--hover)! focus-visible:bg-(--selected)! focus-visible:outline-none!',
                checked && 'bg-(--selected)!',
              )}
              onClick={() => {
                menu.close(true)
                props.onChoose(option.value)
              }}
            >
              {OptionIcon && (
                <span className="grid size-8 shrink-0 place-items-center rounded-lg bg-(--fill) text-(--ink)">
                  <OptionIcon size={16} strokeWidth={1.5} aria-hidden />
                </span>
              )}
              <span className="min-w-0 flex-1">
                <span className="block text-sm/5 font-medium text-(--ink)">{option.label}</span>
                {option.description && <span className="block text-xs/4 text-(--mut)">{option.description}</span>}
              </span>
              {checked && <Check size={16} strokeWidth={1.5} aria-hidden className="shrink-0" />}
            </button>
          )
        })}
      </div>
    </>
  )
}
