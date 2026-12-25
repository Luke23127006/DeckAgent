import type { SqlitePricingStore } from './pricing.store.ts'
import { preparePricing } from './pricing-layout.ts'
import type { PricingDeck, PricingSave } from '@deckagent/host-contracts'
import type { DesignSystemService } from './design-systems.service.ts'
import { DesignSystemError } from './design-systems.errors.ts'

export class PricingService {
  private opened?: SqlitePricingStore

  constructor(
    private readonly systems: DesignSystemService,
    private readonly open: () => SqlitePricingStore,
  ) {}

  private get store() {
    return (this.opened ??= this.open())
  }

  private system(id: string) {
    const item = this.systems.list().designSystems.find(entry => entry.id === id)
    if (!item) throw new DesignSystemError('DESIGN_SYSTEM_NOT_FOUND')
    if (item.origin !== 'custom') throw new DesignSystemError('DESIGN_SYSTEM_BUILT_IN')
    return item
  }

  list(id: string): PricingDeck {
    return this.store.read(id, this.system(id).version)
  }

  async save(id: string, request: PricingSave): Promise<PricingDeck> {
    const system = this.system(id)
    if (system.version !== request.designVersion) throw new DesignSystemError('DESIGN_SYSTEMS_STALE')
    const deck = this.store.read(id, system.version)
    if (this.store.isRepeat(id, request)) return deck
    const previous = deck.slides.find(item => item.id === request.id)
    if (request.version !== deck.version || (previous?.revision ?? 0) !== request.revision)
      throw new DesignSystemError('DESIGN_SYSTEMS_STALE')
    const layout = request.layout === 'auto' ? (previous?.layout ?? deck.layout) : request.layout
    const content = await preparePricing(layout, request.content)
    const slide = {
      id: request.id,
      revision: request.revision + 1,
      layout,
      content,
      theme: previous?.theme ?? system.theme,
    }
    const slides = previous ? deck.slides.map(item => (item.id === slide.id ? slide : item)) : [...deck.slides, slide]
    const preferred = previous?.layout === layout ? deck.layout : layout
    return this.store.save(id, request, { ...deck, slides, version: deck.version + 1, layout: preferred })
  }
}
