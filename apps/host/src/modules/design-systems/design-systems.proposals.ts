import {
  applyBrandReading,
  builtInDesignCatalog,
  DesignError,
  readLogoPlacement,
  logoPlacementFromPictures,
  removeBrandAsset,
  slideFrameFromShapes,
  slideLayoutFromSlides,
  withBrandAssets,
  type BrandAsset,
  type DeckKind,
  type BrandReading,
  type BrandSource,
  type FrameShape,
  type SlideFrameReading,
  type SlideLayout,
  type SlideLayoutReading,
  type ChromeItem,
  type DesignCatalog,
  type DesignSystem,
} from '@deckagent/design'
import type {
  DeckStartList,
  DeckStartView,
  DesignSystemProposal,
  DesignSystemProposalStart,
  DesignSystemNotUsed,
  DesignSystemProposalView,
  ModelSelection,
} from '@deckagent/host-contracts'
import type { RunController } from '../../runs/index.ts'
import type { ToolExecutor, ToolResult } from '../../runs/ports.ts'
import { DesignSystemError } from './design-systems.errors.ts'
import type { BrandFileStore } from './brand-files.store.ts'
import type { SqliteBrandAssetStore } from './brand-assets.store.ts'
import {
  designSystemReadingInput,
  designSystemReadingInstructions,
  proposeDesignSystemSchema,
} from './design-systems.prompts.ts'

const TOOL_ARGS_LIMIT = 128 * 1024
/** The same repair limit as the tools of the Brief run (`brief-tool-protocol.ts`). */
const REPAIR_LIMIT = 3
const READING_STEP_LIMIT = 8
const CUT_REASON = 'DeckAgent read only a part of this file.'
const UNREAD_REASON = 'You did not choose a use for this file.'
const UNCLEAR_LOGO_REASON = 'The logo is not in the same corner on each slide of this file.'
const TEXT_SHAPE_REASON = 'A design system does not take the text of a presentation. Each slide shows its own text.'
const LOW_CONTRAST_REASON = 'The shape is behind the text, and the text is hard to read on its colour.'
const OVER_LIMIT_REASON = 'A slide frame has at most 12 shapes.'
const LOGO_CORNER_REASON = 'The logo is in this corner.'
const SLIDE_STYLE_REASON = 'The text is hard to read on the background of this kind of slide.'
const SLIDE_PICTURE_REASON = 'A design system does not keep a picture of a sample slide.'
const SHARED_CORNER_REASON = 'Two kinds of text are in the same corner.'

const ROLE_NAMES: Readonly<Record<ChromeItem['role'], string>> = {
  'page-number': 'Page number',
  'deck-title': 'Deck title',
  'section-title': 'Section title',
}

export interface DesignSystemProposalsOptions {
  readonly runs: Pick<RunController, 'start' | 'get' | 'stop'>
  readonly selectable: (selection: ModelSelection) => boolean
  readonly catalog: () => DesignCatalog
  readonly files: Pick<
    BrandFileStore,
    'readFiles' | 'list' | 'keptFiles' | 'pptxPictures' | 'pptxShapes' | 'pptxSlides'
  >
  readonly assets: Pick<SqliteBrandAssetStore, 'put'>
  /** The decks that a setup can start from (FR-097.h). */
  readonly decks: () => Promise<readonly DeckStartView[]>
}

interface HeldProposal {
  readonly setupId: string
  readonly selection: ModelSelection
  readonly from: DesignSystem
  readonly change: boolean
  readonly deck: string | null
  readonly deckKind: DeckKind | null
  readonly extraNotUsed: readonly DesignSystemNotUsed[]
  reading?: BrandReading
  brandAssets?: readonly BrandAsset[]
  frame?: ProposalFrame
  slideLayout?: ProposalSlideLayout
}

