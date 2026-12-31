import type { McpServerView, OutlineProposal } from '@deckagent/host-contracts'
import {
  BookOpen,
  Check,
  ChevronLeft,
  ChevronRight,
  FileText,
  Globe,
  Image,
  LayoutTemplate,
  Lightbulb,
  Link2,
  Paperclip,
  Pencil,
  Plug,
  Plus,
} from 'lucide-react'
import type { LucideIcon } from 'lucide-react'
import { useCallback, useEffect, useId, useState } from 'react'
import type { ReactNode } from 'react'
import type { DeckScreens, WorkflowChoices } from '../hooks/use-deck-screens.ts'
import { focusMenuItem, useMenu } from '../hooks/use-menu.ts'
import { useMcpServers } from '../hooks/use-mcp.ts'
import { composerMenuText, deckText, mcpSettingsText, researchText } from '../text.ts'
import { Button } from './ui/button.tsx'
import { cn } from './ui/cn.ts'
import { UrlRefDialog } from './url-ref-dialog.tsx'

const text = deckText.workflow

type ListName = keyof WorkflowChoices
type View = 'main' | ListName

interface List {
  readonly name: string
  readonly icon: LucideIcon
  readonly options: readonly (readonly [string, string])[]
  readonly short: Readonly<Record<string, string>>
  /** The value that keeps the current request of the chat. A pill shows only for another value. */
  readonly initial: string
}

const lists: Readonly<Record<ListName, List>> = {
  format: {
    name: text.format,
    icon: LayoutTemplate,
    options: text.formatOptions,
    short: text.formatShort,
    initial: '',
  },
  images: { name: text.images, icon: Image, options: text.imageOptions, short: text.imageShort, initial: '' },
  action: {
    name: text.action,
    icon: Pencil,
    options: text.actionOptions,
    short: text.actionShort,
    initial: 'revise',
  },
}

const listNames = ['format', 'images', 'action'] as const satisfies readonly ListName[]

function isListName(name: string): name is ListName {
  return (listNames as readonly string[]).includes(name)
}

/** The width of a list beside the menu, its gap to the menu, and the space that it keeps from the window edge. */
const listWidth = 300
const listGap = 6
const edgeGap = 8

function shortOf(list: List, value: string): string {
  return list.short[value] ?? list.options.find(([option]) => option === value)?.[1] ?? value
}

const row =
  'box-border flex! w-full flex-row! items-center gap-3! min-h-[40px]! rounded-lg! border-transparent! bg-transparent! px-2.5! py-1.5! text-left text-sm/5 font-normal! text-(--ink)! shadow-none! hover:bg-(--hover)! focus-visible:bg-(--selected)! focus-visible:outline-none! narrow:min-h-[44px]!'

function Separator() {
  return <div role="separator" className="mx-1.5 my-1 h-px bg-(--line)" />
}

/** One command of the menu. A disabled command stays in the menu, so the user sees that it exists. */
function Item(props: {
  readonly name: string
  readonly icon: LucideIcon
  readonly label: string
  readonly value?: string
  readonly ariaLabel?: string
  readonly className?: string
  readonly disabled?: boolean
  /** The row opens a list beside the menu: `true` while that list shows. */
  readonly expanded?: boolean
  readonly onSelect: (row: HTMLElement) => void
}) {
  const Icon = props.icon
  const opens = props.expanded !== undefined
  return (
    <button
      type="button"
      role="menuitem"
      data-menu-item={props.name}
      aria-label={props.ariaLabel}
      aria-disabled={props.disabled ? 'true' : undefined}
      aria-haspopup={opens ? 'menu' : undefined}
      aria-expanded={opens ? props.expanded : undefined}
      className={cn(
        row,
        props.expanded && 'bg-(--hover)!',
        props.disabled && 'cursor-not-allowed! text-(--mut)! hover:bg-transparent!',
        props.className,
      )}
      onClick={event => {
        if (!props.disabled) props.onSelect(event.currentTarget)
      }}
      onKeyDown={event => {
        // The arrow toward a list opens it, as in a menu with submenus.
        if (!opens || props.disabled || event.key !== 'ArrowRight') return
        event.preventDefault()
        props.onSelect(event.currentTarget)
      }}
    >
      <Icon size={16} strokeWidth={1.75} aria-hidden className="shrink-0 text-(--mut)" />
      <span className="min-w-0 flex-1 truncate">{props.label}</span>
      {props.value !== undefined && <span className="shrink-0 truncate text-xs/4 text-(--mut)">{props.value}</span>}
      {opens && <ChevronRight size={16} strokeWidth={1.75} aria-hidden className="shrink-0 text-(--mut)" />}
    </button>
  )
}

