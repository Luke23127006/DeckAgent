import type { DesignSystemProposal, DesignSystemView, LogoPlacement } from '@deckagent/host-contracts'
import { ChevronLeft } from 'lucide-react'
import { useId, useState } from 'react'
import { Button } from '../../../components/ui/button.tsx'
import { cn } from '../../../components/ui/cn.ts'
import {
  designSystemName,
  designSystemsError,
  nameTakenBy,
  useSaveDesignSystem,
} from '../../../hooks/use-design-systems.ts'
import { designSystemSetupText as text, errorText } from '../../../text.ts'
import { InfoTip } from '../info-tip.tsx'
import { ProposalBody } from './proposal-body.tsx'
import { field } from './setup-classes.ts'
import { SetupFooter } from './setup-footer.tsx'

export function SaveStep(props: {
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
  const [name, setName] = useState('')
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
        <div className="flex items-center gap-2">
          <h2 className="m-0 text-xl font-semibold">{text.saveTitle}</h2>
          <InfoTip text={text.summary(proposal.rules.length)} />
        </div>
        {failure && (
          <p role="alert" className="m-0 text-(length:--t-sm) text-(--err)">
            {failure}
          </p>
        )}
        <ProposalBody proposal={proposal} />
      </section>
      <SetupFooter
        lead={
          target ? (
            <p className="m-0 text-(length:--t-sm)">{text.keepsName(target.name, target.version + 1)}</p>
          ) : (
            <div className="grid w-full max-w-100 gap-1">
              <label htmlFor={`${id}-name`} className="text-xs font-medium">
                {text.name}
              </label>
              <input
                id={`${id}-name`}
                type="text"
                className={cn(field, 'py-1.5')}
                value={name}
                onChange={event => setName(event.target.value)}
              />
            </div>
          )
        }
        note={target ? text.decksUnchanged : text.nameHint}
      >
        <Button type="button" onClick={props.onBack}>
          <ChevronLeft size={14} strokeWidth={1.75} aria-hidden />
          {text.reviewBack}
        </Button>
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
      </SetupFooter>
    </>
  )
}