/** The frame of a proposal, where it comes from, and the not used items of the frame (FR-099.j). */
interface ProposalFrame {
  readonly frame: readonly FrameShape[]
  readonly frameFrom: 'kept' | 'file' | null
  readonly frameFile: BrandSource | null
  readonly notUsed: readonly DesignSystemNotUsed[]
}

/** The frame of a reading: from a sample PPTX, else the frame of the starting design system, else none. */
function proposalFrame(from: DesignSystem, reading: SlideFrameReading | null): ProposalFrame {
  if (!reading)
    return from.frame
      ? { frame: from.frame, frameFrom: 'kept', frameFile: null, notUsed: [] }
      : { frame: [], frameFrom: null, frameFile: null, notUsed: [] }
  const item = (text: string, reason: string): DesignSystemNotUsed => ({
    kind: 'other',
    text,
    reason,
    from: reading.from,
  })
  return {
    frame: reading.frame,
    frameFrom: 'file',
    frameFile: reading.from,
    notUsed: [
      ...(reading.textShapes > 0 ? [item('Repeated text', TEXT_SHAPE_REASON)] : []),
      ...(reading.lowContrast > 0 ? [item('Frame shape', LOW_CONTRAST_REASON)] : []),
      ...(reading.overLimit > 0 ? [item('Frame shape', OVER_LIMIT_REASON)] : []),
    ],
  }
}

/** The slide layout of a proposal, where it comes from, and the not used items of the slide layout (FR-099.k). */
interface ProposalSlideLayout {
  readonly slideLayout: SlideLayout | null
  readonly slideLayoutFrom: 'kept' | 'file' | null
  readonly slideLayoutFile: BrandSource | null
  readonly notUsed: readonly DesignSystemNotUsed[]
}

/**
 * The slide layout of the first sample PPTX that gives one, else the slide layout of the starting design system,
 * else none. A chrome item in the corner of the logo is not used.
 */
function proposalSlideLayout(
  from: DesignSystem,
  reading: SlideLayoutReading | null,
  logoCorner: ChromeItem['corner'] | undefined,
): ProposalSlideLayout {
  if (!reading)
    return from.slideLayout
      ? { slideLayout: from.slideLayout, slideLayoutFrom: 'kept', slideLayoutFile: null, notUsed: [] }
      : { slideLayout: null, slideLayoutFrom: null, slideLayoutFile: null, notUsed: [] }
  const item = (text: string, reason: string): DesignSystemNotUsed => ({
    kind: 'other',
    text,
    reason,
    from: reading.from,
  })
  const { chrome = [], ...rest } = reading.slideLayout
  const atLogo = chrome.filter(entry => entry.corner === logoCorner)
  const kept = chrome.filter(entry => entry.corner !== logoCorner)
  const layout: SlideLayout = { ...rest, ...(kept.length > 0 ? { chrome: kept } : {}) }
  const has = Object.keys(layout).length > 0
  return {
    slideLayout: has ? layout : null,
    slideLayoutFrom: has ? 'file' : null,
    slideLayoutFile: has ? reading.from : null,
    notUsed: [
      ...atLogo.map(entry => item(ROLE_NAMES[entry.role], LOGO_CORNER_REASON)),
      ...(reading.lowContrast > 0 ? [item('Slide style', SLIDE_STYLE_REASON)] : []),
      ...(reading.pictures > 0 ? [item('Picture that fills a slide', SLIDE_PICTURE_REASON)] : []),
      ...(reading.sharedCorners > 0 ? [item('Corner text', SHARED_CORNER_REASON)] : []),
    ],
  }
}

/** The slide layout of the first sample PPTX in upload order that gives one. */
function firstSlideLayout(
  files: readonly { readonly name: string; readonly slides: Parameters<typeof slideLayoutFromSlides>[1] }[],
) {
  for (const file of files) {
    const reading = slideLayoutFromSlides(file.name, file.slides)
    if (reading) return reading
  }
  return null
}

function toolResult(isError: boolean, value: unknown): ToolResult {
  return { isError, content: [{ type: 'text', text: JSON.stringify(value) }] }
}