/**
 * A choice that is on or off, with a switch. The native checkbox stays in the page, so a form that reads it keeps its
 * value while the menu is closed. Space and Enter turn it on or off, as in a menu.
 */
function ToggleRow(props: {
  readonly name: string
  readonly icon: LucideIcon
  readonly label: string
  readonly description?: string | undefined
  readonly disabled: boolean
  readonly attach?: (node: HTMLInputElement | null) => void
  readonly inputClassName?: string
  readonly checked?: boolean
  readonly onChange: (checked: boolean) => void
  /** A command in the place of the switch, while the choice cannot be on, such as setting up public sources. */
  readonly action?:
    | {
        readonly name: string
        readonly label: string
        readonly short: string
        readonly onPress: () => void
      }
    | undefined
}) {
  const Icon = props.icon
  const nameId = useId()
  const noteId = useId()
  const { attach, checked, onChange, action } = props
  const choice = (
    <label
      data-menu-item={props.name}
      className={cn(
        row,
        'cursor-pointer has-focus-visible:bg-(--selected)! has-disabled:cursor-not-allowed has-disabled:text-(--mut)! has-disabled:hover:bg-transparent!',
        action && 'min-w-0 flex-1',
      )}
    >
      <input
        ref={attach}
        type="checkbox"
        role="menuitemcheckbox"
        aria-labelledby={nameId}
        aria-describedby={props.description ? noteId : undefined}
        className={cn('peer absolute! m-0! size-px! overflow-hidden! border-0! p-0! opacity-0!', props.inputClassName)}
        disabled={props.disabled}
        {...(checked === undefined ? {} : { checked })}
        onChange={event => onChange(event.target.checked)}
        onKeyDown={event => {
          if (event.key !== 'Enter') return
          event.preventDefault()
          event.currentTarget.click()
        }}
      />
      <Icon size={16} strokeWidth={1.75} aria-hidden className="shrink-0 text-(--mut)" />
      <span className="min-w-0 flex-1 text-sm/5! font-normal!">
        <span id={nameId} className="block">
          {props.label}
        </span>
        {props.description && (
          <span id={noteId} className="block text-xs/4 text-(--mut)">
            {props.description}
          </span>
        )}
      </span>
      {!action && (
        <span
          aria-hidden
          className="relative h-[18px] w-8 shrink-0 rounded-full bg-(--line-strong) transition-colors duration-150 peer-checked:bg-(--legacy-accent) peer-disabled:opacity-50 after:absolute after:top-0.5 after:left-0.5 after:size-[14px] after:rounded-full after:bg-white after:shadow-sm after:transition-transform after:duration-150 peer-checked:after:translate-x-[14px] motion-reduce:transition-none motion-reduce:after:transition-none"
        />
      )}
    </label>
  )
  if (!action) return choice
  return (
    <div className="flex items-center gap-1">
      {choice}
      <button
        type="button"
        role="menuitem"
        data-menu-item={action.name}
        aria-label={action.label}
        className="box-border inline-flex! min-h-[32px]! shrink-0 items-center rounded-lg! border-transparent! bg-transparent! px-2.5! py-0! text-sm/5 font-medium! text-(--accent-text)! shadow-none! hover:bg-(--hover)! focus-visible:bg-(--selected)! focus-visible:outline-none! narrow:min-h-[44px]!"
        onClick={action.onPress}
      >
        {action.short}
      </button>
    </div>
  )
}

