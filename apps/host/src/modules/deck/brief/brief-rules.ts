import { DeckError } from '@deckagent/deck'
import type { BriefDraft } from '@deckagent/deck'
import { listDesignSystems, type DesignCatalog } from '@deckagent/design'
import type { AgentRequest } from '@deckagent/host-contracts'
import type { SourceKind } from '../../../runs/index.ts'

type DeckCommand = NonNullable<AgentRequest['deck']>

export function emptyBriefDraft(): BriefDraft {
  return {
    requirements: [],
    answers: [],
    assumptions: [],
    sources: { material: false, modelKnowledge: false, publicResearch: false, refs: [] },
    images: { mode: 'none', attachmentIds: [], unmetRequirements: [] },
  }
}

const choiceIssue = (code: string, path: string, message: string, expected: string) => [
  { code, path, message, expected },
]

const throwChoice = (code: string, path: string, message: string, expected: string): never => {
  throw new DeckError(code, choiceIssue(code, path, message, expected))
}

/** The design system that the user selected in the interview card, or undefined when no single one has that name. */
export function selectedDesignSystem(command: DeckCommand, catalog: DesignCatalog): BriefDraft['designSystem'] {
  const name = command.answers?.find(answer => answer.topic === 'design-system')?.value
  const [found, ...more] = listDesignSystems(catalog).filter(item => item.name === name)
  return found && !more.length ? { id: found.id, version: found.version } : undefined
}

export function assertBriefChoices(
  draft: BriefDraft,
  initial: BriefDraft,
  command: DeckCommand,
  catalog: DesignCatalog,
): void {
  const selected = selectedDesignSystem(command, catalog)
  if (selected && (draft.designSystem?.id !== selected.id || draft.designSystem.version !== selected.version))
    throwChoice(
      'DESIGN_SYSTEM_CHOICE_REQUIRED',
      'designSystem',
      'The user selected another design system in the interview card.',
      `Use designSystem ${JSON.stringify(selected)}.`,
    )
  if (
    command.formatChoice &&
    (draft.generationFormat !== 'html' || (draft.requestedFormat !== undefined && draft.requestedFormat !== 'html'))
  )
    throwChoice(
      'FORMAT_CHOICE_REQUIRED',
      'generationFormat',
      'The user selected HTML for this request.',
      'Use generationFormat html and canonical requestedFormat html.',
    )

  if (command.imageChoice && draft.images.mode !== command.imageChoice) throw new DeckError('IMAGE_CHOICE_REQUIRED')
  if ((draft.images.provider ?? 'tavily') !== (initial.images.provider ?? 'tavily'))
    throw new DeckError('IMAGE_CHOICE_REQUIRED')

  if (
    draft.images.mode === 'public-research' &&
    initial.images.mode !== 'public-research' &&
    command.imageChoice !== 'public-research'
  )
    throw new DeckError('IMAGE_CHOICE_REQUIRED')
  if (
    initial.requestedFormat &&
    initial.requestedFormat !== 'html' &&
    draft.requestedFormat !== initial.requestedFormat
  )
    throw new DeckError('FORMAT_CHOICE_REQUIRED')
  if (initial.images.mode === 'unavailable' && draft.images.mode !== 'unavailable' && !command.imageChoice)
    throw new DeckError('IMAGE_CHOICE_REQUIRED')

  if (
    ['material', 'modelKnowledge', 'publicResearch'].some(
      k =>
        Object.entries(initial.sources).find(([key]) => key === k)?.[1] !==
        Object.entries(draft.sources).find(([key]) => key === k)?.[1],
    )
  )
    throwChoice(
      'SOURCE_CHOICE_REQUIRED',
      'sources',
      'Source flags differ from the Host-admitted choices.',
      'Keep the three source flags from the supplied Brief context. A schema repair does not change permissions.',
    )
}

export function sourceKindsForBrief(brief: BriefDraft): readonly SourceKind[] {
  if (brief.sources.material) return ['workspace-files', 'attachments', 'research']
  return brief.sources.publicResearch ? ['research'] : []
}
