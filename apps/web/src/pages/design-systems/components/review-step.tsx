import {
  decodeDesignReviewPatch,
  type DesignReviewPatch,
  type DesignSystemConflict,
  type DesignSystemProposal,
} from '@deckagent/host-contracts'
import {
  AlignLeft,
  ArrowLeft,
  ArrowRight,
  ChevronRight,
  Flag,
  Image,
  Layers,
  LayoutGrid,
  Palette,
  TriangleAlert,
  Type,
  X,
} from 'lucide-react'
import { useCallback, useId, useMemo, useRef, useState } from 'react'
import { Swatches } from '../../../components/design-sample.tsx'
import { Button } from '../../../components/ui/button.tsx'
import { cn } from '../../../components/ui/cn.ts'
import {
  designSystemsError,
  useEditProposal,
  useRemovePreference,
  useRemoveProposalAsset,
  useRemoveProposalFrame,
  useRemoveProposalSlideLayout,
} from '../../../hooks/use-design-systems.ts'
import { designReviewText, designSystemSetupText as text, errorText, themeName } from '../../../text.ts'
import { InfoTip } from '../info-tip.tsx'
import { fontDisplayName, spacingLabel, themeDescription } from './design-colors.ts'
import type { PreviewDesign, SampleSlideId } from './design-preview.tsx'
import {
  type EditorSection,
  RefineBar,
  ReviewNotices,
  type RevisionInput,
  SectionEditor,
  applyDraftPreview,
} from './design-review.tsx'
import { DesignStage, useSetPreviewSlide } from './design-workspace.tsx'
import { LogoPlacementFields, type PlacementChoice } from './logo-placement-fields.tsx'
import { ProfileDetails } from './profile-details.tsx'
import { RuleRow } from './rule-row.tsx'
import { panel } from './setup-classes.ts'
import { SetupToolbar } from './setup-toolbar.tsx'

const PIXEL_ROLES = new Set(['type.display', 'type.heading', 'type.body', 'type.caption', 'space.unit'])

const SECTION_SLIDE: Record<EditorSection, SampleSlideId> = {
  colors: 'figures',
  typography: 'content',
  layout: 'content',
  components: 'cards',
  visual: 'cover',
  logo: 'cover',
  rules: 'content',
}

/** The options of a conflict that one change of the draft can apply. A choice between texts needs a new request. */
function conflictOptions(conflict: DesignSystemConflict) {
  const { subject, scope } = conflict
  if (scope !== undefined && scope !== 'all') return []
  return conflict.values.flatMap(option => {
    // A value of a file has the place in the file after it, in parentheses.
    const [value = ''] = option.split(' (')
    try {
      const patch = decodeDesignReviewPatch({
        theme: { [subject]: subject.startsWith('color.') ? value.toUpperCase() : Number(value) },
      })
      return [{ value, patch }]
    } catch {
      return []
    }
  })
}

