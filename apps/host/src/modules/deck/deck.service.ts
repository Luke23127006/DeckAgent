import { randomUUID } from 'node:crypto'
import type { DeckStore } from '@deckagent/deck'
import { decodeDeckEditRequest, decodeSlideEditRequest } from '@deckagent/host-contracts'
import type {
  AgentRequest,
  BriefView,
  ConfirmationResult,
  DeckChange,
  DeckEditResult,
  DeckSnapshot,
  InterviewState,
  ModelSelection,
  OutlineSnapshot,
  SlideContent,
  SlideEditResult,
} from '@deckagent/host-contracts'
import type { RunPlan, RunStartOptions, RuntimeAvailability } from '../../runs/ports.ts'
import { BriefWorkflow } from './brief/brief-workflow.ts'
import { createDeckRunPlan } from './brief/deck-run-plan.ts'
import { DeckWorkflowError } from './deck.errors.ts'
import { GenerationConfirmation } from './generation/generation-confirmation.ts'
import { createGenerationRunPlan } from './generation/generation-run-plan.ts'
import type { GenerationRuntimeOverride, GenerationSourceToolsPort } from './generation/generation-run-plan.ts'
import type { WebImageResearch } from './images/index.ts'
import type { DeckAttachments, DeckChats, DeckRuns, DeckRunStarter } from './ports.ts'
import type { ArtifactRenderer, RenderCheckResult } from './rendering/index.ts'

export interface SlideContextSummary {
  readonly title: string
  readonly summary: string
}

function slideNodeSummary(node: NonNullable<SlideContent['document']>['nodes'][number]): string {
  if (node.kind === 'subtitle' || node.kind === 'lead' || node.kind === 'text' || node.kind === 'source-note')
    return node.text
  if (node.kind === 'bullets') return node.items.join('\n')
  if (node.kind === 'columns') return node.columns.flatMap(column => column.bullets).join('\n')
  if (node.kind === 'metrics') return node.items.map(item => `${item.value} ${item.label}`).join('\n')
  if (node.kind === 'image') return node.caption ?? ''
  return ''
}

export interface DeckServiceDependencies {
  readonly decks: DeckStore
  readonly chats: DeckChats
  readonly attachments: DeckAttachments
  readonly runs: DeckRuns
  readonly runStarter: DeckRunStarter
  readonly sourceTools: GenerationSourceToolsPort
  readonly imageResearch?: WebImageResearch
  readonly renderer?: ArtifactRenderer
  readSelection(sessionId: string): Promise<ModelSelection>
  runtimeAvailability(selection?: ModelSelection): Promise<RuntimeAvailability>
  preflightResearch(publicResearch: boolean): Promise<void>
  onOverrideSelection?(selection: ModelSelection): void
  readonly generationRuntime?: GenerationRuntimeOverride
}

/** Owns deck brief, interview, confirmation, generation planning and deck read use cases. */
export class DeckService {
  private readonly decks: DeckStore
  private readonly chats: DeckChats
  private readonly runs: DeckRuns
  private readonly imageResearch: WebImageResearch | undefined
  private readonly renderer: ArtifactRenderer | undefined
  private readonly regionCache = new Map<string, RenderCheckResult>()
  private readonly briefs: BriefWorkflow
  private readonly confirmations: GenerationConfirmation

  private readonly generationDeps: {
    readonly decks: DeckStore
    readonly attachments: DeckAttachments
    readonly runs: DeckRuns
    readonly sourceTools: GenerationSourceToolsPort
    readonly generationRuntime?: GenerationRuntimeOverride
  }

  constructor(deps: DeckServiceDependencies) {
    this.decks = deps.decks
    this.chats = deps.chats
    this.runs = deps.runs
    this.imageResearch = deps.imageResearch
    this.renderer = deps.renderer
    this.briefs = new BriefWorkflow(deps.decks, deps.chats, deps.attachments, deps.runs)
    this.generationDeps = {
      decks: deps.decks,
      attachments: deps.attachments,
      runs: deps.runs,
      sourceTools: deps.sourceTools,
      ...(deps.generationRuntime ? { generationRuntime: deps.generationRuntime } : {}),
    }
    this.confirmations = new GenerationConfirmation(
      deps.decks,
      deps.runs,
      this.briefs,
      deps.runStarter,
      this.generationDeps,
      {
        readSelection: sessionId => deps.readSelection(sessionId),
        runtimeAvailability: selection => deps.runtimeAvailability(selection),
        preflightResearch: publicResearch => deps.preflightResearch(publicResearch),
        ...(deps.onOverrideSelection ? { onOverrideSelection: deps.onOverrideSelection } : {}),
        ...(deps.generationRuntime ? { generationRuntime: deps.generationRuntime } : {}),
      },
    )
  }

  confirm(sessionId: string, value: unknown): Promise<ConfirmationResult> {
    return this.confirmations.confirm(sessionId, value)
  }

  interview(sessionId: string): Promise<{ readonly brief: BriefView; readonly state: InterviewState }> {
    return this.briefs.interview(sessionId)
  }

  getBrief(sessionId: string, version?: number): Promise<BriefView> {
    return this.briefs.get(sessionId, version)
  }

  saveBrief(sessionId: string, value: unknown): Promise<BriefView> {
    return this.briefs.save(sessionId, value)
  }