interface Pill {
  readonly key: string
  readonly icon: LucideIcon
  readonly label: string
  readonly text: string
  readonly onPress: () => void
}

function McpServerToggles(props: {
  readonly serverIds: readonly string[] | undefined
  readonly disabled: boolean
  readonly onToggle: (serverId: string) => void
  readonly onConfigureMcp?: (() => void) | undefined
  readonly onServers: (servers: readonly McpServerView[]) => void
  readonly closeMenu: () => void
}) {
  const servers = useMcpServers()
  const { onServers } = props

  useEffect(() => {
    onServers(servers.data?.servers ?? [])
  }, [onServers, servers.data])

  const enabled = (servers.data?.servers ?? []).filter(server => server.enabled)

  return (
    <div data-mcp-section className="grid gap-0.5">
      <p className="m-0 px-2.5 py-1 text-xs font-medium text-(--mut)">{composerMenuText.mcpServers}</p>
      {enabled.length === 0 ? (
        props.onConfigureMcp ? (
          <Button
            type="button"
            variant="menu"
            role="menuitem"
            data-menu-item="configure-mcp"
            onClick={() => {
              const configure = props.onConfigureMcp
              props.closeMenu()
              configure?.()
            }}
          >
            <Plug size={16} strokeWidth={1.75} aria-hidden className="shrink-0 text-(--mut)" />
            <span>{composerMenuText.configureMcp}</span>
          </Button>
        ) : (
          <Button variant="menu" asChild onClick={props.closeMenu}>
            <a href="/settings/mcp" role="menuitem" data-menu-item="configure-mcp">
              <Plug size={16} strokeWidth={1.75} aria-hidden className="shrink-0 text-(--mut)" />
              <span>{composerMenuText.configureMcp}</span>
            </a>
          </Button>
        )
      ) : (
        enabled.map(server => {
          const checked = props.serverIds === undefined ? true : props.serverIds.includes(server.id)
          return (
            <ToggleRow
              key={server.id}
              name={`mcp-${server.id}`}
              icon={Plug}
              label={server.label}
              description={mcpSettingsText.transportPills[server.transport] ?? server.transport}
              checked={checked}
              disabled={props.disabled}
              onChange={() => props.onToggle(server.id)}
            />
          )
        })
      )}
    </div>
  )
}

export interface ComposerFiles {
  readonly disabled: boolean
  readonly onAdd: () => void
}

export interface ComposerResearch {
  readonly configured: boolean
  readonly checked: boolean
  readonly disabled: boolean
  readonly sourcesDisabled: boolean
  readonly onChange: (checked: boolean) => void
  readonly onSettings: () => void
  readonly onSources: () => void
}

/**
 * The plus button of the composer and its menu, like the composer of Claude: files, public sources, the found sources
 * and, in the deck mode, the choices of a deck request. A choice that is on, or a list that is not at its default,
 * shows as a small pill next to the button: a press on a pill turns its choice off or opens its list. Every part of
 * the menu stays mounted, so the checkboxes keep their values while the menu or one of its lists is closed.
 */
