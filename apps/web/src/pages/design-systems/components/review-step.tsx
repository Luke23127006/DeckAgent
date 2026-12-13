import type { DesignSystemProposal } from '@deckagent/host-contracts'
import { ChevronLeft, TriangleAlert } from 'lucide-react'
import { Button } from '../../../components/ui/button.tsx'
import { cn } from '../../../components/ui/cn.ts'
import {
  designSystemsError,
  useRemoveProposalAsset,
  useRemoveProposalFrame,
  useRemoveProposalSlideLayout,
} from '../../../hooks/use-design-systems.ts'
import { designSystemSetupText as text, errorText } from '../../../text.ts'
import { InfoTip } from '../info-tip.tsx'
import { type PlacementChoice, LogoPlacementFields } from './logo-placement-fields.tsx'
import { ProposalBody } from './proposal-body.tsx'
import { panel } from './setup-classes.ts'
import { SetupFooter } from './setup-footer.tsx'

export function ReviewStep(props: {
  readonly requestId: string
  readonly proposal: DesignSystemProposal
  readonly source: DesignSystemProposal
  readonly choice: PlacementChoice
  readonly onChoose: (choice: PlacementChoice) => void
  readonly onAnswer: () => void
  readonly onContinue: () => void
}) {
  const { proposal } = props
  const blocked = proposal.conflicts.length > 0
  const logo = proposal.brandAssets.find(asset => asset.kind === 'logo')
  const remove = useRemoveProposalAsset(props.requestId)
  const removeFrame = useRemoveProposalFrame(props.requestId)
  const removeSlideLayout = useRemoveProposalSlideLayout(props.requestId)
  const removeError = remove.error ?? removeFrame.error ?? removeSlideLayout.error
  return (
    <>
      <section className="grid gap-4">
        <div className="flex items-center gap-2">
          <h2 className="m-0 text-xl font-semibold">{text.reviewTitle}</h2>
          <InfoTip text={text.reviewIntro(proposal.from.name)} />
        </div>
        {proposal.conflicts.map(conflict => (
          <div key={conflict.subject} className={cn(panel, 'flex items-center gap-3 px-4 py-3')}>
            <TriangleAlert size={18} strokeWidth={1.75} aria-hidden className="shrink-0 text-(--err)" />
            <p role="alert" className="m-0 flex-1 text-(length:--t-sm)">
              {text.conflict(conflict.subject, conflict.values)}
            </p>
            <Button type="button" onClick={props.onAnswer}>
              {text.answer}
            </Button>
          </div>
        ))}
        {removeError && (
          <p role="alert" className="m-0 text-(length:--t-sm) text-(--err)">
            {errorText[designSystemsError(removeError)]}
          </p>
        )}
        <ProposalBody
          proposal={proposal}
          onRemove={assetId => remove.mutate(assetId)}
          onRemoveFrame={() => removeFrame.mutate()}
          onRemoveSlideLayout={() => removeSlideLayout.mutate()}
          removing={remove.isPending || removeFrame.isPending || removeSlideLayout.isPending}
          logoFields={
            logo && (
              <LogoPlacementFields
                source={props.source}
                placement={logo.placement}
                choice={props.choice}
                onChoose={props.onChoose}
              />
            )
          }
        />
      </section>
      <SetupFooter
        lead={
          <Button type="button" variant="ghost" onClick={props.onAnswer}>
            <ChevronLeft size={14} strokeWidth={1.75} aria-hidden />
            {text.rulesLabel}
          </Button>
        }
        note={text.decksUnchanged}
        notice={blocked ? text.saveBlocked : undefined}
        alignEnd
      >
        <Button
          type="button"
          variant="primary"
          disabled={blocked || (!!logo && !logo.placement)}
          onClick={props.onContinue}
        >
          {text.continueToSave}
        </Button>
      </SetupFooter>
    </>
  )
}
