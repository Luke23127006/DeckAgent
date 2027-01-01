import type { DesignImportReport, DesignSystemProposal, DesignSystemView } from '@deckagent/host-contracts'
import {
  AlignLeft,
  ArrowLeft,
  ChevronRight,
  Copy,
  Flag,
  Info,
  Layers,
  LayoutGrid,
  Palette,
  Pencil,
  Search,
} from 'lucide-react'
import { type CSSProperties, type ReactNode, memo, useCallback, useEffect, useMemo, useRef, useState } from 'react'
import { Button } from '../../../components/ui/button.tsx'
import { cn } from '../../../components/ui/cn.ts'
import { useBrandAssets } from '../../../hooks/use-brand-assets.ts'
import { designSystemsError as errorCode, useDesignReport } from '../../../hooks/use-design-systems.ts'
import {
  designReviewText as reviewText,
  designSystemSetupText as setupText,
  designSystemsText as text,
  errorText,
  pricingText,
  themeName,
} from '../../../text.ts'
import {
  type PaletteEntry,
  SLIDE_COLOR_ROLES,
  colorName,
  fontDisplayName,
  mixHex,
  normalizeSearch,
  paletteEntries,
  spacingLabel,
  themeDescription,
} from './design-colors.ts'
import type { SampleSlideId } from './design-preview.tsx'
import { DesignStage, useSetPreviewSlide } from './design-workspace.tsx'
import { ProfileDetails } from './profile-details.tsx'

type SectionId = 'colors' | 'typography' | 'layout' | 'components' | 'visual' | 'logo' | 'rules' | 'sources'

type LayoutMode = 'stacked' | 'compact' | 'wide'

const SECTION_SLIDE: Partial<Record<SectionId, SampleSlideId>> = {
  colors: 'figures',
  typography: 'content',
  layout: 'content',
  components: 'cards',
  visual: 'cover',
  logo: 'cover',
  rules: 'content',
}

const PIXEL_ROLES = new Set(['type.display', 'type.heading', 'type.body', 'type.caption', 'space.unit'])

/** The settings of a profile that the slides of a deck do not use. The spacing unit of the theme is not one of them. */
const GUIDANCE_TOKENS = ['radius', 'gap', 'border', 'gridColumns'] as const

function layoutModeFor(width: number): LayoutMode {
  if (width < 860) return 'stacked'
  if (width < 1040) return 'compact'
  return 'wide'
}

const SectionMark = memo(function SectionMark(props: {
  readonly id: SectionId
  readonly item: DesignSystemView
  readonly logoUrl: string | null
}) {
  const { id, item, logoUrl } = props
  const { theme } = item
  const paper = theme['color.background']
  const ink = theme['color.text']
  const accent = theme['color.accent']
  const accent2 = theme['color.accent2']
  const accent3 = theme['color.accent3']

  if (id === 'typography') {
    return (
      <span
        aria-hidden
        className="grid size-10.5 shrink-0 place-items-center overflow-hidden rounded-xl text-[22px] font-semibold tracking-tighter"
        style={{ backgroundColor: paper, color: ink, fontFamily: theme['font.heading'] }}
      >
        {setupText.typeSample}
      </span>
    )
  }

  if (id === 'visual') {
    return (
      <span
        aria-hidden
        className="grid size-10.5 shrink-0 place-items-center overflow-hidden rounded-xl"
        style={{ backgroundColor: paper }}
      >
        <svg className="size-full" viewBox="0 0 42 42">
          <circle cx="29" cy="13" r="6.5" fill={accent3} />
          <path d="M0 24Q10 14 25 26T42 16V42H0Z" fill={accent2} />
          <path d="M0 33Q12 34 26 27T42 24V42H0Z" fill={accent} />
        </svg>
      </span>
    )
  }

  if (id === 'logo' && logoUrl) {
    return (
      <span
        aria-hidden
        className="grid size-10.5 shrink-0 place-items-center overflow-hidden rounded-xl p-1"
        style={{ backgroundColor: paper }}
      >
        <img src={logoUrl} alt="" className="size-full object-contain" />
      </span>
    )
  }

  if (id === 'sources') {
    return (
      <span aria-hidden className="grid size-10.5 shrink-0 place-items-center rounded-xl text-foreground">
        <Info size={20} strokeWidth={1.6} />
      </span>
    )
  }

  const tints: Partial<Record<SectionId, string>> = {
    colors: accent3,
    layout: accent2,
    components: accent,
    rules: accent3,
  }
  const tint = tints[id]
  const style: CSSProperties | undefined = tint
    ? { backgroundColor: mixHex(paper, tint, 0.17), color: mixHex(tint, ink, 0.5) }
    : undefined

  const Icon =
    id === 'colors'
      ? Palette
      : id === 'layout'
        ? LayoutGrid
        : id === 'components'
          ? Layers
          : id === 'logo'
            ? Flag
            : AlignLeft

  return (
    <span
      aria-hidden
      className={cn(
        'grid size-10.5 shrink-0 place-items-center overflow-hidden rounded-xl',
        !tint && 'bg-muted text-muted-foreground',
      )}
      style={style}
    >
      <Icon size={21} strokeWidth={1.6} />
    </span>
  )
})

