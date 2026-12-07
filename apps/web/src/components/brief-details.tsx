import type { BriefRecord, BriefSourceRef } from '@deckagent/host-contracts'
import type { ReactNode } from 'react'
import { designSystemName, useDesignSystemList } from '../hooks/use-design-systems.ts'
import { deckText } from '../text.ts'

const text = deckText.brief

function BriefField(props: { readonly label: string; readonly children: ReactNode }) {
  return (
    <div className="grid grid-cols-[minmax(0,130px)_minmax(0,1fr)] gap-x-3 gap-y-1 py-0.5 narrow:grid-cols-1">
      <dt className="text-muted-foreground">{props.label}</dt>
      <dd className="m-0 whitespace-pre-wrap wrap-anywhere">{props.children}</dd>
    </div>
  )
}

export function briefFieldLabel(field: string): string {
  return text.fields[field] ?? field
}

/** The saved source references of a Brief or of a planned slide. */
export function SourceReferences(props: { readonly refs: readonly BriefSourceRef[] }) {
  return (
    <details>
      <summary>{text.sourceReferences(props.refs.length)}</summary>
      {props.refs.map(ref => (
        <p key={`${ref.kind}/${ref.sourceId}/${ref.version}`}>
          {text.sourceReference(text.sourceKinds[ref.kind], ref.sourceId, ref.version)}
        </p>
      ))}
    </details>
  )
}

function imageText(images: BriefRecord['draft']['images']): string {
  if (images.mode !== 'public-research') return text.imageModes[images.mode]
  return images.provider ? text.webImages(images.provider) : text.webImagesUnknown
}

/** The rows of a reviewed Brief. Storage fields are not the main reading surface. */
export function BriefRows(props: { readonly brief: BriefRecord }) {
  const { draft, design } = props.brief
  const designSystems = useDesignSystemList()
  const selectedSources = [
    ...(draft.sources.material ? [text.material] : []),
    ...(draft.sources.modelKnowledge ? [text.modelKnowledge] : []),
    ...(draft.sources.publicResearch ? [text.publicResearch] : []),
  ]
  const values = Object.entries(draft).filter(
    (entry): entry is [string, string | number] => typeof entry[1] === 'string' || typeof entry[1] === 'number',
  )
  return (
    <>
      {draft.presenterNotes && <p>{text.presenterNotes}</p>}
      <dl className="my-2 text-sm">
        {values.map(([key, value]) => (
          <BriefField key={`field:${key}`} label={briefFieldLabel(key)}>
            {value}
          </BriefField>
        ))}
        {draft.requirements.map((requirement, index) => (
          <BriefField key={`requirement:${index}`} label={briefFieldLabel('requirements')}>
            {requirement}
          </BriefField>
        ))}
        {draft.assumptions.map((assumption, index) => (
          <BriefField key={`assumption:${index}`} label={briefFieldLabel('assumptions')}>
            {assumption}
          </BriefField>
        ))}
        {draft.answers.map((answer, index) => (
          <BriefField key={`answer:${index}`} label={briefFieldLabel(answer.topic)}>
            {answer.value}
          </BriefField>
        ))}
      </dl>
      <p>{text.allowedSources(selectedSources.join(', '))}</p>
      <p>{text.images(imageText(draft.images))}</p>
      {!!draft.sources.refs.length && <SourceReferences refs={draft.sources.refs} />}
      {design && (
        <>
          <p>
            {text.design(
              text.templateNames[design.template.id] ?? design.template.id,
              designSystemName(design.designSystem.id, designSystems),
            )}
          </p>
          <details>
            <summary>{text.technical}</summary>
            <p>
              {text.versions(
                design.template.id,
                String(design.template.version),
                design.designSystem.id,
                String(design.designSystem.version),
              )}
            </p>
            {Object.entries(design.theme).map(([role, value]) => (
              <p key={role}>{text.field(role, String(value))}</p>
            ))}
          </details>
        </>
      )}
      {draft.images.unmetRequirements.map((need, index) => (
        <p key={`unmet:${index}`}>{text.unmetImage(need)}</p>
      ))}
    </>
  )
}

/** A reviewed Brief in a closed `details`. */
export function BriefDetails(props: { readonly brief: BriefRecord; readonly title?: string }) {
  return (
    <details>
      <summary>{props.title ?? text.boundTitle(props.brief.version)}</summary>
      <BriefRows brief={props.brief} />
    </details>
  )
}