function decodeToolJson(args: unknown): unknown {
  if (
    !args ||
    typeof args !== 'object' ||
    Array.isArray(args) ||
    !('json' in args) ||
    typeof args.json !== 'string' ||
    Object.keys(args).length !== 1 ||
    Buffer.byteLength(args.json) > TOOL_ARGS_LIMIT
  )
    throw new DesignError('DESIGN_READING_INVALID')
  try {
    return JSON.parse(args.json)
  } catch {
    throw new DesignError('DESIGN_READING_INVALID')
  }
}

function isBuiltIn(id: string): boolean {
  return builtInDesignCatalog.designSystems.some(item => item.id === id)
}

/**
 * Holds each reading of brand rules in memory under its request ID, until a save or a stop of the Host (FR-112.d).
 * A new reading of the same setup replaces the older one.
 */
export class DesignSystemProposals {
  private readonly held = new Map<string, HeldProposal>()

  constructor(private readonly options: DesignSystemProposalsOptions) {}

  async start(body: DesignSystemProposalStart): Promise<DesignSystemProposalView> {
    if (!this.options.selectable(body.selection)) throw new DesignSystemError('MODEL_NOT_SELECTABLE')
    const from = body.deck === undefined ? this.designSystem(body) : await this.deckStart(body.deck)
    if (body.change && isBuiltIn(from.id)) throw new DesignSystemError('DESIGN_SYSTEM_BUILT_IN')

    const files = this.options.files.readFiles(body.setupId)
    const kept = this.options.files.keptFiles(body.setupId)
    if (
      body.deck === undefined &&
      body.words.trim() === '' &&
      (body.content ?? '').trim() === '' &&
      files.length === 0 &&
      kept.length === 0
    )
      throw new DesignSystemError('DESIGN_RULES_EMPTY')
    const uses: BrandAsset[] = kept.map(file => ({
      id: this.options.assets.put(file.bytes, file.mediaType),
      kind: file.use === 'logo' ? 'logo' : 'font',
      name: file.name,
      mediaType: file.mediaType,
      role: file.use === 'logo' ? null : file.use,
    }))
    const input = designSystemReadingInput(body.words, files, body.content)
    const names = files.map(file => file.name)
    const unread = this.options.files
      .list(body.setupId)
      .files.filter(file => file.state === 'ready' && !file.read && file.use === null)
      .map(file => file.name)
    const logo = uses.find(asset => asset.kind === 'logo') ?? from.brandAssets.find(asset => asset.kind === 'logo')
    const fromPptx = logo ? logoPlacementFromPictures(this.options.files.pptxPictures(body.setupId), logo.id) : null
    const extraNotUsed: DesignSystemNotUsed[] = [
      ...input.cut.map(name => ({ kind: 'other' as const, text: name, reason: CUT_REASON, from: null })),
      ...unread.map(name => ({ kind: 'other' as const, text: name, reason: UNREAD_REASON, from: null })),
      ...(fromPptx?.kind === 'unclear'
        ? [{ kind: 'other' as const, text: 'Logo position', reason: UNCLEAR_LOGO_REASON, from: fromPptx.from }]
        : []),
    ]
    const shapes = this.options.files.pptxShapes(body.setupId)
    const layoutReading = firstSlideLayout(this.options.files.pptxSlides(body.setupId))
    const pptxLogo =
      fromPptx?.kind === 'placed'
        ? { placement: fromPptx.placement, from: fromPptx.from }
        : fromPptx
          ? ('none' as const)
          : null
    const entry: HeldProposal = {
      setupId: body.setupId,
      selection: body.selection,
      from,
      change: body.change,
      deck: body.deck ?? null,
      deckKind: body.deckKind ?? from.deckKind ?? null,
      extraNotUsed,
    }
    let failures = 0
    const executor: ToolExecutor = {
      async execute(name, args) {
        if (name !== proposeDesignSystemSchema.name) return toolResult(true, { code: 'TOOL_NOT_ALLOWED' })
        if (failures >= REPAIR_LIMIT) return toolResult(true, { code: 'DESIGN_READING_REPAIR_LIMIT' })
        try {
          const json = decodeToolJson(args)
          const result = withBrandAssets(
            from,
            applyBrandReading(from, json, names),
            uses,
            readLogoPlacement(json, names) ?? pptxLogo,
          )
          entry.reading = result.reading
          entry.brandAssets = result.brandAssets
          entry.frame = proposalFrame(from, slideFrameFromShapes(shapes, result.reading.theme['color.text']))
          const logoCorner = result.brandAssets.find(asset => asset.kind === 'logo')?.placement?.corner
          entry.slideLayout = proposalSlideLayout(from, layoutReading, logoCorner)
          return toolResult(false, { proposed: true })
        } catch (error) {
          if (!(error instanceof DesignError)) throw error
          failures += 1
          return toolResult(true, { code: 'DESIGN_READING_INVALID', remaining: REPAIR_LIMIT - failures })
        }
      },
    }
    const run = await this.options.runs.start({
      owner: { kind: 'design-system', id: body.setupId },
      input: input.text,
      selection: body.selection,
      grants: { publicResearch: false, sourceKinds: [] },
      stepLimit: READING_STEP_LIMIT,
      contributions: [
        {
          name: 'design-system-reading',
          async contribute() {
            return {
              instructions: [designSystemReadingInstructions(from)],
              tools: { context: 'design-system-reading', manifest: '', schemas: [proposeDesignSystemSchema], executor },
              // The runtime sends the user message from the conversation resource. A setup has no chat, so the words are the only message.
              resources: [{ kind: 'conversation', messages: [{ role: 'user', content: input.text }] }],
            }
          },
        },
      ],
    })
    for (const [requestId, item] of this.held) if (item.setupId === body.setupId) this.held.delete(requestId)
    this.held.set(run.requestId, entry)
    return this.view(run.requestId)
  }