function PropertyRow({ label, value }: { readonly label: string; readonly value: string }) {
  return (
    <div className="flex min-w-0 items-center justify-between gap-3 py-2 text-sm first:pt-0 last:pb-0">
      <span className="text-muted-foreground">{label}</span>
      <strong className="text-right font-medium text-foreground">{value}</strong>
    </div>
  )
}

/** Keeps color search state local so typing never re-renders the inspector or slide stage. */
function ColorsPanel(props: { readonly palette: readonly PaletteEntry[]; readonly stacked: boolean }) {
  const { palette, stacked } = props
  const [query, setQuery] = useState('')
  const bodyRef = useRef<HTMLDivElement>(null)
  const filter = normalizeSearch(query.trim())

  const { slideEntries, supportingEntries } = useMemo(() => {
    const slide: PaletteEntry[] = []
    const supporting: PaletteEntry[] = []
    for (const entry of palette) {
      const groupTitle = entry.group === 'slide' ? reviewText.paletteGroups.slide : reviewText.paletteGroups.supporting
      if (
        filter &&
        !normalizeSearch([colorName(entry.hex), entry.label, groupTitle, entry.hex].join(' ')).includes(filter)
      )
        continue
      if (entry.group === 'slide') slide.push(entry)
      else supporting.push(entry)
    }
    return { slideEntries: slide, supportingEntries: supporting }
  }, [filter, palette])

  const showSearch = palette.length > SLIDE_COLOR_ROLES.length
  const showGroupHeadings = palette.length > SLIDE_COLOR_ROLES.length

  const renderGroup = (heading: string, rows: readonly PaletteEntry[]) =>
    rows.length > 0 ? (
      <div className="grid gap-1">
        {showGroupHeadings && <h4 className="m-0 mb-1 text-xs font-medium text-muted-foreground">{heading}</h4>}
        {rows.map(entry => (
          <div key={entry.key} className="flex min-w-0 items-center gap-3.5 py-1.5" title={entry.hex}>
            <span
              aria-hidden
              className="size-11 shrink-0 rounded-xl border border-border"
              style={{ backgroundColor: entry.hex }}
            />
            <span className="grid min-w-0 gap-0.5 leading-snug">
              <strong className="truncate text-base font-medium text-foreground">{colorName(entry.hex)}</strong>
              <small className="text-sm text-muted-foreground wrap-anywhere">{entry.label}</small>
            </span>
          </div>
        ))}
      </div>
    ) : null

  return (
    <>
      {showSearch && (
        <label className={cn('relative mb-3 block flex-none', stacked ? 'mx-0' : 'mx-4.5')}>
          <Search
            size={16}
            strokeWidth={1.75}
            aria-hidden
            className="pointer-events-none absolute top-1/2 left-3 -translate-y-1/2 text-muted-foreground"
          />
          <input
            type="search"
            aria-label={reviewText.searchColorsLabel}
            placeholder={reviewText.searchColorsPlaceholder(palette.length)}
            value={query}
            onChange={event => {
              setQuery(event.target.value)
              if (bodyRef.current) bodyRef.current.scrollTop = 0
            }}
            className="min-h-10 w-full rounded-xl border-0 bg-muted py-2 pr-3 pl-9.5 text-sm text-foreground focus-visible:outline-2 focus-visible:outline-foreground"
          />
        </label>
      )}
      <div
        ref={bodyRef}
        className={cn('min-h-0 flex-1 overflow-y-auto overscroll-contain', stacked ? 'px-0 pb-2' : 'px-5.5 pb-1')}
      >
        {!slideEntries.length && !supportingEntries.length ? (
          <p role="status" className="m-0 py-2 text-sm text-muted-foreground">
            {reviewText.noMatchingColors}
          </p>
        ) : (
          <div className="grid gap-4.5">
            {renderGroup(reviewText.paletteGroups.slide, slideEntries)}
            {renderGroup(reviewText.paletteGroups.supporting, supportingEntries)}
          </div>
        )}
      </div>
    </>
  )
}

