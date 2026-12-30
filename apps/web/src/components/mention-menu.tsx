import type { ContextRef } from '@deckagent/host-contracts'
import { FileText, Folder, Paperclip, Presentation } from 'lucide-react'
import { useEffect, useMemo, useState } from 'react'
import { mentionText } from '../text.ts'
import { Button } from './ui/button.tsx'
import { cn } from './ui/cn.ts'

export type MentionKind = 'workspace-file' | 'workspace-folder' | 'attachment' | 'slide'

export interface MentionOption {
  readonly id: string
  readonly kind: MentionKind
  readonly label: string
  readonly detail?: string
  readonly ref: ContextRef
}

export interface MentionGroup {
  readonly id: string
  readonly label: string
  readonly options: readonly MentionOption[]
}

const optionId = (index: number) => `composer-mention-option-${index}`

function kindIcon(kind: MentionKind) {
  if (kind === 'workspace-folder') return Folder
  if (kind === 'attachment') return Paperclip
  if (kind === 'slide') return Presentation
  return FileText
}

/**
 * The @mention popover above the composer. It stays floating while the textarea keeps focus and handles arrow,
 * Enter, Tab and Escape keys from anywhere on the page while it is open. IME composition keys are never handled.
 */
export function MentionMenu(props: {
  readonly open: boolean
  readonly groups: readonly MentionGroup[]
  readonly searching?: boolean
  readonly onSelect: (option: MentionOption) => void
  readonly onDismiss: () => void
}) {
  const { open, groups, searching, onSelect, onDismiss } = props
  const options = useMemo(() => groups.flatMap(group => group.options), [groups])
  const [active, setActive] = useState(0)
  const activeIndex = options.length === 0 ? -1 : Math.min(active, options.length - 1)

  useEffect(() => {
    if (!open) return
    const current = options[activeIndex]
    if (!current) return
    if (document.activeElement instanceof HTMLElement)
      document.activeElement.setAttribute('aria-activedescendant', optionId(activeIndex))
  }, [activeIndex, options, open])

  useEffect(() => {
    if (!open) return
    const onKey = (event: KeyboardEvent) => {
      if (event.isComposing || event.keyCode === 229) return
      if (event.key === 'Escape') {
        event.preventDefault()
        event.stopPropagation()
        onDismiss()
        return
      }
      if (options.length === 0) return
      if (event.key === 'ArrowDown' || event.key === 'ArrowUp') {
        event.preventDefault()
        event.stopPropagation()
        const offset = event.key === 'ArrowDown' ? 1 : -1
        setActive(index => (Math.min(index, options.length - 1) + offset + options.length) % options.length)
        return
      }
      if (event.key === 'Enter' || event.key === 'Tab') {
        event.preventDefault()
        event.stopPropagation()
        const selected = options[activeIndex]
        if (selected) onSelect(selected)
      }
    }
    document.addEventListener('keydown', onKey, true)
    return () => document.removeEventListener('keydown', onKey, true)
  }, [open, options, activeIndex, onSelect, onDismiss])

  if (!open) return null

  return (
    <div
      data-slot="mention-menu"
      className="absolute bottom-full left-0 z-30 mb-2 w-full overflow-hidden rounded-lg border border-edge bg-card text-sm shadow-pop"
    >
      <div
        id="composer-mention-menu"
        role="listbox"
        aria-label={mentionText.label}
        className="m-0 grid max-h-64 gap-1 overflow-auto p-1"
      >
        {groups.map(group => (
          <div key={group.id} role="group" aria-label={group.label} className="grid gap-0.5">
            <p className="m-0 px-2 py-1 text-xs font-medium text-muted-foreground">{group.label}</p>
            {group.options.map(option => {
              const itemIndex = options.indexOf(option)
              const Icon = kindIcon(option.kind)
              return (
                <Button
                  key={option.id}
                  id={optionId(itemIndex)}
                  type="button"
                  variant="ghost"
                  size="compact"
                  role="option"
                  aria-label={option.label}
                  aria-selected={itemIndex === activeIndex}
                  data-kind={option.kind}
                  className={cn(
                    'min-h-8 w-full justify-start gap-2 px-2 py-1 font-normal',
                    itemIndex === activeIndex && 'bg-accent text-accent-foreground',
                  )}
                  onMouseDown={event => event.preventDefault()}
                  onMouseEnter={() => setActive(itemIndex)}
                  onClick={() => onSelect(option)}
                >
                  <Icon size={14} strokeWidth={1.75} aria-hidden className="shrink-0 text-muted-foreground" />
                  <span className="min-w-0 flex-1 truncate">{option.label}</span>
                  {option.detail && (
                    <span className="max-w-40 shrink-0 truncate text-xs text-muted-foreground" aria-hidden>
                      {option.detail}
                    </span>
                  )}
                </Button>
              )
            })}
          </div>
        ))}
        {searching && options.length === 0 && (
          <p role="status" className="m-0 px-2 py-2 text-xs text-muted-foreground">
            {mentionText.searching}
          </p>
        )}
        {!searching && options.length === 0 && (
          <p className="m-0 px-2 py-2 text-xs text-muted-foreground">{mentionText.empty}</p>
        )}
      </div>
    </div>
  )
}
