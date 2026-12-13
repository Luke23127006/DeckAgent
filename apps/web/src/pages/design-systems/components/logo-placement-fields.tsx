import type { DesignSystemProposal, LogoCorner, LogoPlacement, LogoSize } from '@deckagent/host-contracts'
import { useId } from 'react'
import { cn } from '../../../components/ui/cn.ts'
import { designSystemSetupText as text } from '../../../text.ts'
import { InfoTip } from '../info-tip.tsx'
import { field, panel } from './setup-classes.ts'

/** The corner and the size of the logo that the user chose in the review. */
export type PlacementChoice = { readonly corner?: LogoCorner | undefined; readonly size?: LogoSize | undefined }

/** The placement of the logo: the choice of the user, else the placement of the proposal (FR-099.h). */
export function chosenPlacement(proposal: DesignSystemProposal, choice: PlacementChoice): LogoPlacement | null {
  const logo = proposal.brandAssets.find(asset => asset.kind === 'logo')
  if (!logo) return null
  const corner = choice.corner ?? logo.placement?.corner
  const size = choice.size ?? logo.placement?.size
  return corner && size ? { corner, size } : null
}

/** The proposal with the placement that the user sees on the sample slide. */
export function withPlacement(proposal: DesignSystemProposal, placement: LogoPlacement | null): DesignSystemProposal {
  return {
    ...proposal,
    brandAssets: proposal.brandAssets.map(asset => {
      if (asset.kind !== 'logo') return asset
      const bare = { id: asset.id, kind: asset.kind, name: asset.name, mediaType: asset.mediaType, role: asset.role }
      return placement ? { ...bare, placement } : bare
    }),
  }
}

const corners = ['top-left', 'top-right', 'bottom-left', 'bottom-right'] as const
const sizes = ['small', 'medium', 'large'] as const

/** The corner and the size of the logo on the slides. The user chooses them when no rule gives them (FR-099.h). */
export function LogoPlacementFields(props: {
  readonly source: DesignSystemProposal
  readonly placement: LogoPlacement | undefined
  readonly choice: PlacementChoice
  readonly onChoose: (choice: PlacementChoice) => void
}) {
  const id = useId()
  const { source } = props
  const corner = props.choice.corner ?? source.brandAssets.find(asset => asset.kind === 'logo')?.placement?.corner
  const size = props.choice.size ?? source.brandAssets.find(asset => asset.kind === 'logo')?.placement?.size
  const fromText = !props.placement
    ? text.placementNeeded
    : props.choice.corner || props.choice.size
      ? text.placementChosen
      : source.logoPlacementFrom === 'kept'
        ? text.keptFrom(source.from.name)
        : source.logoPlacementFrom === 'file' && source.logoPlacementFile
          ? text.fromFile(source.logoPlacementFile.file, source.logoPlacementFile.location)
          : text.placementFromRules
  return (
    <section className={cn(panel, 'grid gap-3 p-4')}>
      <div className="grid min-w-0 gap-3">
        <div className="flex items-center gap-2">
          <h3 className="m-0 text-(length:--t-sm) font-semibold">{text.logoPlacementTitle}</h3>
          <InfoTip text={text.logoPlacementNote} />
        </div>
        <div className="flex flex-wrap gap-3">
          <div className="grid min-w-40 gap-1">
            <label htmlFor={`${id}-corner`} className="text-xs font-medium">
              {text.logoCornerLabel}
            </label>
            <select
              id={`${id}-corner`}
              className={field}
              value={corner ?? ''}
              onChange={event => props.onChoose({ corner: corners.find(item => item === event.target.value) })}
            >
              {!corner && <option value="">{text.choosePlacement}</option>}
              {corners.map(item => (
                <option key={item} value={item}>
                  {text.logoCorners[item]}
                </option>
              ))}
            </select>
          </div>
          <div className="grid min-w-32 gap-1">
            <label htmlFor={`${id}-size`} className="text-xs font-medium">
              {text.logoSizeLabel}
            </label>
            <select
              id={`${id}-size`}
              className={field}
              value={size ?? ''}
              onChange={event => props.onChoose({ size: sizes.find(item => item === event.target.value) })}
            >
              {!size && <option value="">{text.choosePlacement}</option>}
              {sizes.map(item => (
                <option key={item} value={item}>
                  {text.logoSizes[item]}
                </option>
              ))}
            </select>
          </div>
        </div>
        <p className={cn('m-0 text-xs', props.placement ? 'text-(--mut)' : 'text-(--err)')}>{fromText}</p>
      </div>
    </section>
  )
}
