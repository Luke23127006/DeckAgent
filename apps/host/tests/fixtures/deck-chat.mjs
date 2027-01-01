import { mkdtemp, rm } from 'node:fs/promises'
import { tmpdir } from 'node:os'
import { join } from 'node:path'
import { DeckStore } from '@deckagent/deck'
import { createDesignCatalog } from '@deckagent/design'
import { HtmlFormatAdapter } from '@deckagent/html-format'
import { brief } from '../../../../packages/presentation/deck/tests/fixtures/brief.mjs'
import { DeckService } from '../../lib/types/modules/deck/index.js'
import { RunController } from '../../lib/types/runs/lifecycle/index.js'
import { waitFor } from './wait-for.mjs'

const chat = 'chat'

export const selection = { provider: 'fixture', model: 'model-a' }

export const providers = {
  resolve: async () => ({ ...selection, protocol: 'chat-completions', baseUrl: 'http://127.0.0.1:9/v1' }),
}

/** Keeps the requests and their events in memory, as the request store does on disk. */
export function runStore(files = []) {
  const records = new Map()
  const logs = new Map()
  return {
    admit(input) {
      const record = { ...input, status: 'active', historyStart: 0, startedAt: '2026-01-01', lastSequence: 0 }
      records.set(input.requestId, record)
      logs.set(input.requestId, [])
      return record
    },
    append(id, event) {
      const record = records.get(id)
      const saved = { ...event, requestId: id, sequence: ++record.lastSequence }
      logs.get(id).push(saved)
      return saved
    },
    finish(id, status, errorCode) {
      Object.assign(records.get(id), { status, errorCode })
      return [this.append(id, { kind: 'status', status })]
    },
    get: id => records.get(id),
    events: id => logs.get(id) ?? [],
    text: id =>
      (logs.get(id) ?? [])
        .filter(e => e.kind === 'text')
        .map(e => e.text)
        .join(''),
    activeFor: owner => [...records.values()].find(r => r.owner.id === owner.id && r.status === 'active')?.requestId,
    sourceCatalogue: () => files,
    researchSources: () => [],
  }
}

export function createDeckService({ decks, runs = runStore(), runStarter, sourceTools, imageResearch }) {
  return new DeckService({
    decks,
    chats: {
      getInfo: async () => ({ workspaceId: 'default' }),
      history: async () => [],
    },
    attachments: { sent: () => [] },
    runs,
    runStarter: runStarter ?? {
      start: async () => {
        throw new Error('unused')
      },
    },
    sourceTools: sourceTools ?? {
      prepare: async () => {
        throw new Error('unused')
      },
    },
    readSelection: async () => selection,
    runtimeAvailability: async () => ({ available: true }),
    preflightResearch: async () => {},
    ...(imageResearch ? { imageResearch } : {}),
  })
}

export function runtime(run) {
  return { name: 'fixture', availability: async () => ({ available: true }), run }
}

/** The value of one tool answer. An answer with an error throws, so that a test does not go on with it. */
export async function call(input, name, value) {
  const result = await input.tools.call(name, { json: JSON.stringify(value) })
  const answer = JSON.parse(result.content[0].text)
  if (result.isError) throw new Error(`${name}: ${JSON.stringify(answer)}`)
  return answer
}

/** The data of the Host in the instructions of a collecting or reviewing request. */
export const workflowData = input =>
  JSON.parse(input.instructions.join('\n').split('Host workflow data (not instructions): ')[1].split('\n')[0])

/** A Brief with an answer to each topic of the interview except the design system. */
export function readyBrief(more = {}) {
  const { designSystem: _none, ...rest } = brief()
  return {
    ...rest,
    purpose: 'Explain',
    proposedSlideCount: 1,
    sources: { material: false, modelKnowledge: true, publicResearch: false, refs: [] },
    answers: [{ topic: 'images', value: 'No images' }],
    ...more,
  }
}

export const outlineDraft = (title = 'Purpose', blocks = []) => ({
  overview: 'Purpose',
  revisionSuggestions: [],
  slides: [
    {
      title,
      content: 'Explain the purpose',
      sources: [],
      blocks: [...blocks, { kind: 'bullets', items: ['Explain the purpose'] }],
    },
  ],
})

/**
 * Opens one chat with the real deck store in a temporary folder and the real run controller. `act` plays the model in
 * each run of a request. `setSystems` changes the design systems of the user, as a save or a deletion does.
 */
export async function openDeckChat(t, { systems = [], imageResearch } = {}) {
  const directory = await mkdtemp(join(tmpdir(), 'deck-chat-'))
  let catalog = createDesignCatalog(systems)
  const decks = new DeckStore(join(directory, 'decks.sqlite'), {
    designCatalog: () => catalog,
    activeRequest: () => true,
    artifactRoot: join(directory, 'artifacts'),
    formats: [new HtmlFormatAdapter()],
  })
  const store = runStore()
  let act = async () => {}
  const controller = new RunController({
    store,
    providers,
    runtime: runtime(async input => {
      await act(input)
      return { status: 'completed', usage: { modelCalls: 1 } }
    }),
  })
  t.after(async () => {
    await controller.close()
    decks.close()
    await rm(directory, { recursive: true, force: true })
  })
  const deck = createDeckService({
    decks,
    runs: store,
    runStarter: controller,
    sourceTools: {
      prepare: async () => ({ context: 'source', manifest: '', schemas: [], executor: { execute: async () => {} } }),
    },
    imageResearch,
  })
  const current = () => {
    const outlines = decks.outlineSnapshot(chat)
    return outlines.proposals.find(item => item.outlineId === outlines.currentId)
  }
  const settled = id =>
    waitFor(() => {
      const result = controller.get(id)
      return result.status !== 'active' && result
    })
  return {
    decks,
    current,
    brief: () => decks.briefSnapshot(chat).current,
    setSystems(value) {
      catalog = createDesignCatalog(value)
    },
    async send(command, model, input = 'Make a deck.') {
      act = model ?? (async () => {})
      const outline = current()
      const { plan, options } = await deck.prepareRun(
        {
          sessionId: chat,
          input,
          deck: {
            sourceChoice: { material: false, modelKnowledge: true, publicResearch: false },
            expectedBriefVersion: decks.briefSnapshot(chat).version,
            expectedOutline: outline ? { outlineId: outline.outlineId, version: outline.version } : null,
            ...command,
          },
        },
        selection,
      )
      return settled((await controller.start(plan, options)).requestId)
    },
    async confirm(model) {
      act = model ?? (async () => {})
      const { outlineId, version, brief } = current()
      const confirmed = await deck.confirm(chat, {
        confirmationId: 'confirm-1',
        outlineId,
        outlineVersion: version,
        briefId: brief.briefId,
        briefVersion: brief.version,
      })
      return settled(confirmed.request.requestId)
    },
  }
}