  async prepareRun(
    request: AgentRequest,
    selected: ModelSelection,
  ): Promise<{ readonly plan: RunPlan; readonly options?: RunStartOptions }> {
    if (request.continueDeck) {
      const generation = this.decks.generation(request.sessionId)
      if (!generation || generation.state !== 'incomplete') throw new DeckWorkflowError('GENERATION_INCOMPLETE')
      const prepared = await createGenerationRunPlan(this.generationDeps, {
        request,
        selection: selected,
        intentId: generation.receipt.intentId,
        requestId: `req-${randomUUID()}`,
        continuation: true,
      })
      return { plan: prepared.plan, ...(prepared.runtime ? { options: { runtime: prepared.runtime } } : {}) }
    }
    return {
      plan: await createDeckRunPlan(
        {
          decks: this.decks,
          chats: this.chats,
          briefs: this.briefs,
          ...(this.imageResearch ? { imageResearch: this.imageResearch } : {}),
        },
        request,
        selected,
      ),
    }
  }

  async prepareGenerationContinuation(
    sessionId: string,
    requestId: string,
    selected: ModelSelection,
  ): Promise<{ readonly plan: RunPlan; readonly options?: RunStartOptions } | undefined> {
    const generation = this.decks.generation(sessionId)
    if (!generation || (generation.activeRequestId ?? generation.receipt.requestId) !== requestId) return undefined
    if (generation.state !== 'incomplete') throw new DeckWorkflowError('GENERATION_INCOMPLETE')
    const prepared = await createGenerationRunPlan(this.generationDeps, {
      request: { sessionId, input: 'Continue from where you paused.', continueDeck: true },
      selection: selected,
      intentId: generation.receipt.intentId,
      requestId: `req-${randomUUID()}`,
      continuation: true,
    })
    return { plan: prepared.plan, ...(prepared.runtime ? { options: { runtime: prepared.runtime } } : {}) }
  }

  snapshot(sessionId: string): DeckSnapshot {
    return this.decks.snapshot(sessionId)
  }

  content(sessionId: string, slideId: string, revision: number): SlideContent {
    return this.decks.content(sessionId, slideId, revision)
  }

  /** Reads slide content and lazily backfills editable regions for older revisions that lack them. */
  async contentWithRegions(
    sessionId: string,
    slideId: string,
    revision: number,
    signal: AbortSignal = new AbortController().signal,
  ): Promise<SlideContent> {
    const content = this.decks.content(sessionId, slideId, revision)
    if (!content.document || content.regions !== undefined || !content.html || !this.renderer) return content

    const cacheKey = `${sessionId}:${slideId}:${revision}`
    const cached = this.regionCache.get(cacheKey)
    if (cached) {
      return { ...content, regions: cached.regions, layoutWarnings: cached.warnings }
    }

    try {
      const extracted = await this.renderer.render(content.html, [], signal, 'user-edit')
      if (this.regionCache.size >= 200) this.regionCache.clear()
      this.regionCache.set(cacheKey, extracted)
      return { ...content, regions: extracted.regions, layoutWarnings: extracted.warnings }
    } catch {
      return content
    }
  }

  subscribe(sessionId: string, listener: (change: DeckChange) => void): () => void {
    return this.decks.subscribe(sessionId, listener)
  }

  /** Reads the latest title and structured text of one slide for an `@slide` context reference. */
  readSlideSummaryForContext(sessionId: string, slideId: string): SlideContextSummary | undefined {
    const slide = this.decks.snapshot(sessionId).slides.find(item => item.slideId === slideId)
    if (!slide) return undefined
    if (slide.revision < 1) return { title: slide.title, summary: '' }
    const document = this.decks.content(sessionId, slideId, slide.revision).document
    if (!document) return { title: slide.title, summary: '' }
    const lines = document.nodes.map(slideNodeSummary).filter(text => text.length > 0)
    return { title: document.title || slide.title, summary: lines.join('\n') }
  }

  /** Removes the deck of a deleted chat and clears cached render regions for it. */
  deleteChat(sessionId: string): void {
    this.decks.deleteSession(sessionId)
    for (const key of this.regionCache.keys()) {
      if (key.startsWith(`${sessionId}:`)) this.regionCache.delete(key)
    }
  }

  outlineImagePreview(sessionId: string, outlineId: string, needId: string): Uint8Array {
    return this.decks.outlineImagePreview(sessionId, outlineId, needId)
  }

  outlineSnapshot(sessionId: string): OutlineSnapshot {
    return this.decks.outlineSnapshot(sessionId)
  }

  async editSlide(sessionId: string, slideId: string, body: unknown, signal?: AbortSignal): Promise<SlideEditResult> {
    if (this.runs.activeFor({ kind: 'chat', id: sessionId })) throw new DeckWorkflowError('SESSION_BUSY')
    let parsed
    try {
      parsed = decodeSlideEditRequest(body)
    } catch {
      throw new DeckWorkflowError('EDIT_INVALID')
    }
    return this.decks.editSlide(sessionId, slideId, parsed, signal)
  }

  async editDeck(sessionId: string, body: unknown, signal?: AbortSignal): Promise<DeckEditResult> {
    if (this.runs.activeFor({ kind: 'chat', id: sessionId })) throw new DeckWorkflowError('SESSION_BUSY')
    let parsed
    try {
      parsed = decodeDeckEditRequest(body)
    } catch {
      throw new DeckWorkflowError('EDIT_INVALID')
    }
    return this.decks.editDeck(sessionId, parsed, signal)
  }
}
