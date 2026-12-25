import type { DesignSystemProposal, DesignSystemView, LogoPlacement } from '@deckagent/host-contracts'
import { ArrowLeft } from 'lucide-react'
import { useId } from 'react'
import { Button } from '../../../components/ui/button.tsx'
import { cn } from '../../../components/ui/cn.ts'
import {
  designSystemName,
  designSystemsError,
  nameTakenBy,
  useSaveDesignSystem,
} from '../../../hooks/use-design-systems.ts'
import { designReviewText, designSystemSetupText as text, errorText } from '../../../text.ts'
import { ProposalBody } from './proposal-body.tsx'
import { field } from './setup-classes.ts'
import { SetupToolbar } from './setup-toolbar.tsx'

export function SaveStep(props: {
  readonly name: string
  readonly onName: (name: string) => void
  readonly requestId: string
  readonly proposal: DesignSystemProposal
  readonly logoPlacement: LogoPlacement | null
  readonly designSystems: readonly DesignSystemView[]
  readonly listVersion: number
  readonly onBack: () => void
  readonly onDone: () => void
}) {
  const { proposal } = props
  const id = useId()
  const { name, onName } = props
  const save = useSaveDesignSystem()
  const target = proposal.target
  const takenBy = nameTakenBy(save.error)
  const failure = save.error
    ? takenBy === undefined
      ? errorText[designSystemsError(save.error)]
      : text.nameTaken(designSystemName(takenBy, props.designSystems))
    : undefined
  return (
    <>
      <section className="grid gap-4">
        {failure && (
          <p role="alert" className="m-0 text-(length:--t-sm) text-(--err)">
            {failure}
          </p>
        )}
        <ProposalBody
          proposal={proposal}
          naming={
            target ? (
              <p className="m-0 text-(length:--t-sm)">{text.keepsName(target.name, target.version + 1)}</p>
            ) : (
              <div className="grid min-w-0 gap-2">
                <label htmlFor={`${id}-name`} className="text-base font-semibold">
                  {text.name}
                </label>
                <input
                  id={`${id}-name`}
                  type="text"
                  className={cn(field, 'py-3 text-base shadow-lift')}
                  placeholder={text.namePlaceholder}
                  aria-describedby={`${id}-hint`}
                  value={name}
                  onChange={event => onName(event.target.value)}
                />
                <p id={`${id}-hint`} className="m-0 text-(length:--t-sm) text-(--mut)">
                  {designReviewText.nameDesign}
                </p>
              </div>
            )
          }
        />
      </section>
      <SetupToolbar
        title={target ? text.newVersion : text.saveTitle}
        lead={
          <Button type="button" onClick={props.onBack} disabled={save.isPending}>
            <ArrowLeft size={14} strokeWidth={1.75} aria-hidden />
            {text.reviewBack}
          </Button>
        }
      >
        <Button
          type="button"
          variant="primary"
          disabled={(!target && !name.trim()) || save.isPending}
          onClick={() =>
            save.mutate(
              {
                requestId: props.requestId,
                name: target ? null : name,
                expectedVersion: props.listVersion,
                ...(proposal.brandAssets.some(asset => asset.kind === 'logo')
                  ? { logoPlacement: props.logoPlacement }
                  : {}),
              },
              { onSuccess: props.onDone },
            )
          }
        >
          {text.save}
        </Button>
      </SetupToolbar>
    </>
  )
}
