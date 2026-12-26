import type { DesignSystemProposal } from '@deckagent/host-contracts'
import { ArrowLeft, ArrowRight, TriangleAlert } from 'lucide-react'
import { useState } from 'react'
import { DesignReview } from './design-review.tsx'
import { Button } from '../../../components/ui/button.tsx'
import { cn } from '../../../components/ui/cn.ts'
import {
  designSystemsError,
  useRemoveProposalAsset,
  useRemoveProposalFrame,
  useRemoveProposalSlideLayout,
  useEditProposal,
  useRemovePreference,
} from '../../../hooks/use-design-systems.ts'
import { designReviewText, designSystemSetupText as text, errorText, themeName } from '../../../text.ts'
import { type PlacementChoice, LogoPlacementFields } from './logo-placement-fields.tsx'
import { ProposalBody } from './proposal-body.tsx'
import { panel } from './setup-classes.ts'
import { SetupToolbar } from './setup-toolbar.tsx'

export function ReviewStep(props: {
  readonly requestId: string
  readonly request: string
  readonly revision: string
  readonly proposal: DesignSystemProposal
  readonly source: DesignSystemProposal
  readonly choice: PlacementChoice
  readonly onChoose: (choice: PlacementChoice) => void
  readonly onAnswer: () => void
  readonly onRefine: (instructions: string) => void
  readonly pending: boolean
  readonly refineError: unknown
  readonly revisionNotice: string | undefined
  readonly onContinue: () => void
}) {
  const { proposal } = props
  const [editing, setEditing] = useState(false)
  const [instruction, setInstruction] = useState('')
  const change = useEditProposal(props.requestId)
  // The Host refuses a save with a conflict, a blocker or an open question (FR-171), so the step does the same.
  const questions = proposal.review?.questions?.length ?? 0
  const blocked = proposal.conflicts.length > 0 || !!proposal.review?.blocking.length || questions > 0
  const logo = proposal.brandAssets.find(asset => asset.kind === 'logo')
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
  const controls = (
    <DesignReview
      key={props.requestId}
      proposal={proposal}
      busy={removing}
      instruction={instruction}
      onInstruction={setInstruction}
      editing={editing}
      setEditing={setEditing}
      onApply={patch => change.mutate(patch, { onSuccess: () => setEditing(false) })}
      onRefine={props.onRefine}
    />
  )
  const removeError =
    props.refineError ?? change.error ?? remove.error ?? removeFrame.error ?? removeSlideLayout.error ?? exclude.error
  return (
    <>
      <section className="grid gap-4">
        {proposal.conflicts.map(conflict => (
          <div key={conflict.subject} className={cn(panel, 'flex items-center gap-3 px-4 py-3')}>
            <TriangleAlert size={18} strokeWidth={1.75} aria-hidden className="shrink-0 text-(--err)" />
            <p role="alert" className="m-0 flex-1 text-(length:--t-sm)">
              {themeName(conflict.subject) === conflict.subject
                ? text.conflict(conflict.subject, conflict.values)
                : designReviewText.changeChoice(themeName(conflict.subject), conflict.values)}
            </p>
            <Button type="button" onClick={props.onAnswer}>
              {text.answer}
            </Button>
          </div>
        ))}
        {props.revisionNotice && (
          <p role="status" className="m-0 text-(length:--t-sm)">
            {props.revisionNotice}
          </p>
        )}
        {removeError && (
          <p role="alert" className="m-0 text-(length:--t-sm) text-(--err)">
            {errorText[designSystemsError(removeError)]}
          </p>
        )}
        {editing ? (
          controls
        ) : (
          <ProposalBody
            actions={
              <div className="grid min-w-0 gap-4">
                {props.request && (
                  <div className="grid min-w-0 gap-1.5">
                    <h3 className="m-0 text-sm font-semibold">{text.draftLabel}</h3>
                    <p className="m-0 max-h-40 overflow-auto rounded-xl bg-(--fill) px-4 py-3 text-sm leading-relaxed wrap-anywhere whitespace-pre-wrap">
                      {props.request}
                    </p>
                  </div>
                )}
                {props.revision && (
                  <div className="grid min-w-0 gap-1">
                    <h3 className="m-0 text-sm font-semibold">{text.latestChange}</h3>
                    <p className="m-0 max-h-32 overflow-auto text-sm wrap-anywhere whitespace-pre-wrap">
                      {props.revision}
                    </p>
                  </div>
                )}
                {controls}
              </div>
            }
            proposal={proposal}
            onRemove={assetId => remove.mutate(assetId)}
            onRemoveFrame={() => removeFrame.mutate()}
            onRemoveSlideLayout={() => removeSlideLayout.mutate()}
            onExclude={id => exclude.mutate(id)}
            onChangeRule={changeRule => change.mutate({ changeRule })}
            removing={removing}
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
        )}
      </section>
      {!editing && (
        <SetupToolbar
          title={text.reviewTitle}
          lead={
            <Button type="button" disabled={removing} onClick={props.onAnswer}>
              <ArrowLeft size={15} strokeWidth={1.75} aria-hidden />
              {text.backToRequest}
            </Button>
          }
          notice={proposal.conflicts.length ? text.saveBlocked : questions ? text.saveQuestions : undefined}
        >
          <Button
            type="button"
            variant="primary"
            disabled={blocked || removing || (!!logo && !logo.placement)}
            onClick={props.onContinue}
          >
            {text.continueToSave}
            <ArrowRight aria-hidden size={15} />
          </Button>
        </SetupToolbar>
      )}
    </>
  )
}