  /** The decks that a setup can start from (FR-097.h). */
  async decks(): Promise<DeckStartList> {
    return { decks: await this.options.decks() }
  }

  private designSystem(body: DesignSystemProposalStart): DesignSystem {
    const found = this.options
      .catalog()
      .designSystems.find(item => item.id === body.from.id && item.version === body.from.version)
    if (!found) throw new DesignSystemError('DESIGN_SYSTEM_NOT_FOUND')
    return found
  }

  /** The start of a setup from a deck: its design, and no text, image or slide of the deck (UC-010.A11). */
  private async deckStart(sessionId: string): Promise<DesignSystem> {
    const deck = (await this.options.decks()).find(item => item.sessionId === sessionId)
    if (!deck) throw new DesignSystemError('DESIGN_START_DECK_NOT_FOUND')
    return {
      ...deck.designSystem,
      name: deck.title ?? 'Untitled chat',
      theme: {
        ...deck.theme,
        'color.accent2': deck.theme['color.accent2'] ?? deck.theme['color.accent'],
        'color.accent3': deck.theme['color.accent3'] ?? deck.theme['color.accent'],
      },
      rules: deck.rules,
      brandAssets: deck.brandAssets,
      ...(deck.frame.length > 0 ? { frame: deck.frame } : {}),
      ...(deck.slideLayout ? { slideLayout: deck.slideLayout } : {}),
    }
  }