function SourcesPanelBody(props: {
  readonly item: DesignSystemView
  readonly report: DesignImportReport | null | undefined
  readonly pending: boolean
  readonly error: unknown
}) {
  const { item, report } = props
  const kept = report ? setupText.keptFrom(report.from.name) : ''
  const words = new Map(Object.entries(report?.sources ?? {}))
  const fromText = (role: string) => {
    if (report?.review?.edited?.includes(role)) return reviewText.edited
    const source = words.get(role)
    if (source === 'inferred') return reviewText.suggested
    if (source === 'kept') return kept
    const file = source === 'file' ? new Map(Object.entries(report?.fileSources ?? {})).get(role) : undefined
    return file ? setupText.fromFile(file.file, file.location) : report ? setupText.yourRules : text.builtInMeta
  }

  return (
    <div className="grid min-w-0 gap-4 text-sm">
      {props.pending && (
        <p role="status" className="m-0 text-muted-foreground">
          {text.loading}
        </p>
      )}
      {props.error ? (
        <p role="alert" className="m-0 text-destructive">
          {errorText[errorCode(props.error)]}
        </p>
      ) : null}
      {report === null && <p className="m-0 text-muted-foreground">{text.noReport}</p>}
      {report && <p className="m-0 text-muted-foreground">{text.original(report.from.name, report.from.version)}</p>}

      {report?.review && (report.review.purpose || report.review.audience || report.review.references?.length) && (
        <dl className="m-0 grid gap-1.5">
          {(['purpose', 'audience'] as const).map(
            key =>
              report.review?.[key] && (
                <div key={key} className="grid gap-0.5">
                  <dt className="text-xs text-muted-foreground">{reviewText[key]}</dt>
                  <dd className="m-0 wrap-anywhere">{report.review[key]}</dd>
                </div>
              ),
          )}
          {!!report.review.references?.length && (
            <div className="grid gap-0.5">
              <dt className="text-xs text-muted-foreground">{reviewText.references}</dt>
              <dd className="m-0 wrap-anywhere">{report.review.references.join(', ')}</dd>
            </div>
          )}
        </dl>
      )}

      {!!report?.readFiles?.length && (
        <section className="grid gap-1.5">
          <h4 className="m-0 text-xs font-semibold text-muted-foreground">{setupText.readFiles}</h4>
          <ul className="m-0 grid list-none gap-1 p-0 wrap-anywhere">
            {report.readFiles.map((entry, index) => (
              <li key={index}>{setupText.readFile(entry.file, entry.kind)}</li>
            ))}
          </ul>
        </section>
      )}

      {!!report?.review?.layoutCoverage?.length && (
        <section className="grid gap-1.5">
          <h4 className="m-0 text-xs font-semibold text-muted-foreground">{reviewText.sampleLayouts}</h4>
          <ul className="m-0 grid list-none gap-1 p-0 wrap-anywhere">
            {report.review.layoutCoverage.map(row => (
              <li key={[row.sample, row.unit, row.index, row.target].join('-')}>{reviewText.coverageLine(row)}</li>
            ))}
          </ul>
        </section>
      )}

      {item.profile && <ProfileDetails profile={item.profile} />}

      {item.rules.length > 0 && (
        <section className="grid gap-1.5">
          <h4 className="m-0 text-xs font-semibold text-muted-foreground">{setupText.rulesInWords}</h4>
          <ul className="m-0 grid list-none gap-1.5 p-0">
            {item.rules.map((rule, index) => {
              const kind = item.profile?.ruleKinds[index]
              return (
                <li key={`${index}-${rule}`} className="flex min-w-0 items-start gap-2">
                  {kind && <span className="shrink-0 font-medium">{text.roles[kind]}</span>}
                  <span className="min-w-0 flex-1 wrap-anywhere">{rule}</span>
                </li>
              )
            })}
          </ul>
        </section>
      )}

      <section className="grid gap-2">
        <h4 className="m-0 text-xs font-semibold text-muted-foreground">{setupText.themeValues}</h4>
        <div className="grid gap-2">
          {Object.entries(item.theme).map(([role, value]) => {
            const shown = PIXEL_ROLES.has(role) ? `${value} px` : String(value)
            const isColor = typeof value === 'string' && value.startsWith('#')
            return (
              <div key={role} className="flex min-w-0 items-center gap-2.5">
                {isColor && (
                  <span
                    aria-hidden
                    className="size-4 shrink-0 rounded-full border border-border"
                    style={{ backgroundColor: value }}
                  />
                )}
                <div className="min-w-0 flex-1">
                  <div className="flex items-baseline justify-between gap-2">
                    <span className="font-medium">{themeName(role)}</span>
                    <span className="truncate text-xs text-muted-foreground">{shown}</span>
                  </div>
                  <div className="text-xs text-muted-foreground wrap-anywhere">{fromText(role)}</div>
                </div>
              </div>
            )
          })}
        </div>
      </section>

      {!!report?.notUsed.length && (
        <section className="grid gap-1.5">
          <h4 className="m-0 text-xs font-semibold text-muted-foreground">{setupText.notUsed}</h4>
          <ul className="m-0 grid list-none gap-1 p-0 text-muted-foreground wrap-anywhere">
            {report.notUsed.map(entry =>
              entry.kind === 'font' ? (
                <li key={entry.role + entry.value}>{setupText.notUsedFont(entry.role, entry.value)}</li>
              ) : (
                <li key={entry.text + entry.reason}>{setupText.notUsedOther(entry.text, entry.reason, entry.from)}</li>
              ),
            )}
          </ul>
        </section>
      )}
    </div>
  )
}

