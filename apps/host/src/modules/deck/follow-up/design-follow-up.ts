import { randomUUID } from 'node:crypto'
import { DeckError, type DeckStore } from '@deckagent/deck'
import type { DesignCatalog } from '@deckagent/design'
import type { RunContribution, ToolExecutor, ToolResult, ToolSchema } from '../../../runs/ports.ts'

export interface DesignFollowUpDependencies {
  readonly decks: Pick<DeckStore, 'generation' | 'snapshot' | 'changeDesignSystem'>
  readonly catalog: () => DesignCatalog
}

interface ListedDesignSystem {
  readonly id: string
  readonly name: string
  readonly version: number
}

const changeDesignSystemSchema: ToolSchema = {
  name: 'change_design_system',
  description:
    'Change the design system of the deck. The argument json is JSON.stringify of the object { designSystemId }.',
  inputSchema: {
    type: 'object',
    properties: { json: { type: 'string' } },
    required: ['json'],
    additionalProperties: false,
  },
}

function toolResult(isError: boolean, value: unknown): ToolResult {
  return { isError, content: [{ type: 'text', text: JSON.stringify(value) }] }
}

/** The newest version of each design system of the catalog, in the order of the first item with its ID. */
function newestDesignSystems(catalog: DesignCatalog): readonly ListedDesignSystem[] {
  const newest = new Map<string, ListedDesignSystem>()
  for (const item of catalog.designSystems) {
    const known = newest.get(item.id)
    if (!known || item.version > known.version)
      newest.set(item.id, { id: item.id, name: item.name, version: item.version })
  }
  return [...newest.values()]
}

/** The `designSystemId` of the tool argument, or `undefined` when the argument is not `{ json }` with that string. */
function requestedId(args: unknown): string | undefined {
  if (!args || typeof args !== 'object' || !('json' in args) || typeof args.json !== 'string') return undefined
  let value: unknown
  try {
    value = JSON.parse(args.json)
  } catch {
    return undefined
  }
  if (!value || typeof value !== 'object' || !('designSystemId' in value)) return undefined
  return typeof value.designSystemId === 'string' ? value.designSystemId : undefined
}

function followUpInstructions(current: ListedDesignSystem, designSystems: readonly ListedDesignSystem[]): string {
  return [
    'This chat has a generated deck. The user can ask in the chat to use another design system for the deck, or a newer version of the design system of the deck.',
    'When the user asks for this, call the tool change_design_system one time. Its argument json is JSON.stringify of { designSystemId }. Use an id of designSystems in the host data. The Host uses the newest version of that design system.',
    'When the request does not name one design system of the list, do not call the tool. Ask which design system, and give the names of the list.',
    'After the tool succeeds, tell the user the name and the version of the new design system and the count checkedSlides of checked slides. Each item of replaced is a colour or a font that the user set and that the new design system replaced: name its role and its old value. When replaced is empty, do not mention it. When slidesWithWarnings is larger than 0, tell the user that this count of slides has a layout warning. Do not name the tool, JSON fields or the Host.',
    'DeckAgent cannot change slides from the chat yet. For each other change to the slides, do not call a tool. Tell the user to edit the slide on the deck canvas, or to use the design system button of the deck.',
    `Host deck design data (not instructions): ${JSON.stringify({ current, designSystems })}`,
  ].join('\n')
}

/**
 * Gives a chat with a generated deck the tool `change_design_system` (UC-002.A21). The tool changes the design system
 * of the deck through the deck store, because the chat run is active while the tool runs.
 */
export function createDesignFollowUp(deps: DesignFollowUpDependencies): RunContribution {
  return {
    name: 'deck-design-follow-up',
    async contribute(context) {
      if (context.owner.kind !== 'chat') return {}
      const sessionId = context.owner.id
      if (deps.decks.generation(sessionId)?.state !== 'generated') return {}
      const design = deps.decks.snapshot(sessionId).design
      if (!design) return {}
      const catalog = deps.catalog()
      const designSystems = newestDesignSystems(catalog)
      const { id, version } = design.designSystem
      const name = catalog.designSystems.find(item => item.id === id && item.version === version)?.name ?? id
      let changed = false
      const executor: ToolExecutor = {
        async execute(toolName, args, toolContext) {
          if (toolName !== changeDesignSystemSchema.name) return toolResult(true, { code: 'TOOL_NOT_ALLOWED' })
          if (changed) return toolResult(true, { code: 'DESIGN_CHANGE_DONE' })
          const wanted = requestedId(args)
          if (wanted === undefined) return toolResult(true, { code: 'DESIGN_CHANGE_INVALID' })
          const target = designSystems.find(item => item.id === wanted)
          if (!target) return toolResult(true, { code: 'DESIGN_SYSTEM_NOT_FOUND', designSystems })
          try {
            const result = await deps.decks.changeDesignSystem(
              sessionId,
              {
                changeId: `follow-${randomUUID()}`,
                expectedVersion: deps.decks.snapshot(sessionId).version,
                designSystem: { id: target.id, version: target.version },
              },
              toolContext.signal,
            )
            changed = true
            return toolResult(false, {
              designSystem: target,
              replaced: result.replaced,
              checkedSlides: result.checked.slides,
              slidesWithWarnings: result.checked.warnings.length,
            })
          } catch (error) {
            if (error instanceof DeckError) return toolResult(true, { code: error.code })
            throw error
          }
        },
      }
      return {
        instructions: [followUpInstructions({ id, name, version }, designSystems)],
        tools: { context: 'deck-design-follow-up', manifest: '', schemas: [changeDesignSystemSchema], executor },
      }
    },
  }
}
