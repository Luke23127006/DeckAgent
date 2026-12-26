import type { DesignSystemProposal } from '@deckagent/host-contracts'
import { X } from 'lucide-react'
import { useId, type ReactNode } from 'react'
import { DesignWorkspace } from './design-workspace.tsx'
import { Button } from '../../../components/ui/button.tsx'
import { cn } from '../../../components/ui/cn.ts'
import { designReviewText, themeName } from '../../../text.ts'
import { ProfileDetails } from './profile-details.tsx'
import { designSystemSetupText as text } from '../../../text.ts'
import { InfoTip } from '../info-tip.tsx'
import { RuleRow, type RuleChange } from './rule-row.tsx'
import { panel } from './setup-classes.ts'

const pixelRoles = new Set(['type.display', 'type.heading', 'type.body', 'type.caption', 'space.unit'])

/** The proposal as the user checks it: the sample slide, the rules and the theme values with their source. */
export function ProposalBody(props: {
  readonly proposal: DesignSystemProposal
  readonly logoFields?: ReactNode
  readonly actions?: ReactNode
  readonly naming?: ReactNode
  readonly onRemove?: (assetId: string) => void
  readonly onExclude?: (id: string) => void
  readonly onRemoveFrame?: () => void
  readonly onRemoveSlideLayout?: () => void
  readonly onChangeRule?: (change: RuleChange) => void
  readonly removing?: boolean
}) {
  const { proposal } = props
  const { review } = proposal
  const coverageTitle = useId()
  const kept = text.keptFrom(proposal.from.name)
  const words = new Map(Object.entries(proposal.sources))
  const conflicted = new Set(proposal.conflicts.map(conflict => conflict.subject))
  const fromText = (role: string) => {
    if (proposal.review?.edited?.includes(role)) return designReviewText.edited
    if (proposal.review?.inferred?.some(key => key === role)) return designReviewText.suggested
    const source = words.get(role)
    if (source === 'kept') return kept
    const file = source === 'file' ? new Map(Object.entries(proposal.fileSources)).get(role) : undefined
    return file ? text.fromFile(file.file, file.location) : text.yourRules
  }
  return (
    <div className="grid min-w-0 gap-5">
      <DesignWorkspace
        design={proposal}
        label={props.actions || props.naming ? text.draftPreview : text.savedPreview}
        logoFields={props.logoFields}
        previewFirst={!!props.actions}
      >
        {props.naming}
        {props.actions}
        {proposal.review?.direction && (
          <p className="m-0 border-t border-(--line) pt-3 text-sm wrap-anywhere">
            <span className="mr-2 font-medium">{designReviewText.direction}</span>
            {proposal.review.direction}
          </p>
        )}
        {!!proposal.profile?.layouts.length && (
          <p className="m-0 border-t border-(--line) pt-3 text-sm wrap-anywhere">
            <span className="mr-2 font-medium">{designReviewText.layoutSummary}</span>
            {proposal.profile.layouts.map(item => designReviewText.layoutName(item.id)).join(' · ')}
          </p>
        )}
        {!props.naming && !!proposal.readFiles?.length && (
          <section className="grid gap-1.5">
            <h3 className="m-0 text-(length:--t-sm) font-semibold text-(--mut)">{text.readFiles}</h3>
            <ul className="m-0 grid list-none gap-1 p-0 text-(length:--t-sm) wrap-anywhere">
              {proposal.readFiles.map((item, at) => (
                <li key={at}>{text.readFile(item.file, item.kind)}</li>
              ))}
            </ul>
          </section>
        )}
        {!props.naming && proposal.rules.length > 0 && (
          <section className="grid gap-1.5">
            <h3 className="m-0 text-(length:--t-sm) font-semibold text-(--mut)">{text.rulesInWords}</h3>
            <ul className="m-0 grid list-none gap-1.5 p-0 text-(length:--t-sm)">
              {proposal.rules.map((rule, index) => (
                <RuleRow
                  key={`${index}-${rule}`}
                  rule={rule}
                  kind={proposal.profile?.ruleKinds[index]}
                  from={proposal.ruleSources[index] ?? null}
                  above={proposal.linesAbove?.[index] ?? null}
                  isInherited={!!proposal.review?.inheritedRules.includes(index)}
                  onChange={props.onChangeRule}
                  busy={!!props.removing}
                />
              ))}
            </ul>
          </section>
        )}
        {proposal.brandAssets.length > 0 && (
          <section className="grid gap-1.5">
            <h3 className="m-0 text-(length:--t-sm) font-semibold text-(--mut)">{text.assetsTitle}</h3>
            <ul className="m-0 grid list-none gap-1.5 p-0 text-(length:--t-sm)">
              {proposal.brandAssets.map(asset => (
                <li key={asset.id} className="flex min-h-6 items-center gap-1">
                  <span className="min-w-0 truncate">
                    {text.assetLine(
                      asset.kind === 'logo'
                        ? text.logoRole
                        : asset.role === 'font.heading'
                          ? text.headingFontRole
                          : text.bodyFontRole,
                      asset.name,
                    )}
                  </span>
                  {props.onRemove && (
                    <Button
                      type="button"
                      variant="ghost"
                      size="compact"
                      aria-label={text.removeAsset(asset.name)}
                      title={text.removeAsset(asset.name)}
                      disabled={props.removing}
                      onClick={() => props.onRemove?.(asset.id)}
                    >
                      <X size={14} strokeWidth={1.75} aria-hidden />
                    </Button>
                  )}
                </li>
              ))}
            </ul>
          </section>
        )}
        {proposal.frame.length > 0 && (
          <section className="grid gap-1.5">
            <h3 className="m-0 text-(length:--t-sm) font-semibold text-(--mut)">{text.frameTitle}</h3>
            <p className="m-0 flex min-h-6 items-center gap-1 text-(length:--t-sm)">
              <span className="min-w-0 truncate">
                {proposal.frameFile
                  ? text.frameFromFile(proposal.frame.length, proposal.frameFile.file, proposal.frameFile.location)
                  : text.frameKept(proposal.frame.length, proposal.from.name)}
              </span>
              {props.onRemoveFrame && (
                <Button
                  type="button"
                  variant="ghost"
                  size="compact"
                  aria-label={text.removeFrame}
                  title={text.removeFrame}
                  disabled={props.removing}
                  onClick={props.onRemoveFrame}
                >
                  <X size={14} strokeWidth={1.75} aria-hidden />
                </Button>
              )}
            </p>
          </section>
        )}
        {proposal.slideLayout && (
          <section className="grid gap-1.5">
            <h3 className="m-0 text-(length:--t-sm) font-semibold text-(--mut)">{text.slideLayoutTitle}</h3>
            <p className="m-0 flex min-h-6 items-center gap-1 text-(length:--t-sm)">
              <span className="min-w-0 truncate">
                {proposal.slideLayoutFrom === 'file' && proposal.slideLayoutFile
                  ? text.slideLayoutFromFile(proposal.slideLayoutFile.file, proposal.slideLayoutFile.location)
                  : text.slideLayoutKept(proposal.from.name)}
              </span>
              {props.onRemoveSlideLayout && (
                <Button
                  type="button"
                  variant="ghost"
                  size="compact"
                  aria-label={text.removeSlideLayout}
                  title={text.removeSlideLayout}
                  disabled={props.removing}
                  onClick={props.onRemoveSlideLayout}
                >
                  <X size={14} strokeWidth={1.75} aria-hidden />
                </Button>
              )}
            </p>
            <ul className="m-0 grid list-none gap-1 p-0 text-(length:--t-sm)">
              {proposal.slideLayout.margin !== undefined && <li>{text.marginLine(proposal.slideLayout.margin)}</li>}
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
                          className="size-3 shrink-0 rounded-full border border-(--line)"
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
      </DesignWorkspace>
      <details className="min-w-0 border-t border-(--line) pt-3">
        <summary className="cursor-pointer text-(length:--t-sm) font-medium">{designReviewText.details}</summary>
        <div
          className={cn(
            'mt-4 grid min-w-0 items-start gap-6',
            (props.naming || proposal.profile) && '@3xl/studio:grid-cols-[minmax(0,320px)_minmax(0,1fr)]',
          )}
        >
          <div className="grid min-w-0 gap-4">
            {review && (
              <dl className="m-0 grid gap-1">
                {(['purpose', 'audience'] as const).map(
                  key =>
                    review[key] && (
                      <div key={key} className="flex flex-wrap gap-2">
                        <dt className="text-(--mut)">{designReviewText[key]}</dt>
                        <dd className="m-0 break-words">{review[key]}</dd>
                      </div>
                    ),
                )}
                {!!review.references?.length && (
                  <div>
                    <dt className="text-(--mut)">{designReviewText.references}</dt>
                    <dd className="m-0 break-words">{review.references.join(', ')}</dd>
                  </div>
                )}
              </dl>
            )}
            {!!review?.layoutCoverage?.length && (
              <section className="grid gap-1.5">
                <h3 id={coverageTitle} className="m-0 text-(length:--t-sm) font-semibold">
                  {designReviewText.sampleLayouts}
                </h3>
                <ul
                  aria-labelledby={coverageTitle}
                  className="m-0 grid list-none gap-1 p-0 text-(length:--t-sm) wrap-anywhere"
                >
                  {review.layoutCoverage.map(row => (
                    <li key={[row.sample, row.unit, row.index, row.target].join('-')}>
                      {designReviewText.coverageLine(row)}
                    </li>
                  ))}
                </ul>
              </section>
            )}
            {proposal.profile && (
              <ProfileDetails profile={proposal.profile} onExclude={props.onExclude} removing={props.removing} />
            )}
            {props.naming && proposal.rules.length > 0 && (
              <section>
                <h3 className="m-0 text-(length:--t-sm) font-semibold">{text.rulesInWords}</h3>
                <ul className="m-0 pl-4 text-(length:--t-sm)">
                  {proposal.rules.map((rule, i) => (
                    <li key={i}>{rule}</li>
                  ))}
                </ul>
              </section>
            )}
          </div>
          <section className="grid min-w-0 gap-1.5">
            <div className={cn(panel, 'overflow-x-auto px-3.5 py-1')}>
              <table className="w-full border-collapse text-left text-(length:--t-sm)">
                <caption className="pb-2 text-left font-semibold text-(--mut)">
                  <span className="inline-flex items-center gap-1.5">
                    {text.themeValues}
                    <InfoTip text={text.missedNote} />
                  </span>
                </caption>
                <thead>
                  <tr className="text-xs text-(--mut)">
                    <th className="h-7 pr-3 font-normal">{text.role}</th>
                    <th className="h-7 pr-3 font-normal">{text.value}</th>
                    <th className="h-7 font-normal">{text.from}</th>
                  </tr>
                </thead>
                <tbody>
                  {Object.entries(proposal.theme).map(([role, value]) => {
                    const shown = pixelRoles.has(role) ? `${value} px` : String(value)
                    return (
                      <tr
                        key={role}
                        className={cn('border-t border-(--line)', conflicted.has(role) && 'bg-(--err)/10')}
                      >
                        <td className="h-7 pr-3" title={role}>
                          {themeName(role)}
                        </td>
                        <td className="h-7 pr-3">
                          <span className="flex items-center gap-1.5">
                            {typeof value === 'string' && value.startsWith('#') && (
                              <span
                                aria-hidden
                                className="size-3.5 shrink-0 rounded-full border border-(--line)"
                                style={{ backgroundColor: value }}
                              />
                            )}
                            <span>{shown}</span>
                          </span>
                        </td>
                        <td className={cn('h-7', words.get(role) === 'kept' && 'text-(--mut)')}>{fromText(role)}</td>
                      </tr>
                    )
                  })}
                </tbody>
              </table>
            </div>
          </section>
        </div>
      </details>
      {!props.naming && proposal.notUsed.length > 0 && (
        <section className="grid gap-1.5">
          <h3 className="m-0 text-(length:--t-sm) font-semibold text-(--mut)">{text.notUsed}</h3>
          <ul className="m-0 grid list-none gap-1 p-0 text-(length:--t-sm) text-(--mut)">
            {proposal.notUsed.map(item =>
              item.kind === 'font' ? (
                <li key={item.role + item.value}>{text.notUsedFont(item.role, item.value)}</li>
              ) : (
                <li key={item.text + item.reason}>{text.notUsedOther(item.text, item.reason, item.from)}</li>
              ),
            )}
          </ul>
        </section>
      )}
    </div>
  )
}
