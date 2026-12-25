import { createHash } from 'node:crypto'
import type { PricingContent, PricingLayout } from '@deckagent/host-contracts'
import type { Pin } from './resource-graph.ts'
import { prepareResource } from './resource-workflow.ts'
import { DesignSystemError } from './design-systems.errors.ts'

const output = { format: 'html', renderer: 'pricing-v1', profile: 'wide', editable: [], fallback: false } as const
const shape = { intent: 'pricing', slot: 'plans', ratio: '16:9' }

const recipe = (layout: PricingLayout) =>
  Buffer.from(JSON.stringify({ ...shape, renderer: output.renderer, layout, count: 3 }))

export function pricingPin(layout: PricingLayout): Pin {
  return {
    ref: { origin: 'local', id: 'pricing-' + layout, version: 1 },
    digest: createHash('sha256').update(recipe(layout)).digest('hex'),
  }
}

export async function preparePricing(layout: PricingLayout, content: PricingContent) {
  const plans = content.plans.map((plan, index) => ({ ...plan, id: 'plan-' + index }))
  const slots = {
    title: content.title,
    ratio: shape.ratio,
    plans,
    ...(content.featured === null ? {} : { featured: 'plan-' + content.featured }),
  }
  const pin = pricingPin(layout)
  const bytes = recipe(layout)
  const result = await prepareResource(
    { ...shape, count: plans.length, outputs: [output] },
    slots,
    [{ ...pin, ...shape, ...output, editable: [], min: 3, max: 3, state: 'passed', variant: layout }],
    async () => ({ status: 503, rows: [] }),
    async ref =>
      ref.id === pin.ref.id && ref.origin === pin.ref.origin && ref.version === pin.ref.version
        ? { bytes, children: [] }
        : null,
    { nodes: 1, depth: 1, bytes: bytes.length },
  )
  if (result.status !== 'ready') throw new DesignSystemError('DESIGN_SYSTEMS_UNREADABLE')
  const featured = result.data.items.findIndex(item => item.featured)
  return {
    title: result.data.title,
    featured: featured === -1 ? null : featured,
    plans: result.data.items.map(({ label, value, unit }) => ({ label, value, unit })),
  }
}