  view(requestId: string): DesignSystemProposalView {
    const entry = this.held.get(requestId)
    if (!entry) throw new DesignSystemError('DESIGN_PROPOSAL_NOT_FOUND')
    const run = this.options.runs.get(requestId)
    const base = { requestId, setupId: entry.setupId, selection: entry.selection }
    if (run.status === 'active' || run.status === 'waiting_approval')
      return { ...base, status: 'reading', errorCode: null, proposal: null }
    if (run.status === 'stopped') return { ...base, status: 'stopped', errorCode: null, proposal: null }
    if (run.status === 'completed' && entry.reading) {
      const from = { id: entry.from.id, version: entry.from.version, name: entry.from.name }
      return {
        ...base,
        status: 'proposed',
        errorCode: null,
        proposal: {
          from,
          target: entry.change ? from : null,
          ...entry.reading,
          notUsed: [
            ...entry.reading.notUsed,
            ...entry.extraNotUsed,
            ...(entry.frame?.notUsed ?? []),
            ...(entry.slideLayout?.notUsed ?? []),
          ],
          brandAssets: entry.brandAssets ?? [],
          deck: entry.deck,
          frame: entry.frame?.frame ?? [],
          frameFrom: entry.frame?.frameFrom ?? null,
          frameFile: entry.frame?.frameFile ?? null,
          slideLayout: entry.slideLayout?.slideLayout ?? null,
          slideLayoutFrom: entry.slideLayout?.slideLayoutFrom ?? null,
          slideLayoutFile: entry.slideLayout?.slideLayoutFile ?? null,
          deckKind: entry.deckKind,
          preferredLayouts:
            entry.reading.preferredLayouts.length > 0
              ? entry.reading.preferredLayouts
              : (entry.from.preferredLayouts ?? []),
        },
      }
    }
    const errorCode = run.status === 'completed' ? 'DESIGN_PROPOSAL_MISSING' : (run.errorCode ?? 'HOST_ERROR')
    return { ...base, status: 'failed', errorCode, proposal: null }
  }

  /** The proposal of a reading that ended with one, for a save. */
  proposed(requestId: string): DesignSystemProposal {
    const view = this.view(requestId)
    if (view.status !== 'proposed' || !view.proposal) throw new DesignSystemError('DESIGN_PROPOSAL_NOT_FOUND')
    return view.proposal
  }

  /** Takes away a logo or a font of a proposal. Only the proposal changes (FR-096.f). */
  removeAsset(requestId: string, assetId: string): DesignSystemProposalView {
    const entry = this.held.get(requestId)
    if (!entry || this.view(requestId).status !== 'proposed' || !entry.reading)
      throw new DesignSystemError('DESIGN_PROPOSAL_NOT_FOUND')
    const result = removeBrandAsset(entry.from, entry.reading, entry.brandAssets ?? [], assetId)
    if (!result) throw new DesignSystemError('BRAND_ASSET_NOT_FOUND')
    entry.reading = result.reading
    entry.brandAssets = result.brandAssets
    return this.view(requestId)
  }

  /** Takes away the slide frame of a proposal. Only the proposal changes (FR-096.g). */
  removeFrame(requestId: string): DesignSystemProposalView {
    const entry = this.held.get(requestId)
    if (!entry || this.view(requestId).status !== 'proposed' || !entry.reading)
      throw new DesignSystemError('DESIGN_PROPOSAL_NOT_FOUND')
    entry.frame = { frame: [], frameFrom: null, frameFile: null, notUsed: entry.frame?.notUsed ?? [] }
    return this.view(requestId)
  }

  /** Takes away the slide layout of a proposal. Only the proposal changes (FR-096.h). */
  removeSlideLayout(requestId: string): DesignSystemProposalView {
    const entry = this.held.get(requestId)
    if (!entry || this.view(requestId).status !== 'proposed' || !entry.reading)
      throw new DesignSystemError('DESIGN_PROPOSAL_NOT_FOUND')
    entry.slideLayout = {
      slideLayout: null,
      slideLayoutFrom: null,
      slideLayoutFile: null,
      notUsed: entry.slideLayout?.notUsed ?? [],
    }
    return this.view(requestId)
  }

  forget(requestId: string): void {
    this.held.delete(requestId)
  }

  stop(requestId: string): DesignSystemProposalView {
    if (!this.held.has(requestId)) throw new DesignSystemError('DESIGN_PROPOSAL_NOT_FOUND')
    this.options.runs.stop(requestId)
    return this.view(requestId)
  }
}