export function ComposerMenu(props: {
  readonly deck: DeckScreens
  readonly proposal: OutlineProposal | undefined
  readonly busy: boolean
  readonly files: ComposerFiles
  readonly research: ComposerResearch
  readonly mcpServerIds?: readonly string[] | undefined
  readonly onToggleMcpServer?: (serverId: string) => void
  readonly onAddUrlRef?: (url: string, label?: string) => void
  readonly urlCount?: number
  readonly onConfigureMcp?: () => void
  /** What sits between the plus button and the pills, such as the mode of the conversation. */
  readonly children?: ReactNode
}) {
  const { deck, research } = props
  const menu = useMenu({ width: 320, align: 'start' })
  const [view, setView] = useState<View>('main')
  // Where a list shows beside the menu. Without it, a list takes the place of the menu, as on a narrow screen.
  const [flyout, setFlyout] = useState<{ readonly top: number; readonly side: 'right' | 'left' } | undefined>()
  const [urlDialogOpen, setUrlDialogOpen] = useState(false)
  const [knownServers, setKnownServers] = useState<readonly McpServerView[]>([])
  const rememberServers = useCallback((servers: readonly McpServerView[]) => setKnownServers(servers), [])
  const menuNode = menu.menuProps.ref
  const deckShown = deck.active && !deck.locked
  const disabled = props.busy || deck.locked || !deck.interview
  const deckResearchOn = deck.researchChosen()
  const deckResearchOff = !research.configured && !deckResearchOn
  const touched = () => deck.touch()

  // After a change of the part that shows, the focus goes to a row, or to the item in use of a list.
  const focusAfter = (row?: ListName) =>
    requestAnimationFrame(() => {
      const root = menuNode.current
      const target = row && root?.querySelector<HTMLElement>(`[data-menu-item=${row}]`)
      if (target) target.focus()
      else focusMenuItem(root?.querySelector<HTMLElement>(`[data-view=${view}]`) ?? root)
    })

  /** Opens a list beside the menu when there is room, else in the place of the menu. */
  const openList = (name: ListName, row: HTMLElement, focus: boolean) => {
    const panel = menuNode.current?.getBoundingClientRect()
    const box = row.getBoundingClientRect()
    if (panel) {
      const width = listWidth + listGap
      const side = innerWidth - panel.right - edgeGap >= width ? 'right' : panel.left - edgeGap >= width ? 'left' : null
      const height = lists[name].options.length * 44 + 14
      const top = Math.max(
        edgeGap - panel.top,
        Math.min(box.top - panel.top - 6, innerHeight - panel.top - height - edgeGap),
      )
      setFlyout(side ? { top, side } : undefined)
    }
    setView(name)
    if (focus)
      requestAnimationFrame(() =>
        focusMenuItem(menuNode.current?.querySelector<HTMLElement>(`[data-view=${name}]`) ?? null),
      )
  }

  const closeList = (focusRow: boolean) => {
    const from = view === 'main' ? undefined : view
    setView('main')
    setFlyout(undefined)
    if (focusRow && from) focusAfter(from)
  }

  const openAt = (next: ListName) => {
    setFlyout(undefined)
    setView(next)
    menu.show()
  }
  const close = (action: () => void) => () => {
    menu.close()
    action()
  }
  const setUp = (name: string) => ({
    name,
    label: composerMenuText.setUp,
    short: composerMenuText.setUpShort,
    onPress: close(research.onSettings),
  })

  const pills: Pill[] = []
  if (!deck.preparingDeck && research.checked)
    pills.push({
      key: 'research',
      icon: Globe,
      text: composerMenuText.researchChip,
      label: composerMenuText.turnOff(composerMenuText.researchChip),
      onPress: () => research.onChange(false),
    })
  const urlCount = props.urlCount ?? 0
  if (urlCount > 0)
    pills.push({
      key: 'url',
      icon: Link2,
      text: composerMenuText.urlChip(urlCount),
      label: composerMenuText.urlPillLabel(urlCount),
      onPress: () => setUrlDialogOpen(true),
    })
  const enabledServers = knownServers.filter(server => server.enabled)
  const mcpCount = props.mcpServerIds === undefined ? enabledServers.length : props.mcpServerIds.length
  if (mcpCount > 0)
    pills.push({
      key: 'mcp',
      icon: Plug,
      text: composerMenuText.mcpChip(mcpCount),
      label: composerMenuText.mcpPillLabel(mcpCount),
      onPress: () => {
        setView('main')
        setFlyout(undefined)
        menu.show()
      },
    })
  if (deckShown) {
    const toggles = [
      ['material', FileText, text.materialChip],
      ['knowledge', Lightbulb, text.knowledgeChip],
      ['research', Globe, text.researchChip],
    ] as const
    for (const [name, icon, chip] of toggles) {
      const box = deck.controls[name]
      if (box?.checked)
        pills.push({
          key: name,
          icon,
          text: chip,
          label: composerMenuText.turnOff(chip),
          onPress: () => box.click(),
        })
    }
    for (const name of listNames) {
      const list = lists[name]
      const value = deck.choices[name]
      if (value === list.initial || (name === 'action' && !props.proposal)) continue
      const shown = shortOf(list, value)
      pills.push({
        key: name,
        icon: list.icon,
        text: shown,
        label: composerMenuText.change(list.name, shown),
        onPress: () => openAt(name),
      })
    }
  }

  const replaced = view !== 'main' && !flyout
  const surface =
    'rounded-[14px] border border-(--edge) bg-[rgba(255,255,255,0.96)] p-1.5 shadow-(--pop) [-webkit-backdrop-filter:var(--blur)] [backdrop-filter:var(--blur)] dark:bg-[rgba(38,38,44,0.96)]'

  return (
    <>
      <button
        type="button"
        className="attachment-action"
        aria-haspopup="menu"
        aria-label={composerMenuText.open}
        title={composerMenuText.open}
        {...menu.triggerProps}
        onClick={() => {
          setView('main')
          setFlyout(undefined)
          menu.triggerProps.onClick()
        }}
        onKeyDown={event => {
          if (!menu.open) {
            setView('main')
            setFlyout(undefined)
          }
          menu.triggerProps.onKeyDown(event)
        }}
      >
        <Plus size={18} strokeWidth={1.75} aria-hidden />
      </button>
      {props.children}
      {pills.length > 0 && (
        <span className="composer-pills inline-flex flex-wrap items-center gap-1">
          {pills.map(pill => {
            const Icon = pill.icon
            return (
              <Button
                key={pill.key}
                type="button"
                variant="ghost"
                size="compact"
                data-pill={pill.key}
                aria-label={pill.label}
                title={pill.label}
                className="min-h-8 gap-1.5 rounded-[10px] bg-accent px-2.5 text-accent-foreground shadow-none narrow:min-h-11"
                onClick={pill.onPress}
              >
                <Icon size={14} strokeWidth={1.75} aria-hidden className="shrink-0" />
                <span>{pill.text}</span>
              </Button>
            )
          })}
        </span>
      )}
      <div
        {...menu.menuProps}
        data-composer-menu
        className="fixed z-50 text-(length:--t-sm) text-(--ink) transition-[opacity,transform] duration-150 ease-(--ease-out) data-[side=above]:origin-bottom-left data-[side=below]:origin-top-left starting:scale-95 starting:opacity-0 motion-reduce:transition-none"
        onKeyDown={event => {
          // Left arrow and Escape inside a list close only the list, and the focus goes back to its row.
          if (view !== 'main' && (event.key === 'ArrowLeft' || event.key === 'Escape')) {
            event.preventDefault()
            event.stopPropagation()
            closeList(true)
            return
          }
          menu.menuProps.onKeyDown(event)
        }}
      >
        <div
          role="menu"
          aria-label={composerMenuText.label}
          data-view="main"
          hidden={replaced}
          className={cn(surface, 'max-h-[inherit] overflow-x-hidden overflow-y-auto')}
          onPointerOver={event => {
            // A pointer on a list row opens its list beside the menu; a pointer on another row closes it.
            if (event.pointerType !== 'mouse') return
            const row = event.target instanceof Element ? event.target.closest<HTMLElement>('[data-menu-item]') : null
            const name = row?.dataset.menuItem
            if (!row || !name) return
            if (isListName(name)) {
              if (view !== name && row.getAttribute('aria-disabled') !== 'true') openList(name, row, false)
            } else if (view !== 'main') closeList(false)
          }}
        >
          <Item
            name="files"
            icon={Paperclip}
            label={composerMenuText.files}
            disabled={props.files.disabled}
            onSelect={close(props.files.onAdd)}
          />
          <Item
            name="url"
            icon={Link2}
            label={composerMenuText.addUrl}
            disabled={props.busy}
            onSelect={close(() => setUrlDialogOpen(true))}
          />
          <Separator />
          {menu.open && (
            <McpServerToggles
              serverIds={props.mcpServerIds}
              disabled={props.busy}
              onToggle={serverId => props.onToggleMcpServer?.(serverId)}
              onConfigureMcp={props.onConfigureMcp}
              onServers={rememberServers}
              closeMenu={() => menu.close()}
            />
          )}
          <Separator />
          <div hidden={deck.preparingDeck}>
            <ToggleRow
              name="research-chat"
              icon={Globe}
              label={researchText.choice}
              description={research.configured ? researchText.checkedNote : researchText.notConfigured}
              inputClassName="public-research-choice"
              checked={research.checked}
              disabled={research.disabled}
              onChange={research.onChange}
              action={research.configured ? undefined : setUp('research-setup')}
            />
          </div>
          <div data-deck-options hidden={!deckShown}>
            <ToggleRow
              name="material"
              icon={FileText}
              label={text.materialChip}
              disabled={disabled}
              attach={node => deck.attach('material', node)}
              onChange={touched}
            />
            <ToggleRow
              name="knowledge"
              icon={Lightbulb}
              label={text.knowledgeChip}
              disabled={disabled}
              attach={node => deck.attach('knowledge', node)}
              onChange={touched}
            />
            <ToggleRow
              name="research"
              icon={Globe}
              label={text.researchChip}
              description={deckResearchOff ? researchText.notConfigured : researchText.checkedNote}
              disabled={disabled || deckResearchOff}
              attach={node => deck.attach('research', node)}
              onChange={touched}
              action={research.configured ? undefined : setUp('deck-research-setup')}
            />
            <Separator />
            {listNames.map(name => {
              const list = lists[name]
              const value = shortOf(list, deck.choices[name])
              if (name === 'action' && !props.proposal) return null
              return (
                <Item
                  key={name}
                  name={name}
                  icon={list.icon}
                  label={list.name}
                  value={value}
                  ariaLabel={`${list.name}: ${value}`}
                  disabled={disabled}
                  expanded={view === name}
                  onSelect={row => openList(name, row, true)}
                />
              )
            })}
          </div>
          {research.configured && (
            <>
              <Separator />
              <Item
                name="sources"
                icon={BookOpen}
                label={researchText.sources}
                disabled={research.sourcesDisabled}
                onSelect={close(research.onSources)}
              />
            </>
          )}
        </div>
        {listNames.map(name => {
          const list = lists[name]
          const beside = flyout && view === name ? flyout : undefined
          return (
            <div
              key={name}
              role="menu"
              aria-label={list.name}
              data-view={name}
              hidden={view !== name}
              className={cn(surface, beside ? 'absolute top-0' : 'max-h-[inherit] overflow-y-auto')}
              style={
                beside
                  ? {
                      top: beside.top,
                      width: listWidth,
                      ...(beside.side === 'right'
                        ? { left: `calc(100% + ${listGap}px)` }
                        : { right: `calc(100% + ${listGap}px)` }),
                    }
                  : undefined
              }
            >
              {!beside && (
                <>
                  <Item name="back" icon={ChevronLeft} label={list.name} onSelect={() => closeList(true)} />
                  <Separator />
                </>
              )}
              {list.options.map(([value, label]) => {
                const checked = deck.choices[name] === value
                return (
                  <button
                    key={value}
                    type="button"
                    role="menuitemradio"
                    aria-checked={checked}
                    data-value={value}
                    className={cn(row, checked && 'bg-(--selected)!')}
                    onClick={() => {
                      deck.choose(name, value)
                      closeList(true)
                    }}
                  >
                    <span className="min-w-0 flex-1">{label}</span>
                    {checked && <Check size={16} strokeWidth={1.75} aria-hidden className="shrink-0" />}
                  </button>
                )
              })}
            </div>
          )
        })}
      </div>
      <UrlRefDialog
        open={urlDialogOpen}
        urlCount={urlCount}
        onClose={() => setUrlDialogOpen(false)}
        onAdd={reference => props.onAddUrlRef?.(reference.url, reference.label)}
      />
    </>
  )
}