/** Airbnb-style saved design system view matching docs/design/prototypes/design-systems/studio.html. */
export function SavedDesignView(props: {
  readonly item: DesignSystemView
  readonly onBack: () => void
  readonly onEdit?: (() => void) | undefined
  readonly onCreateFrom: () => void
  readonly onPricing?: (() => void) | undefined
}) {
  const { item } = props
  const report = useDesignReport(item.id, item.version, item.origin === 'custom')
  const { logoUrl } = useBrandAssets(item.brandAssets)
  const setSlideId = useSetPreviewSlide()
  const [openSection, setOpenSection] = useState<SectionId | null>(null)
  const [anchorStyle, setAnchorStyle] = useState<CSSProperties | undefined>()
  const [layoutMode, setLayoutMode] = useState<LayoutMode>('wide')

  const bodyRef = useRef<HTMLDivElement>(null)
  const headerRef = useRef<HTMLElement>(null)
  const inspectorRef = useRef<HTMLElement>(null)
  const panelRef = useRef<HTMLElement>(null)
  const triggersRef = useRef<Partial<Record<SectionId, HTMLButtonElement | null>>>({})
  const rafRef = useRef<number | null>(null)

  const stacked = layoutMode === 'stacked'
  const panelWidth = layoutMode === 'compact' ? 248 : 292
  const inspectorWidth = layoutMode === 'compact' ? 258 : 324

  // Keep live values in a ref synced via effect so ResizeObserver and global listeners never re-subscribe on clicks.
  const layoutStateRef = useRef({ openSection, panelWidth, stacked })
  useEffect(() => {
    layoutStateRef.current = { openSection, panelWidth, stacked }
  }, [openSection, panelWidth, stacked])

  const palette = useMemo(
    () => paletteEntries(item.theme, reviewText.paletteRoles, item.slideLayout),
    [item.theme, item.slideLayout],
  )
  const extraColors = Math.max(0, palette.length - SLIDE_COLOR_ROLES.length)
  const logoAsset = item.brandAssets.find(asset => asset.kind === 'logo')
  const headingFont = fontDisplayName('font.heading', item.theme, item.brandAssets, setupText.defaultFont)
  const bodyFont = fontDisplayName('font.body', item.theme, item.brandAssets, setupText.defaultFont)
  const description =
    report.data?.review?.direction?.trim() || themeDescription(item.theme, item.brandAssets, setupText.defaultFont)

  const closePanel = useCallback((restoreFocus = false) => {
    const active = layoutStateRef.current.openSection
    setOpenSection(null)
    if (restoreFocus && active) {
      requestAnimationFrame(() => {
        triggersRef.current[active]?.focus({ preventScroll: true })
      })
    }
  }, [])

  /** Computes fixed popover bounds without measuring the popover itself, eliminating synchronous reflow thrash. */
  const computeAnchorStyle = useCallback((id: SectionId, widthPx: number): CSSProperties | null => {
    const inspector = inspectorRef.current
    const trigger = triggersRef.current[id]
    if (!inspector || !trigger) return null

    const triggerRect = trigger.getBoundingClientRect()
    const inspectorRect = inspector.getBoundingClientRect()
    const headerBottom = headerRef.current?.getBoundingClientRect().bottom ?? inspectorRect.top
    const topEdge = Math.max(inspectorRect.top, headerBottom)
    const bottomEdge = Math.min(window.innerHeight, inspectorRect.bottom)
    if (triggerRect.bottom <= topEdge || triggerRect.top >= bottomEdge) return null

    const left = Math.round(inspectorRect.right - 1)
    const totalRoom = Math.max(200, bottomEdge - topEdge - 28)
    const anchorTop = Math.max(topEdge + 12, triggerRect.top)
    const roomBelow = bottomEdge - anchorTop - 16

    // Rows in the lower half anchor from the bottom edge so they grow upward without needing offsetHeight reads.
    if (roomBelow < Math.min(340, totalRoom)) {
      const bottomOffset = Math.max(16, Math.round(window.innerHeight - bottomEdge + 16))
      return {
        bottom: `${bottomOffset}px`,
        left: `${left}px`,
        width: `${widthPx}px`,
        maxHeight: `${Math.round(Math.min(552, totalRoom))}px`,
      }
    }

    return {
      top: `${Math.round(anchorTop)}px`,
      left: `${left}px`,
      width: `${widthPx}px`,
      maxHeight: `${Math.round(Math.min(552, roomBelow))}px`,
    }
  }, [])

  const syncOpenPanelPosition = useCallback(() => {
    const { openSection: active, panelWidth: widthPx, stacked: isStacked } = layoutStateRef.current
    if (!active || isStacked) return
    const panel = panelRef.current
    if (!panel) return
    const next = computeAnchorStyle(active, widthPx)
    if (!next) {
      setOpenSection(null)
      return
    }
    panel.style.top = next.top ? String(next.top) : ''
    panel.style.bottom = next.bottom ? String(next.bottom) : ''
    panel.style.left = String(next.left ?? '')
    panel.style.width = String(next.width ?? '')
    panel.style.maxHeight = String(next.maxHeight ?? '')
  }, [computeAnchorStyle])

  const schedulePosition = useCallback(() => {
    if (rafRef.current !== null) return
    rafRef.current = requestAnimationFrame(() => {
      rafRef.current = null
      syncOpenPanelPosition()
    })
  }, [syncOpenPanelPosition])

  useEffect(() => {
    const node = bodyRef.current
    if (!node) return
    const initialWidth = node.getBoundingClientRect().width
    if (initialWidth > 0) setLayoutMode(layoutModeFor(initialWidth))
    if (typeof ResizeObserver === 'undefined') return
    const observer = new ResizeObserver(entries => {
      const width = entries[0]?.contentRect.width ?? 0
      if (width > 0) {
        const nextMode = layoutModeFor(width)
        setLayoutMode(current => (current === nextMode ? current : nextMode))
      }
      if (layoutStateRef.current.openSection) schedulePosition()
    })
    observer.observe(node)
    return () => {
      observer.disconnect()
      if (rafRef.current !== null) {
        cancelAnimationFrame(rafRef.current)
        rafRef.current = null
      }
    }
  }, [schedulePosition])

  const hasOpenSection = openSection !== null
  useEffect(() => {
    if (!hasOpenSection) return
    const onKeyDown = (event: KeyboardEvent) => {
      if (event.key === 'Escape') {
        event.preventDefault()
        closePanel(true)
      }
    }
    const onClickOutside = (event: MouseEvent) => {
      const target = event.target
      if (!(target instanceof Element)) return
      if (target.closest('[data-saved-panel], [data-saved-trigger]')) return
      closePanel(false)
    }
    window.addEventListener('resize', schedulePosition)
    document.addEventListener('keydown', onKeyDown)
    document.addEventListener('click', onClickOutside)
    return () => {
      window.removeEventListener('resize', schedulePosition)
      document.removeEventListener('keydown', onKeyDown)
      document.removeEventListener('click', onClickOutside)
    }
  }, [closePanel, hasOpenSection, schedulePosition])

  const openOrToggle = (id: SectionId) => {
    if (openSection === id) {
      closePanel(false)
      return
    }
    if (!stacked) {
      // Measure while layout is still clean, before React mutates the stage padding.
      const next = computeAnchorStyle(id, panelWidth)
      if (next) setAnchorStyle(next)
    }
    setOpenSection(id)
    const slide = SECTION_SLIDE[id]
    if (slide) setSlideId(slide)
  }

  const componentEntries = Object.entries(item.profile?.components ?? {})
  const visualEntries = Object.entries(item.profile?.visual ?? {}).filter(([, value]) => Boolean(value))
  const layoutCount = item.profile?.layouts.length ?? 0
  const guidanceTokens = GUIDANCE_TOKENS.flatMap(key => {
    const value = item.profile?.tokens[key]
    return value === undefined ? [] : [[key, value] as const]
  })

  const sections: readonly {
    readonly id: SectionId
    readonly title: string
    readonly summary: ReactNode
    readonly disabled?: boolean
    readonly dividerBefore?: boolean
  }[] = [
    {
      id: 'colors',
      title: reviewText.sections.colors,
      summary: (
        <span className="flex min-h-5 items-center gap-1" aria-label={reviewText.colorsCount(palette.length)}>
          {SLIDE_COLOR_ROLES.map(role => (
            <span
              key={role}
              aria-hidden
              className="size-3.5 shrink-0 rounded-full border border-border"
              style={{ backgroundColor: item.theme[role] }}
            />
          ))}
          {extraColors > 0 && <span className="ml-0.5 text-xs font-medium text-muted-foreground">+{extraColors}</span>}
        </span>
      ),
    },
    {
      id: 'typography',
      title: reviewText.sections.typography,
      summary: headingFont,
    },
    {
      id: 'layout',
      title: reviewText.sections.layout,
      summary:
        layoutCount > 0
          ? `${spacingLabel(item.theme['space.unit'])} · ${layoutCount}`
          : spacingLabel(item.theme['space.unit']),
    },
    {
      id: 'components',
      title: reviewText.sections.components,
      summary:
        componentEntries.length > 0
          ? componentEntries.map(([name]) => name).join(', ')
          : item.frame.length > 0
            ? setupText.frameTitle
            : reviewText.standardSummary,
    },
    {
      id: 'visual',
      title: reviewText.sections.visual,
      summary: visualEntries.length > 0 ? String(visualEntries[0]?.[1] ?? '') : reviewText.standardSummary,
    },
    {
      id: 'logo',
      title: reviewText.sections.logo,
      summary: logoAsset ? logoAsset.name : reviewText.noLogo,
      disabled: !logoAsset,
    },
    {
      id: 'rules',
      title: reviewText.sections.rules,
      summary: item.rules.length > 0 ? reviewText.rulesCount(item.rules.length) : reviewText.noRules,
      disabled: item.rules.length === 0,
    },
    {
      id: 'sources',
      title: reviewText.details,
      summary: null,
      dividerBefore: true,
    },
  ]

  const renderPanelContent = (id: Exclude<SectionId, 'colors'>): ReactNode => {
    switch (id) {
      case 'typography':
        return (
          <div className="grid gap-3">
            <div className="grid grid-cols-2 gap-2.5">
              {(
                [
                  ['font.heading', headingFont, setupText.headingSample],
                  ['font.body', bodyFont, setupText.bodySample],
                ] as const
              ).map(([role, name, label]) => (
                <div key={role} className="grid content-start gap-0.5 rounded-xl bg-muted px-3.5 py-3 text-xs">
                  <span
                    aria-hidden
                    className={cn('mb-1 text-3xl leading-tight', role === 'font.heading' && 'font-semibold')}
                    style={{ fontFamily: item.theme[role] }}
                  >
                    {setupText.typeSample}
                  </span>
                  <strong className="truncate text-sm font-semibold">{name}</strong>
                  <small className="text-xs text-muted-foreground">{label}</small>
                </div>
              ))}
            </div>
            <div className="divide-y divide-border">
              <PropertyRow label={reviewText.type['type.display']} value={`${item.theme['type.display']} px`} />
              <PropertyRow label={reviewText.type['type.heading']} value={`${item.theme['type.heading']} px`} />
              <PropertyRow label={reviewText.type['type.body']} value={`${item.theme['type.body']} px`} />
              <PropertyRow label={reviewText.type['type.caption']} value={`${item.theme['type.caption']} px`} />
              <PropertyRow label={reviewText.type['type.lineHeight']} value={String(item.theme['type.lineHeight'])} />
            </div>
          </div>
        )
      case 'layout':
        return (
          <div className="grid gap-3">
            <div className="divide-y divide-border">
              <PropertyRow label={reviewText.type['space.unit']} value={`${item.theme['space.unit']} px`} />
              {item.slideLayout?.margin !== undefined && (
                <PropertyRow label={setupText.slideLayoutTitle} value={setupText.marginLine(item.slideLayout.margin)} />
              )}
              {item.slideLayout?.titleAlign && (
                <PropertyRow
                  label={setupText.headingSample}
                  value={setupText.titleAlignLine(item.slideLayout.titleAlign)}
                />
              )}
            </div>
            {!!item.slideLayout?.chrome?.length && (
              <ul className="m-0 grid list-none gap-1 p-0 text-sm text-muted-foreground">
                {item.slideLayout.chrome.map(chrome => (
                  <li key={chrome.role}>{setupText.chromeLine(chrome.role, chrome.corner)}</li>
                ))}
              </ul>
            )}
            {guidanceTokens.length > 0 && (
              <div className="grid gap-2 border-t border-border pt-3">
                <p className="m-0 text-xs text-muted-foreground">{reviewText.guidanceOnly}</p>
                <div className="divide-y divide-border">
                  {guidanceTokens.map(([key, value]) => (
                    <PropertyRow
                      key={key}
                      label={reviewText.tokens[key]}
                      value={key === 'gridColumns' ? String(value) : `${value} px`}
                    />
                  ))}
                </div>
              </div>
            )}
            {!!item.profile?.layouts.length && (
              <section className="grid gap-2 border-t border-border pt-3">
                <h4 className="m-0 text-xs font-semibold text-muted-foreground">{text.layoutLibrary}</h4>
                <ol className="m-0 grid list-none gap-1.5 p-0 text-sm">
                  {item.profile.layouts.map(layout => (
                    <li
                      key={layout.id}
                      className="flex items-center justify-between gap-2 rounded-xl bg-muted px-3 py-2"
                    >
                      <span className="font-medium capitalize">{layout.id.replaceAll('-', ' ')}</span>
                      <span className="text-xs text-muted-foreground">{text.origins[layout.source]}</span>
                    </li>
                  ))}
                </ol>
              </section>
            )}
          </div>
        )
      case 'components':
        return (
          <div className="grid gap-3 text-sm">
            {componentEntries.length > 0 ? (
              componentEntries.map(([name, style]) => (
                <div key={name} className="grid gap-1 rounded-xl bg-muted px-3.5 py-2.5">
                  <strong className="font-semibold capitalize">{name}</strong>
                  {style?.gap !== undefined && <PropertyRow label={reviewText.tokens.gap} value={`${style.gap} px`} />}
                  {style?.radius !== undefined && (
                    <PropertyRow label={reviewText.tokens.radius} value={`${style.radius} px`} />
                  )}
                  {style?.border !== undefined && (
                    <PropertyRow label={reviewText.tokens.border} value={`${style.border} px`} />
                  )}
                </div>
              ))
            ) : (
              <p className="m-0 text-muted-foreground">{reviewText.noComponentStyles}</p>
            )}
            {componentEntries.length > 0 && (
              <p className="m-0 text-xs text-muted-foreground">{reviewText.guidanceOnly}</p>
            )}
            {item.frame.length > 0 && (
              <PropertyRow label={setupText.frameTitle} value={setupText.frameKept(item.frame.length, item.name)} />
            )}
          </div>
        )
      case 'visual':
        return visualEntries.length > 0 ? (
          <div className="grid gap-3 text-sm">
            {visualEntries.map(([key, value]) => (
              <div key={key} className="grid gap-1">
                <strong className="font-semibold capitalize">{text.settingLabel(key)}</strong>
                <p className="m-0 text-muted-foreground">{value}</p>
              </div>
            ))}
            <p className="m-0 text-xs text-muted-foreground">{reviewText.guidanceOnly}</p>
          </div>
        ) : (
          <p className="m-0 text-sm text-muted-foreground">{reviewText.noVisualGuidance}</p>
        )
      case 'logo':
        return logoAsset ? (
          <div className="grid gap-3 text-sm">
            <div className="grid gap-2">
              {logoUrl && <img src={logoUrl} alt="" className="max-h-16 max-w-full object-contain object-left" />}
              <strong className="font-semibold wrap-anywhere">{logoAsset.name}</strong>
            </div>
            {logoAsset.placement && (
              <div className="divide-y divide-border">
                <PropertyRow
                  label={setupText.logoCornerLabel}
                  value={setupText.logoCorners[logoAsset.placement.corner]}
                />
                <PropertyRow label={setupText.logoSizeLabel} value={setupText.logoSizes[logoAsset.placement.size]} />
              </div>
            )}
          </div>
        ) : (
          <p className="m-0 text-sm text-muted-foreground">{reviewText.noLogo}</p>
        )
      case 'rules':
        return (
          <div className="grid gap-3 text-sm">
            {item.rules.map((rule, index) => {
              const kind = item.profile?.ruleKinds[index]
              const above = report.data?.linesAbove?.[index]
              const source = report.data?.ruleSources[index]
              return (
                <div
                  key={`${index}-${rule}`}
                  className="grid gap-1 border-b border-border pb-3 last:border-0 last:pb-0"
                >
                  {kind && <strong className="font-semibold">{text.roles[kind]}</strong>}
                  {above && <span className="text-xs text-muted-foreground">{setupText.ruleBelow(above)}</span>}
                  <p className="m-0 text-muted-foreground wrap-anywhere">{rule}</p>
                  {source && (
                    <span className="text-xs text-muted-foreground">
                      {setupText.fromFile(source.file, source.location)}
                    </span>
                  )}
                </div>
              )
            })}
          </div>
        )
      case 'sources':
        return <SourcesPanelBody item={item} report={report.data} pending={report.isPending} error={report.error} />
    }
  }

  const activeTitle = openSection
    ? openSection === 'sources'
      ? reviewText.details
      : reviewText.sections[openSection]
    : ''

  const reportReview = report.data?.review
  const mergedPreview = useMemo<
    Pick<DesignSystemProposal, 'theme' | 'brandAssets' | 'frame' | 'profile' | 'review' | 'slideLayout' | 'preview'>
  >(
    () => ({
      theme: item.theme,
      brandAssets: item.brandAssets,
      frame: item.frame,
      slideLayout: item.slideLayout ?? null,
      ...(item.preview ? { preview: item.preview } : {}),
      ...(item.profile ? { profile: item.profile } : {}),
      ...(reportReview ? { review: reportReview } : {}),
    }),
    [item, reportReview],
  )

  const panelElement = openSection ? (
    <section
      ref={panelRef}
      id="savedGroupDetails"
      data-saved-panel=""
      aria-labelledby="savedGroupTitle"
      style={stacked ? undefined : anchorStyle}
      className={cn(
        'flex min-w-0 flex-col',
        stacked
          ? 'mt-4 max-h-[min(560px,75dvh)] w-full'
          : 'fixed z-20 rounded-3xl border border-edge bg-card pt-4.5 pb-4 shadow-pop',
      )}
    >
      <div className={cn('flex flex-none items-center gap-2', stacked ? 'mb-3 px-0' : 'mb-3 px-5.5 pt-0.5')}>
        {stacked && (
          <Button
            type="button"
            variant="ghost"
            size="icon"
            className="-ml-2 text-foreground"
            aria-label={reviewText.backToOverview}
            title={reviewText.backToOverview}
            onClick={() => closePanel(true)}
          >
            <ArrowLeft size={18} strokeWidth={1.75} aria-hidden />
          </Button>
        )}
        <h3 id="savedGroupTitle" className="m-0 min-w-0 flex-1 text-lg font-semibold tracking-tight text-wrap">
          {activeTitle}
        </h3>
      </div>

      {openSection === 'colors' ? (
        <ColorsPanel palette={palette} stacked={stacked} />
      ) : (
        <div className={cn('min-h-0 flex-1 overflow-y-auto overscroll-contain', stacked ? 'px-0 pb-2' : 'px-5.5 pb-1')}>
          {renderPanelContent(openSection)}
        </div>
      )}
    </section>
  ) : null

  return (
    <section data-design-fullscreen="" className="flex h-full min-w-0 flex-1 flex-col bg-(--content) text-foreground">
      <header
        ref={headerRef}
        className="grid min-h-15 shrink-0 grid-cols-[1fr_auto_1fr] items-center gap-3 border-b border-border bg-card px-4 py-2.5 sm:px-6"
      >
        <div className="flex items-center justify-self-start">
          <Button type="button" variant="ghost" onClick={props.onBack}>
            <ArrowLeft size={16} strokeWidth={1.75} aria-hidden />
            <span>{text.backToLibrary}</span>
          </Button>
        </div>
        <h2 className="m-0 min-w-0 truncate text-base font-semibold text-wrap wrap-anywhere">{item.name}</h2>
        <div className="flex items-center gap-2 justify-self-end">
          {props.onPricing && (
            <Button type="button" variant="ghost" className="hidden sm:inline-flex" onClick={props.onPricing}>
              {pricingText.open}
            </Button>
          )}
          {props.onEdit ? (
            <>
              <Button type="button" className="hidden md:inline-flex" onClick={props.onCreateFrom}>
                <Copy size={15} strokeWidth={1.75} aria-hidden />
                <span>{text.createFromThis}</span>
              </Button>
              <Button type="button" variant="primary" onClick={props.onEdit}>
                <Pencil size={15} strokeWidth={1.75} aria-hidden />
                <span>{text.edit}</span>
              </Button>
            </>
          ) : (
            <Button type="button" variant="primary" onClick={props.onCreateFrom}>
              <Copy size={15} strokeWidth={1.75} aria-hidden />
              <span>{text.createFromThis}</span>
            </Button>
          )}
        </div>
      </header>

      <div
        ref={bodyRef}
        className={cn('min-h-0 flex-1', stacked ? 'flex flex-col overflow-y-auto' : 'grid overflow-hidden')}
        style={stacked ? undefined : { gridTemplateColumns: `${inspectorWidth}px minmax(0, 1fr)` }}
      >
        <section
          ref={inspectorRef}
          onScroll={schedulePosition}
          className={cn(
            'min-w-0 bg-card px-5 py-6',
            stacked ? 'order-2 border-t border-border' : 'h-full overflow-y-auto border-r border-border',
          )}
        >
          <h1 className="m-0 text-2xl font-semibold tracking-tight text-wrap wrap-anywhere">{item.name}</h1>
          <p className="m-0 mt-1.5 text-sm leading-relaxed text-muted-foreground text-wrap">{description}</p>

          <div className={cn('mt-5 grid gap-0.5', !stacked && '-mx-2')}>
            {(!stacked || !openSection) &&
              sections.map(section => {
                const expanded = openSection === section.id
                const content = (
                  <>
                    <SectionMark id={section.id} item={item} logoUrl={logoUrl} />
                    <span className="grid min-w-0 flex-1 gap-0.5 text-left leading-snug">
                      <strong className="truncate text-base font-semibold">{section.title}</strong>
                      {section.summary && (
                        <span className="truncate text-sm font-normal text-muted-foreground">{section.summary}</span>
                      )}
                    </span>
                    {!section.disabled && (
                      <ChevronRight
                        size={16}
                        strokeWidth={expanded ? 2.4 : 1.75}
                        aria-hidden
                        className={cn('shrink-0', expanded ? 'text-foreground' : 'text-muted-foreground')}
                      />
                    )}
                  </>
                )

                return (
                  <div key={section.id} className={cn(section.dividerBefore && 'mt-3.5 border-t border-border pt-3.5')}>
                    {section.disabled ? (
                      <div className="flex min-h-15 items-center gap-3.5 rounded-2xl px-3 py-2 text-muted-foreground">
                        {content}
                      </div>
                    ) : (
                      <Button
                        ref={node => {
                          triggersRef.current[section.id] = node
                        }}
                        type="button"
                        variant="menu"
                        data-saved-trigger=""
                        aria-expanded={expanded}
                        aria-controls={expanded ? 'savedGroupDetails' : undefined}
                        className={cn(
                          'min-h-15 w-full items-center gap-3.5 rounded-2xl px-3 py-2',
                          expanded && !stacked && 'rounded-r-none bg-muted',
                          expanded && stacked && 'bg-muted',
                        )}
                        onClick={() => openOrToggle(section.id)}
                      >
                        {content}
                      </Button>
                    )}
                  </div>
                )
              })}
            {stacked && panelElement}
          </div>
        </section>

        <section
          className={cn(
            'min-w-0',
            stacked ? 'order-1 px-5 py-5' : 'grid h-full content-center overflow-y-auto px-7 py-6',
          )}
          style={
            !stacked && openSection
              ? { paddingLeft: `${panelWidth + (layoutMode === 'compact' ? 18 : 28)}px`, paddingRight: '24px' }
              : undefined
          }
        >
          <div className="mx-auto w-full max-w-[960px]">
            <DesignStage design={mergedPreview} label={setupText.savedPreview} />
          </div>
        </section>
      </div>
      {!stacked && panelElement}
    </section>
  )
}