export function ReviewStep(props: {
  readonly startingStyle: PreviewDesign
  readonly requestId: string
  readonly request: string
  readonly revision: string
  readonly proposal: DesignSystemProposal
  readonly source: DesignSystemProposal
  readonly choice: PlacementChoice
  readonly onChoose: (choice: PlacementChoice) => void
  readonly onAnswer: () => void
  readonly input: RevisionInput
  readonly onInput: (input: RevisionInput) => void
  readonly onRefine: (instructions: string, summary: string) => void
  readonly pending: boolean
  readonly refineError: unknown
  /** How the last revision ended without a new draft. */
  readonly revisionAlert: string | undefined
  readonly revisionNotice: string | undefined
  readonly onDismissEnd: () => void
  readonly onContinue: () => void
}) {
  const { proposal } = props
  const coverageTitle = useId()
  const setSlideId = useSetPreviewSlide()
  const [activeSection, setActiveSection] = useState<EditorSection | null>(null)
  const [draftPatch, setDraftPatch] = useState<DesignReviewPatch>({})
  const [detailsOpen, setDetailsOpen] = useState(false)
  const unusedList = useRef<HTMLElement>(null)

  const change = useEditProposal(props.requestId)
  // The Host refuses a save with a conflict, a blocker or an open question (FR-171), so the step does the same.
  const questions = proposal.review?.questions?.length ?? 0
  const blocked = proposal.conflicts.length > 0 || !!proposal.review?.blocking.length || questions > 0
  const logo = proposal.brandAssets.find(asset => asset.kind === 'logo')
  /** What the user must do before the save. */
  const open = proposal.conflicts.length
    ? text.saveBlocked
    : questions
      ? text.saveQuestions
      : logo && !logo.placement
        ? designReviewText.logoNeeded
        : blocked
          ? designReviewText.checkNeeded
          : undefined
  const remove = useRemoveProposalAsset(props.requestId)
  const removeFrame = useRemoveProposalFrame(props.requestId)
  const removeSlideLayout = useRemoveProposalSlideLayout(props.requestId)
  const exclude = useRemovePreference(props.requestId)
  const removing =
    props.pending ||
    change.isPending ||
    remove.isPending ||
    removeFrame.isPending ||
    removeSlideLayout.isPending ||
    exclude.isPending

  const error =
    props.refineError ?? change.error ?? remove.error ?? removeFrame.error ?? removeSlideLayout.error ?? exclude.error
  const refusal = error ? errorText[designSystemsError(error)] : undefined

  const openSection = (section: EditorSection) => {
    change.reset()
    props.onDismissEnd()
    setDraftPatch({})
    setActiveSection(section)
    setSlideId(SECTION_SLIDE[section])
  }

  const discardSection = () => {
    change.reset()
    setDraftPatch({})
    setActiveSection(null)
  }

  const showUnused = () => {
    setDetailsOpen(true)
    // The list is in the closed details, so it has a position only after this change.
    requestAnimationFrame(() => unusedList.current?.scrollIntoView?.({ block: 'start' }))
  }

  const liveDesign = useMemo(
    () => (activeSection ? applyDraftPreview(proposal, draftPatch) : proposal),
    [activeSection, draftPatch, proposal],
  )
  const headingFont = fontDisplayName('font.heading', proposal.theme, proposal.brandAssets, text.defaultFont)
  const componentCount = Object.keys(proposal.profile?.components ?? {}).length
  const visualCount = Object.values(proposal.profile?.visual ?? {}).filter(Boolean).length
  const layoutCount = proposal.profile?.layouts.length ?? 0

  const kept = text.keptFrom(proposal.from.name)
  const sourceWords = useMemo(() => new Map(Object.entries(proposal.sources)), [proposal.sources])
  const conflicted = useMemo(() => new Set(proposal.conflicts.map(conflict => conflict.subject)), [proposal.conflicts])
  const fromText = useCallback(
    (role: string) => {
      if (proposal.review?.edited?.includes(role)) return designReviewText.edited
      const source = sourceWords.get(role)
      if (source === 'inferred') return designReviewText.suggested
      if (source === 'kept') return kept
      const file = source === 'file' ? new Map(Object.entries(proposal.fileSources)).get(role) : undefined
      return file ? text.fromFile(file.file, file.location) : text.yourRules
    },
    [kept, proposal.fileSources, proposal.review?.edited, sourceWords],
  )
  const stageSourceOf = useCallback(
    (role: 'color.accent' | 'color.accent2' | 'color.accent3' | 'color.text' | 'color.background') =>
      proposal.sources[role] === 'kept' ? text.originalColor : fromText(role),
    [fromText, proposal.sources],
  )

  const sectionRows: readonly {
    readonly id: EditorSection
    readonly label: string
    readonly icon: typeof Palette
    readonly value: React.ReactNode
  }[] = [
    {
      id: 'colors',
      label: designReviewText.sections.colors,
      icon: Palette,
      value: <Swatches theme={proposal.theme} />,
    },
    { id: 'typography', label: designReviewText.sections.typography, icon: Type, value: headingFont },
    {
      id: 'layout',
      label: designReviewText.sections.layout,
      icon: LayoutGrid,
      value:
        layoutCount > 0
          ? `${spacingLabel(proposal.theme['space.unit'])} · ${layoutCount}`
          : spacingLabel(proposal.theme['space.unit']),
    },
    {
      id: 'components',
      label: designReviewText.sections.components,
      icon: Layers,
      value:
        componentCount > 0
          ? Object.keys(proposal.profile?.components ?? {}).join(', ')
          : proposal.frame.length > 0
            ? text.frameTitle
            : designReviewText.standardSummary,
    },
    {
      id: 'visual',
      label: designReviewText.sections.visual,
      icon: Image,
      value: visualCount > 0 ? `${visualCount}` : designReviewText.standardSummary,
    },
    {
      id: 'logo',
      label: designReviewText.sections.logo,
      icon: Flag,
      value: logo ? logo.name : designReviewText.noLogo,
    },
    {
      id: 'rules',
      label: designReviewText.sections.rules,
      icon: AlignLeft,
      value: designReviewText.rulesCount(proposal.rules.length),
    },
  ]

  return (
    <>
      <div className="flex min-h-0 flex-1 flex-col overflow-y-auto @3xl/studio:grid @3xl/studio:grid-cols-[minmax(310px,372px)_minmax(0,1fr)] @3xl/studio:overflow-hidden">
        <section className="order-2 min-w-0 border-t border-border bg-card px-5 py-6 @3xl/studio:order-1 @3xl/studio:h-full @3xl/studio:overflow-y-auto @3xl/studio:border-t-0 @3xl/studio:border-r">
          {activeSection ? (
            <SectionEditor
              key={`${props.requestId}-${activeSection}`}
              section={activeSection}
              proposal={proposal}
              live={liveDesign}
              source={props.source}
              draft={draftPatch}
              busy={removing}
              refusal={refusal}
              choice={props.choice}
              onChoosePlacement={props.onChoose}
              onDraftChange={setDraftPatch}
              onApply={patch =>
                change.mutate(patch, {
                  onSuccess: () => {
                    setDraftPatch({})
                    setActiveSection(null)
                  },
                })
              }
              onDiscard={discardSection}
              onRemoveAsset={assetId => remove.mutate(assetId)}
              onRemoveFrame={() => removeFrame.mutate()}
              onRemoveSlideLayout={() => removeSlideLayout.mutate()}
              onExcludeLayout={id => exclude.mutate(id)}
              onChangeRule={changeRule => change.mutate({ changeRule })}
            />
          ) : (
            <div className="grid min-w-0 gap-4">
              <div className="grid gap-1">
                <small className="text-xs font-medium text-muted-foreground">{designReviewText.direction}</small>
                <h1 className="m-0 text-xl font-semibold tracking-tight wrap-anywhere">
                  {proposal.review?.direction || text.reviewTitle}
                </h1>
                <p className="m-0 text-sm leading-relaxed text-muted-foreground">
                  {themeDescription(proposal.theme, proposal.brandAssets, text.defaultFont)}
                </p>
              </div>

              {props.request && (
                <div className="grid gap-1 rounded-xl bg-muted/60 px-3.5 py-2.5 text-sm">
                  <span className="text-xs font-semibold text-muted-foreground">{text.draftLabel}</span>
                  <p className="m-0 max-h-24 overflow-auto leading-relaxed wrap-anywhere whitespace-pre-wrap">
                    {props.request}
                  </p>
                </div>
              )}

              {props.revision && (
                <div className="grid gap-1 rounded-xl bg-muted/60 px-3.5 py-2.5 text-sm">
                  <span className="text-xs font-semibold text-muted-foreground">{text.latestChange}</span>
                  <p className="m-0 max-h-24 overflow-auto wrap-anywhere whitespace-pre-wrap">{props.revision}</p>
                </div>
              )}

              {proposal.conflicts.map(conflict => (
                <div
                  key={conflict.subject}
                  className="grid gap-2.5 rounded-xl border border-destructive/40 bg-muted/60 p-3.5"
                >
                  <div className="flex items-start gap-2.5">
                    <TriangleAlert
                      size={16}
                      strokeWidth={1.75}
                      aria-hidden
                      className="mt-0.5 shrink-0 text-destructive"
                    />
                    <p role="alert" className="m-0 flex-1 text-sm">
                      {themeName(conflict.subject) === conflict.subject
                        ? text.conflict(conflict.subject, conflict.values)
                        : designReviewText.changeChoice(themeName(conflict.subject), conflict.values)}
                    </p>
                  </div>
                  <div className="flex flex-wrap gap-2">
                    {conflictOptions(conflict).map(option => (
                      <Button
                        key={option.value}
                        type="button"
                        disabled={removing}
                        onClick={() => change.mutate(option.patch)}
                      >
                        {conflict.subject.startsWith('color.') && (
                          <span
                            aria-hidden
                            className="size-3 shrink-0 rounded-full border border-border"
                            style={{ backgroundColor: option.value }}
                          />
                        )}
                        {text.optionLabel(PIXEL_ROLES.has(conflict.subject) ? `${option.value} px` : option.value)}
                      </Button>
                    ))}
                    <Button type="button" variant="ghost" onClick={props.onAnswer}>
                      {text.answer}
                    </Button>
                  </div>
                </div>
              ))}

              <ReviewNotices
                proposal={proposal}
                busy={removing}
                input={props.input}
                onInput={props.onInput}
                onKeepBase={() => change.mutate({ keepBase: true })}
                onAdjustColors={() => openSection('colors')}
              />

              {logo && (
                <LogoPlacementFields
                  source={props.source}
                  placement={logo.placement}
                  choice={props.choice}
                  onChoose={props.onChoose}
                />
              )}

              <div className="-mx-1.5 divide-y divide-border border-y border-border">
                {sectionRows.map(row => {
                  const Icon = row.icon
                  return (
                    <Button
                      key={row.id}
                      type="button"
                      variant="ghost"
                      disabled={removing}
                      className="min-h-12 w-full justify-start gap-3 rounded-none px-1.5 py-3 text-left font-normal"
                      onClick={() => openSection(row.id)}
                    >
                      <Icon size={17} strokeWidth={1.75} aria-hidden className="shrink-0 text-muted-foreground" />
                      <strong className="flex-1 text-sm font-medium text-foreground">{row.label}</strong>
                      <span className="max-w-[44%] truncate text-right text-xs text-muted-foreground">{row.value}</span>
                      <ChevronRight
                        size={15}
                        strokeWidth={1.75}
                        aria-hidden
                        className="shrink-0 text-muted-foreground"
                      />
                    </Button>
                  )
                })}
              </div>

              {!!proposal.readFiles?.length && (
                <section className="grid gap-1.5 text-sm">
                  <h3 className="m-0 text-xs font-semibold text-muted-foreground">{text.readFiles}</h3>
                  <ul className="m-0 grid list-none gap-1 p-0 wrap-anywhere">
                    {proposal.readFiles.map((item, at) => (
                      <li key={at}>{text.readFile(item.file, item.kind)}</li>
                    ))}
                  </ul>
                </section>
              )}

              {proposal.rules.length > 0 && (
                <section className="grid gap-1.5 text-sm">
                  <h3 className="m-0 text-xs font-semibold text-muted-foreground">{text.rulesInWords}</h3>
                  <ul className="m-0 grid list-none gap-2 p-0">
                    {proposal.rules.map((rule, index) => (
                      <RuleRow
                        key={`${index}-${rule}`}
                        rule={rule}
                        kind={proposal.profile?.ruleKinds[index]}
                        from={proposal.ruleSources[index] ?? null}
                        above={proposal.linesAbove?.[index] ?? null}
                        isInherited={!!proposal.review?.inheritedRules.includes(index)}
                        onChange={changeRule => change.mutate({ changeRule })}
                        busy={removing}
                      />
                    ))}
                  </ul>
                </section>
              )}

              {proposal.brandAssets.length > 0 && (
                <section className="grid gap-1.5 text-sm">
                  <h3 className="m-0 text-xs font-semibold text-muted-foreground">{text.assetsTitle}</h3>
                  <ul className="m-0 grid list-none gap-1.5 p-0">
                    {proposal.brandAssets.map(asset => (
                      <li key={asset.id} className="flex min-h-7 items-center gap-1.5">
                        <span className="min-w-0 flex-1 truncate">
                          {text.assetLine(
                            asset.kind === 'logo'
                              ? text.logoRole
                              : asset.role === 'font.heading'
                                ? text.headingFontRole
                                : text.bodyFontRole,
                            asset.name,
                          )}
                        </span>
                        <Button
                          type="button"
                          variant="ghost"
                          size="compact"
                          aria-label={text.removeAsset(asset.name)}
                          title={text.removeAsset(asset.name)}
                          disabled={removing}
                          onClick={() => remove.mutate(asset.id)}
                        >
                          <X size={14} strokeWidth={1.75} aria-hidden />
                        </Button>
                      </li>
                    ))}
                  </ul>
                </section>
              )}

              {proposal.frame.length > 0 && (
                <section className="grid gap-1.5 text-sm">
                  <h3 className="m-0 text-xs font-semibold text-muted-foreground">{text.frameTitle}</h3>
                  <p className="m-0 flex min-h-7 items-center gap-1.5">
                    <span className="min-w-0 flex-1 truncate">
                      {proposal.frameFile
                        ? text.frameFromFile(
                            proposal.frame.length,
                            proposal.frameFile.file,
                            proposal.frameFile.location,
                          )
                        : text.frameKept(proposal.frame.length, proposal.from.name)}
                    </span>
                    <Button
                      type="button"
                      variant="ghost"
                      size="compact"
                      aria-label={text.removeFrame}
                      title={text.removeFrame}
                      disabled={removing}
                      onClick={() => removeFrame.mutate()}
                    >
                      <X size={14} strokeWidth={1.75} aria-hidden />
                    </Button>
                  </p>
                </section>
              )}

              {proposal.slideLayout && (
                <section className="grid gap-1.5 text-sm">
                  <h3 className="m-0 text-xs font-semibold text-muted-foreground">{text.slideLayoutTitle}</h3>
                  <p className="m-0 flex min-h-7 items-center gap-1.5">
                    <span className="min-w-0 flex-1 truncate">
                      {proposal.slideLayoutFrom === 'file' && proposal.slideLayoutFile
                        ? text.slideLayoutFromFile(proposal.slideLayoutFile.file, proposal.slideLayoutFile.location)
                        : text.slideLayoutKept(proposal.from.name)}
                    </span>
                    <Button
                      type="button"
                      variant="ghost"
                      size="compact"
                      aria-label={text.removeSlideLayout}
                      title={text.removeSlideLayout}
                      disabled={removing}
                      onClick={() => removeSlideLayout.mutate()}
                    >
                      <X size={14} strokeWidth={1.75} aria-hidden />
                    </Button>
                  </p>
                  <ul className="m-0 grid list-none gap-1 p-0 text-xs text-muted-foreground">
                    {proposal.slideLayout.margin !== undefined && (
                      <li>{text.marginLine(proposal.slideLayout.margin)}</li>
                    )}
                    {proposal.slideLayout.titleAlign && <li>{text.titleAlignLine(proposal.slideLayout.titleAlign)}</li>}
                    {(
                      [
                        ['cover', text.coverLine],
                        ['section', text.sectionLine],
                      ] as const
                    ).map(([kind, label]) => {
                      const style = proposal.slideLayout?.[kind]
                      return (
                        style && (
                          <li key={kind} className="flex items-center gap-1.5">
                            <span>{label}</span>
                            {[style.background, style.text].map((colour, at) => (
                              <span
                                key={at}
                                aria-hidden
                                className="size-3 shrink-0 rounded-full border border-border"
                                style={{ backgroundColor: colour }}
                              />
                            ))}
                          </li>
                        )
                      )
                    })}
                    {proposal.slideLayout.chrome?.map(item => (
                      <li key={item.role}>{text.chromeLine(item.role, item.corner)}</li>
                    ))}
                  </ul>
                </section>
              )}

              {proposal.notUsed.length > 0 && (
                <Button
                  type="button"
                  variant="ghost"
                  className="h-auto min-h-9 w-full justify-start px-1.5 py-1.5 text-left font-normal whitespace-normal"
                  onClick={showUnused}
                >
                  {text.unusedParts(proposal.notUsed.length)}
                </Button>
              )}

              <details
                open={detailsOpen}
                onToggle={event => setDetailsOpen(event.currentTarget.open)}
                className="min-w-0 pt-1 text-sm"
              >
                <summary className="flex cursor-pointer items-center gap-2 font-medium">
                  <span>{designReviewText.details}</span>
                </summary>
                <div className="mt-3.5 grid min-w-0 gap-4">
                  {proposal.review && (
                    <dl className="m-0 grid gap-1.5">
                      {(['purpose', 'audience'] as const).map(
                        key =>
                          proposal.review?.[key] && (
                            <div key={key} className="flex flex-wrap gap-2">
                              <dt className="text-muted-foreground">{designReviewText[key]}</dt>
                              <dd className="m-0 wrap-anywhere">{proposal.review[key]}</dd>
                            </div>
                          ),
                      )}
                      {!!proposal.review.references?.length && (
                        <div>
                          <dt className="text-muted-foreground">{designReviewText.references}</dt>
                          <dd className="m-0 wrap-anywhere">{proposal.review.references.join(', ')}</dd>
                        </div>
                      )}
                    </dl>
                  )}

                  {!!proposal.review?.layoutCoverage?.length && (
                    <section className="grid gap-1.5">
                      <h3 id={coverageTitle} className="m-0 text-xs font-semibold">
                        {designReviewText.sampleLayouts}
                      </h3>
                      <ul
                        aria-labelledby={coverageTitle}
                        className="m-0 grid list-none gap-1 p-0 text-xs wrap-anywhere"
                      >
                        {proposal.review.layoutCoverage.map(row => (
                          <li key={[row.sample, row.unit, row.index, row.target].join('-')}>
                            {designReviewText.coverageLine(row)}
                          </li>
                        ))}
                      </ul>
                    </section>
                  )}

                  {proposal.profile && (
                    <ProfileDetails
                      profile={proposal.profile}
                      onExclude={id => exclude.mutate(id)}
                      removing={removing}
                    />
                  )}

                  <div className={cn(panel, 'overflow-x-auto px-3 py-2')}>
                    <table className="w-full border-collapse text-left text-xs">
                      <caption className="pb-2 text-left font-semibold text-muted-foreground">
                        <span className="inline-flex items-center gap-1.5">
                          {text.themeValues}
                          <InfoTip text={text.missedNote} />
                        </span>
                      </caption>
                      <thead>
                        <tr className="text-muted-foreground">
                          <th className="h-7 pr-2 font-normal">{text.role}</th>
                          <th className="h-7 pr-2 font-normal">{text.value}</th>
                          <th className="h-7 font-normal">{text.from}</th>
                        </tr>
                      </thead>
                      <tbody>
                        {Object.entries(proposal.theme).map(([role, value]) => {
                          const shown = PIXEL_ROLES.has(role) ? `${value} px` : String(value)
                          return (
                            <tr
                              key={role}
                              className={cn('border-t border-border', conflicted.has(role) && 'bg-destructive/10')}
                            >
                              <td className="py-1.5 pr-2" title={role}>
                                {themeName(role)}
                              </td>
                              <td className="py-1.5 pr-2">
                                <span className="flex items-center gap-1.5">
                                  {typeof value === 'string' && value.startsWith('#') && (
                                    <span
                                      aria-hidden
                                      className="size-3 shrink-0 rounded-full border border-border"
                                      style={{ backgroundColor: value }}
                                    />
                                  )}
                                  <span>{shown}</span>
                                </span>
                              </td>
                              <td className={cn('py-1.5', sourceWords.get(role) === 'kept' && 'text-muted-foreground')}>
                                {fromText(role)}
                              </td>
                            </tr>
                          )
                        })}
                      </tbody>
                    </table>
                  </div>

                  {proposal.notUsed.length > 0 && (
                    <section ref={unusedList} className="grid scroll-mt-4 gap-1.5">
                      <h3 className="m-0 text-xs font-semibold text-muted-foreground">{text.notUsed}</h3>
                      <ul className="m-0 grid list-none gap-1 p-0 text-xs text-muted-foreground wrap-anywhere">
                        {proposal.notUsed.map(item =>
                          item.kind === 'font' ? (
                            <li key={item.role + item.value}>{text.notUsedFont(item.role, item.value)}</li>
                          ) : (
                            <li key={item.text + item.reason}>
                              {text.notUsedOther(item.text, item.reason, item.from)}
                            </li>
                          ),
                        )}
                      </ul>
                    </section>
                  )}
                </div>
              </details>
            </div>
          )}
        </section>

        <section className="order-1 min-w-0 px-5 py-5 @3xl/studio:order-2 @3xl/studio:grid @3xl/studio:h-full @3xl/studio:content-center-safe @3xl/studio:overflow-y-auto @3xl/studio:px-8 @3xl/studio:py-6">
          <div className="mx-auto grid w-full max-w-[960px] gap-3">
            <DesignStage
              design={liveDesign}
              label={activeSection ? text.editingPreview : text.draftPreview}
              startingStyle={activeSection ? undefined : props.startingStyle}
              showLogoSlots={!!logo}
              sourceOf={stageSourceOf}
            />
            <RefineBar
              proposal={proposal}
              busy={removing}
              editing={activeSection !== null}
              input={props.input}
              onInput={props.onInput}
              onRefine={props.onRefine}
            />
          </div>
        </section>
      </div>

      <SetupToolbar
        title={text.reviewTitle}
        step={1}
        lead={
          <Button type="button" variant="ghost" disabled={removing} onClick={props.onAnswer}>
            <ArrowLeft size={15} strokeWidth={1.75} aria-hidden />
            {text.backToRequest}
          </Button>
        }
        alert={activeSection ? undefined : (refusal ?? props.revisionAlert)}
        notice={[props.revisionNotice, open].filter(Boolean).join(' ') || undefined}
      >
        <Button
          type="button"
          variant="primary"
          disabled={blocked || removing || (!!logo && !logo.placement) || activeSection !== null}
          onClick={props.onContinue}
        >
          {text.continueToSave}
          <ArrowRight aria-hidden size={15} />
        </Button>
      </SetupToolbar>
    </>
  )
}
