import { randomUUID } from 'node:crypto'
import { z } from 'zod'
import {
  decodePricingContent,
  type PricingContent,
  type PricingDraftRequest,
  type PricingLayout,
  type ModelSelection,
} from '@deckagent/host-contracts'
import type { RunController } from '../../runs/index.ts'
import type { ToolSchema } from '../../runs/ports.ts'
import { DesignSystemError } from './design-systems.errors.ts'

const pricingTool: ToolSchema = {
  name: 'draft_pricing_slide',
  description: 'Submit the prices for review. Put the JSON object in the json string.',
  inputSchema: {
    type: 'object',
    properties: { json: { type: 'string' } },
    required: ['json'],
    additionalProperties: false,
  },
}

const argumentsSchema = z.strictObject({ json: z.string().max(8192) })

const instructions = [
  'Draft one pricing slide. Call draft_pricing_slide once. Correct any validation error before you finish.',
  'Send only title, plans and featured. Use at most 64 characters for the title.',
  'Supply three plans in order. Each plan has label, value and unit. Limit labels to 32 characters and units to 12.',
  'Keep prices as numbers with up to two decimal places. Preserve zero, signs and currency.',
  'Use a zero-based index for featured, or null. The Host owns all styles. Do not send HTML or a layout.',
  'If prices are missing, use sample data only when the user asks for examples. Do not invent prices for real offers.',
].join('\n')

export class PricingDrafts {
  constructor(
    private readonly runs: Pick<RunController, 'start' | 'stop' | 'get' | 'subscribe'>,
    private readonly selectable: (model: ModelSelection) => boolean,
  ) {}

  async create(request: PricingDraftRequest, layout: PricingLayout, signal: AbortSignal): Promise<PricingContent> {
    if (!this.selectable(request.selection)) throw new DesignSystemError('MODEL_NOT_SELECTABLE')
    signal.throwIfAborted()
    let draft: PricingContent | undefined
    const run = await this.runs.start({
      owner: { kind: 'design-system', id: 'pricing-' + randomUUID() },
      selection: request.selection,
      input: request.prompt,
      grants: { publicResearch: false, sourceKinds: [] },
      stepLimit: 8,
      contributions: [
        {
          name: 'pricing-draft',
          async contribute() {
            return {
              instructions: [instructions + '\nThe active pricing layout is ' + layout + '.'],
              resources: [{ kind: 'conversation', messages: [{ role: 'user', content: request.prompt }] }],
              tools: {
                context: 'pricing-draft',
                manifest: '',
                schemas: [pricingTool],
                executor: {
                  async execute(name, args) {
                    if (name !== pricingTool.name || draft)
                      return { isError: true, content: [{ type: 'text', text: 'Tool unavailable.' }] }
                    try {
                      const body = argumentsSchema.parse(args)
                      draft = decodePricingContent(JSON.parse(body.json))
                      return { isError: false, content: [{ type: 'text', text: 'Draft ready for review.' }] }
                    } catch {
                      return {
                        isError: true,
                        content: [
                          {
                            type: 'text',
                            text: 'Check the three prices, title, labels, units and featured index. Remove extra fields.',
                          },
                        ],
                      }
                    }
                  },
                },
              },
            }
          },
        },
      ],
    })
    const id = run.requestId
    const stop = () => {
      this.runs.stop(id)
    }
    signal.addEventListener('abort', stop, { once: true })
    try {
      if (signal.aborted) stop()
      await new Promise<void>(resolve => {
        const check = () => {
          const status = this.runs.get(id).status
          if (status === 'active' || status === 'waiting_approval') return
          unsubscribe()
          resolve()
        }
        const unsubscribe = this.runs.subscribe(event => {
          if (event.requestId === id) check()
        })
        check()
      })
      if (this.runs.get(id).status !== 'completed' || !draft) throw new DesignSystemError('PRICING_DRAFT_FAILED')
      return draft
    } finally {
      signal.removeEventListener('abort', stop)
    }
  }
}
