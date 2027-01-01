import type { DesignSystemProposal, DesignSystemView, LogoPlacement } from '@deckagent/host-contracts'
import { ArrowLeft, Check, Info } from 'lucide-react'
import { useId } from 'react'
import { DesignSample, Swatches } from '../../../components/design-sample.tsx'
import { Button } from '../../../components/ui/button.tsx'
import { cn } from '../../../components/ui/cn.ts'
import {
  designSystemName,
  designSystemsError,
  nameTakenBy,
  useSaveDesignSystem,
} from '../../../hooks/use-design-systems.ts'
import { designReviewText, designSystemSetupText as text, errorText } from '../../../text.ts'
import { DesignPreview } from './design-preview.tsx'
import { usePreviewSlide } from './design-workspace.tsx'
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
  const [slideId] = usePreviewSlide()
  const { name, onName } = props
  const save = useSaveDesignSystem()
  const target = proposal.target
  const takenBy = nameTakenBy(save.error)
  const failure = save.error
    ? takenBy === undefined
      ? errorText[designSystemsError(save.error)]
      : text.nameTaken(designSystemName(takenBy, props.designSystems))
    : undefined

  const isCover = slideId === 'cover'
  const resolved = proposal.preview?.[isCover ? 'cover' : 'content'] ?? proposal
  const coverStyle = isCover ? resolved.slideLayout?.cover : undefined

  const handleSave = () => {
    if ((!target && !name.trim()) || save.isPending) return
    save.mutate(
      {
        requestId: props.requestId,
        name: target ? null : name,
        expectedVersion: props.listVersion,
        ...(proposal.brandAssets.some(asset => asset.kind === 'logo') ? { logoPlacement: props.logoPlacement } : {}),
      },
      { onSuccess: props.onDone },
    )
  }

  return (
    <>
      <div className="mx-auto grid w-full max-w-[604px] gap-5 px-5 py-9">
        <h1 className="m-0 text-2xl font-semibold tracking-tight">{target ? text.newVersion : text.saveTitle}</h1>

        <div className="overflow-hidden rounded-xl shadow-lift">
          <DesignSample
            theme={resolved.theme}
            size="cover"
            assets={proposal.brandAssets}
            frame={resolved.frame}
            hasFrame={proposal.frame.length > 0}
            cover={coverStyle}
            slideLayout={resolved.slideLayout}
          >
            {isCover ? undefined : <DesignPreview proposal={{ ...proposal, ...resolved }} kind={slideId} />}
          </DesignSample>
        </div>

        <div className="flex items-center justify-between gap-2">
          <Swatches theme={proposal.theme} />
          <small className="text-xs text-muted-foreground">{text.sampleCaption}</small>
        </div>

        {target ? (
          <p className="m-0 text-sm wrap-anywhere">{text.keepsName(target.name, target.version + 1)}</p>
        ) : (
          <div className="grid min-w-0 gap-2">
            <label htmlFor={`${id}-name`} className="text-sm font-semibold">
              {text.name}
            </label>
            <input
              id={`${id}-name`}
              type="text"
              className={cn(field, 'py-2.5 text-base shadow-lift')}
              placeholder={text.namePlaceholder}
              aria-describedby={`${id}-hint`}
              value={name}
              onKeyDown={event => {
                if (event.key === 'Enter') handleSave()
              }}
              onChange={event => onName(event.target.value)}
            />
            <p id={`${id}-hint`} className="m-0 text-xs text-muted-foreground">
              {designReviewText.nameDesign}
            </p>
          </div>
        )}

        {failure && (
          <p role="alert" className="m-0 text-sm text-destructive">
            {failure}
          </p>
        )}

        {!!proposal.profile?.layouts.length && (
          <p className="m-0 border-t border-border pt-3 text-xs text-muted-foreground wrap-anywhere">
            <span className="mr-2 font-medium text-foreground">{designReviewText.layoutSummary}</span>
            {proposal.profile.layouts.map(item => designReviewText.layoutName(item.id)).join(' · ')}
          </p>
        )}

        <div className="flex items-center gap-2 text-sm text-muted-foreground">
          <Info size={16} strokeWidth={1.75} aria-hidden className="shrink-0" />
          <span>{text.saveNote}</span>
        </div>
      </div>

      <SetupToolbar
        title={target ? text.newVersion : text.saveTitle}
        step={2}
        lead={
          <Button type="button" variant="ghost" onClick={props.onBack} disabled={save.isPending}>
            <ArrowLeft size={15} strokeWidth={1.75} aria-hidden />
            {text.reviewBack}
          </Button>
        }
      >
        <Button
          type="button"
          variant="primary"
          disabled={(!target && !name.trim()) || save.isPending}
          onClick={handleSave}
        >
          <Check size={15} strokeWidth={2} aria-hidden />
          <span>{text.save}</span>
        </Button>
      </SetupToolbar>
    </>
  )
}
