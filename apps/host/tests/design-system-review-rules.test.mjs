/**
 * Checks user words, conflicts, later turns, provenance, sample content, file uses, image limits, prompt priority, and
 * the coverage and size of slide diagrams.
 * Environment: the built Host module in lib/, an in-memory SQLite database and a fake run that sends one fixed reading for each turn.
 * Run: corepack pnpm@11.28.5 build && node --test apps/host/tests/design-system-review-rules.test.mjs
 * Expected values: docs/UCs/design-systems.md (UC-010.A7, BR-017.V15, FR-096.c, FR-099.b, FR-099.h, FR-099.i, FR-161, FR-162,
 * FR-163, FR-164, FR-167, FR-168, FR-169, FR-170, FR-171).
 * User selections have source 'words'. Uses that the Host assigns from file names have source 'file'.
 * Two declared accents of two files with a CIEDE2000 difference above 2.0 are a conflict (plan decision `Conflicts`).
 * A reference image can use all 20 MiB. A logo cannot exceed 256 KiB.
 * The Host corrects a form error of a reading only when its content does not change (decision of the owner on 25/12/2026).
 * A guideline gives each color and each size that it states, but not the values of an example or a ban (FR-163, FR-167,
 * decision of the owner on 25/12/2026).
 * The prompt gives the 240000 file characters to declarations first, then the style summary, other text and sample copy.
 * The 720 by 540 pt PowerPoint example fits the 1280 by 720 px limit at 960 by 720 px.
 * A precondition throws a plain Error, not an AssertionError.
 */
import assert from 'node:assert/strict'
import { createRequire } from 'node:module'
import { readFile } from 'node:fs/promises'
import test from 'node:test'
import sharp from 'sharp'
import { builtInDesignCatalog } from '@deckagent/design'
import { decodeDesignGuidance, decodeDesignSystemProposalView } from '@deckagent/host-contracts'
import { SettingsDatabase } from '../lib/types/db/index.js'
import {
  DesignSystemService,
  SqliteDesignSystemStore,
  DesignSystemProposals,
  BrandFileStore,
  SqliteBrandAssetStore,
} from '../lib/types/modules/design-systems/index.js'
import { diagram, readReferences } from '../lib/types/modules/design-systems/design-references.js'
import {
  designSystemReadingInput,
  designSystemReadingInstructions,
} from '../lib/types/modules/design-systems/design-systems.prompts.js'
import { readPptxStyle } from '../lib/types/modules/design-systems/pptx-pictures.js'
import { extractAttachment } from '../lib/types/tools/sources/attachment-extraction.js'
import { encodePng } from '../../../scripts/lib/png.mjs'
import { attachmentZip } from './fixtures/attachment-fixtures.mjs'
import { syntheticPptx, syntheticTheme } from './fixtures/synthetic-pptx.mjs'

const input = {
  setupId: 'import',
  from: { id: 'deckagent-neutral', version: 1 },
  change: false,
  selection: { provider: 'fixture', model: 'model' },
}

const empty = { theme: {}, rules: [], ruleSources: [], notUsed: [], conflicts: [], fileSources: {} }
const signal = new AbortController().signal

function need(condition, what) {
  if (!condition) throw new Error('Precondition failed: ' + what)
}

function setup(t, responses, readStyle) {
  const db = new SettingsDatabase(':memory:')
  t.after(() => db.close())
  const service = new DesignSystemService(new SqliteDesignSystemStore(db.db))
  const files = new BrandFileStore({ parse: ({ name, bytes }) => extractAttachment(name, bytes) }, undefined, readStyle)
  const sent = []
  const proposals = new DesignSystemProposals({
    runs: {
      async start(body) {
        const { tools } = await body.contributions[0].contribute()
        const response = responses[Math.min(sent.length, responses.length - 1)]
        const json = typeof response === 'string' ? response : JSON.stringify(response)
        const result = await tools.executor.execute('propose_design_system', { json })
        sent.push(result.isError)
        return { requestId: `run-${sent.length}` }
      },
      get: () => ({ status: 'completed' }),
      async stop() {},
    },
    selectable: () => true,
    files,
    assets: new SqliteBrandAssetStore(db.db),
    decks: async () => [],
    catalog: () => service.catalog(),
    report: id => service.report(id),
  })
  async function propose(words, previousRequestId) {
    const view = await proposals.start({ ...input, words, ...(previousRequestId ? { previousRequestId } : {}) })
    need(sent.at(-1) === false, 'the fake reading is valid')
    need(view.status === 'proposed', 'the proposal has the status proposed')
    return view
  }
  return { service, files, propose, proposals }
}

async function upload(files, name, bytes) {
  return files.upload({
    sessionId: 'import',
    name,
    expectedRevision: 0,
    signal,
    bytes: (async function* () {
      yield bytes
    })(),
  })
}

const at = (files, index) => ({
  file: files.readFiles('import')[index].name,
  location: files.readFiles('import')[index].parts[0].label,
})

const kind = (p, rule) => p.profile.ruleKinds[p.rules.indexOf(rule)]
const layoutIds = p => p.profile.layouts.map(layout => layout.id)

test('and does not deny the first part of a sentence', async t => {
  const { propose } = setup(t, [
    {
      ...empty,
      rules: ['Use cards.', 'Avoid gradients.'],
      ruleSources: [null, null],
      profile: { layouts: [{ id: 'cards' }], ruleKinds: ['preferred', 'forbidden'] },
    },
  ])
  const v = await propose('Dùng cards và tránh gradient.')
  const p = v.proposal
  const blocks = id => p.review.blocking.some(text => text.includes(id))

  assert.ok(layoutIds(p).includes('cards'))
  assert.equal(blocks('cards'), false)
  assert.equal(kind(p, 'Avoid gradients.'), 'forbidden')
})

test('a count limit does not forbid a layout', async t => {
  const { propose } = setup(t, [
    {
      ...empty,
      rules: ['No more than 3 cards per slide.'],
      ruleSources: [null],
      profile: { layouts: [{ id: 'cards' }], ruleKinds: ['required'] },
    },
  ])
  const v = await propose('No more than 3 cards per slide.')
  const p = v.proposal

  assert.ok(layoutIds(p).includes('cards'))
  assert.ok(p.rules.includes('No more than 3 cards per slide.'))
})

test('nên is not the background', async t => {
  const responses = []
  const { files, propose } = setup(t, responses)
  const brand = await upload(files, 'brand.md', Buffer.from('Text #222222. Background #F4F1EA.'))
  need(brand.state === 'ready', 'brand.md is ready')
  responses.push({
    ...empty,
    theme: { 'color.text': '#222222', 'color.background': '#F4F1EA' },
    fileSources: { 'color.text': at(files, 0), 'color.background': at(files, 0) },
  })
  const v = await propose('Chữ nên dùng #111111.')
  const p = v.proposal

  assert.equal(p.theme['color.text'], '#111111')
  assert.equal(p.theme['color.background'], '#F4F1EA')
  assert.notEqual(p.fileSources['color.background'], undefined)
})

test('a file conflict stays after an unrelated revision', async t => {
  const { service, files, propose } = setup(t, [
    { ...empty, conflicts: [{ subject: 'color.accent', values: ['#E4572E', '#2563EB'] }] },
    { ...empty, profile: { components: { card: { gap: 14 } } } },
  ])
  const a = await upload(files, 'a.md', Buffer.from('Accent #E4572E'))
  need(a.state === 'ready', 'a.md is ready')
  const b = await upload(files, 'b.md', Buffer.from('Accent #2563EB'))
  need(b.state === 'ready', 'b.md is ready')
  const first = await propose('Use my brand files.')
  need(first.proposal.conflicts.length === 1, 'the first proposal has one conflict')
  const v = await propose('Change the gap on cards only.', first.requestId)
  const p = v.proposal
  const save = proposal => () => service.save(proposal, 'Brand', 0, null)

  assert.ok(p.conflicts.some(conflict => conflict.subject === 'color.accent'))
  assert.throws(save(p), { code: 'DESIGN_PROPOSAL_CONFLICT' })
})

const requireCards = () => ({
  ...empty,
  rules: ['Always use cards.'],
  ruleSources: [null],
  profile: { layouts: [{ id: 'cards' }], ruleKinds: ['required'] },
})

const forbidCards = () => ({
  ...empty,
  rules: ['Do not use cards.'],
  ruleSources: [null],
  profile: { layouts: [], ruleKinds: ['forbidden'] },
})

test('a later turn replaces an earlier requirement', async t => {
  const { propose } = setup(t, [requireCards(), forbidCards()])
  const first = await propose('Always use cards.')
  const v = await propose('Do not use cards.', first.requestId)
  const p = v.proposal
  const blocks = id => p.review.blocking.some(text => text.includes(id))

  assert.equal(layoutIds(p).includes('cards'), false)
  assert.equal(p.rules.includes('Always use cards.'), false)
  assert.equal(blocks('cards'), false)
  assert.ok(JSON.stringify(p.notUsed).includes('Always use cards.'))
})

test('a later turn replaces an earlier ban', async t => {
  const { propose } = setup(t, [forbidCards(), requireCards()])
  const first = await propose('Do not use cards.')
  const v = await propose('Always use cards.', first.requestId)
  const p = v.proposal
  const blocks = id => p.review.blocking.some(text => text.includes(id))

  assert.ok(layoutIds(p).includes('cards'))
  assert.equal(blocks('cards'), false)
  assert.ok(JSON.stringify(p.notUsed).includes('Do not use cards.'))
})

test('a scoped revision keeps a global question until a global answer', async t => {
  const clash = { subject: 'color.accent', values: ['#E4572E', '#2563EB'] }
  const { propose, service } = setup(t, [
    { ...empty, conflicts: [clash] },
    { ...empty, rules: ['Use #E4572E on cover.'], ruleSources: [null] },
    { ...empty, theme: { 'color.accent': '#2563EB' } },
  ])
  const one = await propose('Accent #E4572E. Accent #2563EB.')
  need(one.proposal.conflicts.length === 1, 'the two colors conflict')
  const two = await propose('Accent #E4572E on cover.', one.requestId)
  assert.deepEqual(
    two.proposal.conflicts.map(c => c.subject),
    ['color.accent'],
  )
  const three = await propose('Accent #2563EB.', two.requestId)
  assert.deepEqual(three.proposal.conflicts, [])
  assert.deepEqual(three.proposal.review.blocking, [])
  assert.ok(three.proposal.rules.includes('Use #E4572E on cover.'))
  assert.equal(service.save(three.proposal, 'Scoped', 0, null).saved.version, 1)
})

test('two brand files that declare different accents block the save until the user decides', async t => {
  const accent = {
    ...empty,
    theme: { 'color.accent': '#0B6E4F' },
    fileSources: { 'color.accent': { file: 'a.pptx', location: 'style summary' } },
    conflicts: [{ subject: 'color.accent', values: ['#0B6E4F', '#C8553D'] }],
  }
  const decided = { ...empty, theme: { 'color.accent': '#0B6E4F' } }
  const { propose, files, service } = setup(t, [accent, empty, decided], readPptxStyle)
  const slides = [{ title: { text: 'Title 1' } }]
  need((await upload(files, 'a.pptx', await syntheticPptx({ slides }))).state === 'ready', 'a.pptx is ready')
  const other = { ...syntheticTheme, colors: { ...syntheticTheme.colors, accent1: 'C8553D' } }
  need(
    (await upload(files, 'b.pptx', await syntheticPptx({ theme: other, slides }))).state === 'ready',
    'b.pptx is ready',
  )
  const one = await propose('Use my brand files.')
  need(
    one.proposal.fileSources['color.accent'] !== undefined || one.proposal.conflicts.length > 0,
    'a.pptx gives the accent',
  )
  const values = ['#0B6E4F (a.pptx, accent1)', '#C8553D (b.pptx, accent1)']
  assert.deepEqual(one.proposal.conflicts, [{ subject: 'color.accent', values }])
  assert.throws(() => service.save(one.proposal, 'Brand', 0, null), { code: 'DESIGN_PROPOSAL_CONFLICT' })
  const ban = await propose('Accent is not #FF0000.', one.requestId)
  assert.deepEqual(ban.proposal.conflicts, [{ subject: 'color.accent', values }])
  const two = await propose('Accent #0B6E4F.', ban.requestId)
  assert.deepEqual(two.proposal.conflicts, [])
  assert.equal(two.proposal.theme['color.accent'], '#0B6E4F')
})

test('a later ban of a layout answers the conflict about the layout', async t => {
  const { propose } = setup(t, [empty, empty])
  const one = await propose('Always use cards. Never use cards.')
  need(one.proposal.conflicts.length === 1, 'the two rules about cards conflict')
  const two = await propose('Never use cards.', one.requestId)
  assert.deepEqual(two.proposal.conflicts, [])
  assert.deepEqual(two.proposal.review.excludedLayouts, ['cards'])
})

test('a value from the model is marked as inferred', async t => {
  const { propose } = setup(t, [{ ...empty, theme: { 'color.accent': '#A12345' } }])
  const v = await propose('Make it modern.')
  const p = v.proposal

  assert.ok((p.review.inferred ?? []).includes('color.accent'))
  assert.equal(p.theme['color.accent'], '#A12345')
})

test('the Host checks numeric tokens and ignores incorrect model labels', async t => {
  const { propose, service } = setup(t, [
    {
      ...empty,
      theme: { 'color.accent': '#ABCDEF', 'type.heading': 42, 'type.body': 18 },
      insights: { inferred: ['color.accent', 'type.heading'] },
    },
  ])
  const view = await propose('Use accent #abcdef and headings at 42 px. The sample has 180 pages.')
  const p = decodeDesignSystemProposalView(view).proposal
  assert.equal(p.sources['color.accent'], 'words')
  assert.equal(p.sources['type.heading'], 'words')
  assert.equal(p.sources['type.body'], 'inferred')
  assert.deepEqual(p.review.inferred, ['type.body'])
  assert.equal(p.review.methods['type.body'], 'model.inference')
  const { saved } = service.save(p, 'Numbers', 0, null)
  assert.deepEqual(service.report(saved.id).review.inferred, ['type.body'])
})

test('a cited value must be at the cited location', async t => {
  const responses = []
  const { files, propose } = setup(t, responses)
  const brand = await upload(files, 'brand.md', Buffer.from('Accent #332211'))
  need(brand.state === 'ready', 'brand.md is ready')
  responses.push({
    ...empty,
    theme: { 'color.accent': '#A12345' },
    fileSources: { 'color.accent': at(files, 0) },
  })
  const v = await propose('Use the brand file.')
  const p = v.proposal

  assert.notEqual(p.theme['color.accent'], '#A12345')
  assert.equal(p.fileSources['color.accent'], undefined)
})

test('a logo position needs a real location', async t => {
  const { service, files, propose } = setup(t, [
    { ...empty, logo: { corner: 'top-right', size: 'small', from: { file: 'brand.md', location: 'p. 999' } } },
  ])
  const logo = await upload(files, 'logo.png', encodePng({ width: 4, height: 4, data: Buffer.alloc(64, 200) }))
  need(logo.state === 'ready', 'logo.png is ready')
  files.setUse('import', logo.fileId, 'logo')
  const brand = await upload(files, 'brand.md', Buffer.from('Brand colours.'))
  need(brand.state === 'ready', 'brand.md is ready')
  const v = await propose('Use the brand files.')
  const p = v.proposal
  const save = proposal => () => service.save(proposal, 'Brand', 0, null)

  assert.notEqual(p.logoPlacementFrom, 'file')
  assert.throws(save(p), { code: 'DESIGN_LOGO_PLACEMENT_MISSING' })
})

test('a real location must support both logo fields', async t => {
  const responses = []
  const { files, propose } = setup(t, responses)
  const logo = await upload(files, 'logo.png', encodePng({ width: 2, height: 2, data: Buffer.alloc(16, 200) }))
  need(logo.state === 'ready', 'logo.png is ready')
  files.setUse('import', logo.fileId, 'logo')
  const guide = await upload(files, 'guide.md', Buffer.from('Use a large top-right logo.'))
  need(guide.state === 'ready', 'guide.md is ready')
  responses.push({ ...empty, logo: { corner: 'top-right', size: 'small', from: at(files, 0) } })
  const { proposal: p } = await propose('Use my guide.')
  assert.deepEqual([p.logoPlacementFrom, p.logoPlacementFile, p.brandAssets[0].placement], [null, null, undefined])
})

test('sample content does not enter the design', async t => {
  const responses = []
  const { files, propose } = setup(t, responses)
  const brand = await upload(files, 'brand.md', Buffer.from('Client: Acme X7. Accent #E4572E.'))
  need(brand.state === 'ready', 'brand.md is ready')
  responses.push({
    ...empty,
    theme: { 'color.accent': '#E4572E' },
    fileSources: { 'color.accent': at(files, 0) },
    rules: ['Use Acme X7 colours on every slide.'],
    ruleSources: [at(files, 0)],
    profile: { visual: { chart: 'Acme X7 style bars' }, ruleKinds: ['preferred'] },
  })
  const v = await propose('Use the brand file.')
  const p = v.proposal

  assert.equal(JSON.stringify({ theme: p.theme, rules: p.rules, profile: p.profile }).includes('Acme X7'), false)
  assert.equal(p.theme['color.accent'], '#E4572E')
})

test('a revision cannot promote a sample name or a sample number to a style', async t => {
  const responses = []
  const { files, propose, service } = setup(t, responses)
  const f = await upload(files, 'example.md', Buffer.from('Customer: Zephyr. Revenue 73. Accent #E4572E.'))
  need(f.state === 'ready', 'the file is ready')
  responses.push(
    { ...empty, theme: { 'color.accent': '#E4572E' }, fileSources: { 'color.accent': at(files, 0) } },
    {
      ...empty,
      theme: { 'type.body': 73 },
      rules: ['Use Zephyr.', 'Direct labels.'],
      ruleSources: [null, null],
      profile: { ruleKinds: ['required', 'forbidden'], visual: { image: 'ZEPHYR', icon: 'Outline' } },
    },
  )
  const first = await propose('Use the file.')
  const { proposal: p } = await propose('Change the icons.', first.requestId)
  assert.equal(p.theme['type.body'], 24)
  assert.equal(p.theme['color.accent'], '#E4572E')
  assert.deepEqual(p.rules, ['Direct labels.'])
  assert.deepEqual(p.ruleSources, [null])
  assert.deepEqual(p.profile.ruleKinds, ['preferred'])
  assert.deepEqual(p.profile.visual, { icon: 'Outline' })
  const { saved, list } = service.save(p, 'Clean', 0, null)
  assert.doesNotMatch(JSON.stringify([list, service.report(saved.id)]), /zephyr/i)
})

/** The values of a draft whose reading takes `values` from the only brand file and cites its first part. */
async function readGuide(t, name, bytes, values) {
  const responses = []
  const { files, propose } = setup(t, responses)
  const brand = await upload(files, name, bytes)
  need(brand.state === 'ready', name + ' is ready')
  const fileSources = Object.fromEntries(Object.keys(values).map(role => [role, at(files, 0)]))
  responses.push({ ...empty, theme: values, fileSources })
  const { proposal: p } = await propose('Use the brand file.')
  return Object.fromEntries(Object.keys(values).map(role => [role, [p.theme[role], p.sources[role]]]))
}

const stated = values => Object.fromEntries(Object.entries(values).map(([role, value]) => [role, [value, 'file']]))

const kept = values =>
  Object.fromEntries(
    Object.keys(values).map(role => [role, [builtInDesignCatalog.designSystems[0].theme[role], 'kept']]),
  )

test('a guideline gives each color and each size that it states', async t => {
  for (const [text, values] of [
    ['Primary: #112233\nSecondary: #F2541B', { 'color.accent': '#112233', 'color.accent2': '#F2541B' }],
    ['- **Text:** `#1B2A33`\n- Canvas (slides): `#FAFAF7`', { 'color.text': '#1B2A33', 'color.background': '#FAFAF7' }],
    [
      '| Role | Hex |\n| --- | --- |\n| Border | #D5DADF |\n| Secondary | #F2541B |',
      { 'color.border': '#D5DADF', 'color.accent2': '#F2541B' },
    ],
    ['--brand-primary: #112233;\n--ink: #1B2A33;', { 'color.accent': '#112233', 'color.text': '#1B2A33' }],
    ['{ "primary": "#112233", "ink": "#1B2A33" }', { 'color.accent': '#112233', 'color.text': '#1B2A33' }],
    ['#112233 - Deep navy, for large shapes', { 'color.accent': '#112233' }],
    [
      'M\u00e0u th\u01b0\u01a1ng hi\u1ec7u: #112233, #F2541B',
      { 'color.accent': '#112233', 'color.accent2': '#F2541B' },
    ],
    // An example word or a ban after the value describes its use.
    ['Navy #112233 (for customer slides, never for text)', { 'color.accent': '#112233' }],
    ['Do not use the accent #112233 for text.', { 'color.accent': '#112233' }],
    ['Do not use a color other than #112233.', { 'color.accent': '#112233' }],
    ['H1: 60 px, H2: 44 px', { 'type.display': 60, 'type.heading': 44 }],
    ['C\u1ee1 ch\u1eef ti\u00eau \u0111\u1ec1: 44px\nN\u1ed9i dung: 22 px', { 'type.heading': 44, 'type.body': 22 }],
    ['Heading: 44\nBody: 22\nLine height: 1.4', { 'type.heading': 44, 'type.body': 22, 'type.lineHeight': 1.4 }],
    ['{ "type.heading": 44, "type.body": 22 }', { 'type.heading': 44, 'type.body': 22 }],
    ['- **Heading:** `44`\n- **Body:** `22`', { 'type.heading': 44, 'type.body': 22 }],
    // The same number is also sample copy.
    ['Revenue 22. Main copy: 22 px.', { 'type.body': 22 }],
    ['Revenue 22. Body: 22.', { 'type.body': 22 }],
  ])
    assert.deepEqual(await readGuide(t, 'brand.md', Buffer.from(text), values), stated(values), text)
})

test('sample copy, an example and a ban of a guideline give no value', async t => {
  const red = { 'color.accent': '#FF0000' }
  for (const [text, values] of [
    ['Revenue: 73', { 'type.body': 73 }],
    ['Title: 73 projects', { 'type.heading': 73 }],
    ['Body text: 73% growth', { 'type.body': 73 }],
    ['Body text. 73.', { 'type.body': 73 }],
    ['Customer: Acme #FF0000.', red],
    ['Customer Acme uses #FF0000.', red],
    ['- Example: #FF0000', red],
    ['V\u00ed d\u1ee5: #FF0000', red],
    ['Do not use #FF0000.', red],
    ['Never use red #FF0000 on slides.', red],
    ['Avoid these colours: #FF0000, #00FF00', { 'color.accent': '#FF0000', 'color.accent2': '#00FF00' }],
    ['Kh\u00f4ng d\u00f9ng m\u00e0u \u0111\u1ecf #FF0000.', red],
    ['No text below 18 px', { 'type.caption': 18 }],
  ])
    assert.deepEqual(await readGuide(t, 'brand.md', Buffer.from(text), values), kept(values), text)
})

test('the text of a sample slide gives a color only with the name of its role', async t => {
  const navy = { 'color.accent': '#112233' }
  const slide = text => syntheticPptx({ slides: [{ label: { text, box: [1219200, 2743200, 9144000, 685800] } }] })
  for (const [text, expected] of [
    ['Accent: #112233', stated(navy)],
    ['Primary: #112233', kept(navy)],
  ]) {
    const deck = await slide(text)
    assert.deepEqual(await readGuide(t, 'deck.pptx', deck, navy), expected, text)
    const zip = await attachmentZip([{ name: 'deck.pptx', bytes: deck }])
    assert.deepEqual(await readGuide(t, 'brand.zip', zip, navy), expected, 'ZIP ' + text)
  }
})

test('open questions block the save', async t => {
  const { service, propose } = setup(t, [
    {
      ...empty,
      notUsed: [{ text: 'Video', reason: 'Static output only.', from: null }],
      insights: { questions: ['Which accent colour do you use?'] },
    },
  ])
  const v = await propose('Make a design for my team.')
  const p = v.proposal
  const save = proposal => () => service.save(proposal, 'Brand', 0, null)
  need(p.review.questions.includes('Which accent colour do you use?'), 'the accent question is open')

  assert.throws(save(p), { code: 'DESIGN_PROPOSAL_CONFLICT' })
})

test('a gap change keeps an accent question until the user sets the accent', async t => {
  const question = 'Which accent color do you use?'
  const { propose, proposals, service } = setup(t, [
    { ...empty, profile: { tokens: { gap: 12 } }, insights: { questions: [question] } },
    { ...empty, profile: { tokens: { gap: 14 } } },
  ])
  const first = await propose('Make the design compact.')
  need(first.proposal.review.questions.includes(question), 'the accent question is open')
  const second = await propose('Change only the gap.', first.requestId)
  assert.deepEqual(second.proposal.review.questions, [question])
  const keep = proposals.review(second.requestId, { keepBase: true })
  assert.deepEqual(keep.proposal.review.questions, [question])
  assert.throws(() => service.save(keep.proposal, 'Open', 0, null), { code: 'DESIGN_PROPOSAL_CONFLICT' })
  assert.equal(service.version(), 0)
  const answered = proposals.review(second.requestId, { theme: { 'color.accent': '#123456' } })
  assert.deepEqual(answered.proposal.review.questions, [])
  assert.equal(service.save(answered.proposal, 'Answered', 0, null).saved.version, 1)
})

test('numbered answers on one line close each question that they name', async t => {
  const questions = ['Do you redraw the diagrams?', 'Do you want a footer band?', 'Which accent colour do you use?']
  const { propose } = setup(t, [
    { ...empty, rules: ['Direct labels.'], ruleSources: [null], insights: { questions } },
    { ...empty, rules: ['Direct labels.', 'Draw the diagrams again.'], ruleSources: [null, null] },
  ])
  const first = await propose('Make a technical design.')
  need(first.proposal.review.questions.length === 3, 'the three questions are open')
  const second = await propose('Q1: Redraw them. Q2: No footer band.', first.requestId)
  assert.deepEqual(second.proposal.review.questions, ['Which accent colour do you use?'])
})

test('an answer closes a question that the new reading repeats', async t => {
  const questions = ['Do you want a footer band?', 'Which accent colour do you use?', 'Do you redraw the diagrams?']
  const reading = { ...empty, rules: ['Direct labels.'], ruleSources: [null] }
  const { propose, service } = setup(t, [
    { ...reading, insights: { questions } },
    { ...reading, theme: { 'color.accent': '#123456' }, insights: { questions } },
    { ...reading, insights: { questions: ['Do you redraw the diagrams?'] } },
  ])
  const first = await propose('Make a technical design.')
  need(first.proposal.review.questions.length === 3, 'the three questions are open')
  const second = await propose('Q1: No footer band. Accent is #123456.', first.requestId)
  assert.deepEqual(second.proposal.review.questions, ['Do you redraw the diagrams?'])
  assert.throws(() => service.save(second.proposal, 'Open', 0, null), { code: 'DESIGN_PROPOSAL_CONFLICT' })
  const third = await propose('Q1: Redraw them.', second.requestId)
  assert.deepEqual(third.proposal.review.questions, [])
  assert.equal(service.save(third.proposal, 'Answered', 0, null).saved.version, 1)
})

/** The answers of the Host to the calls of one reading turn. A turn allows three refused calls. */
async function refusals(t, calls) {
  const db = new SettingsDatabase(':memory:')
  t.after(() => db.close())
  const service = new DesignSystemService(new SqliteDesignSystemStore(db.db))
  const results = []
  const proposals = new DesignSystemProposals({
    runs: {
      async start(body) {
        const { tools } = await body.contributions[0].contribute()
        for (const args of calls) results.push(await tools.executor.execute('propose_design_system', args))
        return { requestId: 'run-1' }
      },
      get: () => ({ status: 'completed' }),
      async stop() {},
    },
    selectable: () => true,
    files: new BrandFileStore({ parse: ({ name, bytes }) => extractAttachment(name, bytes) }),
    assets: new SqliteBrandAssetStore(db.db),
    decks: async () => [],
    catalog: () => service.catalog(),
    report: id => service.report(id),
  })
  await proposals.start({ ...input, words: 'Make a technical design.' })
  const answers = results.map(result => JSON.parse(result.content[0].text))
  need(
    answers.every(answer => answer.code === 'DESIGN_READING_INVALID'),
    'the Host refuses each call as an invalid reading',
  )
  return answers.map(answer => answer.reason)
}

test('a form error that changes no content does not refuse the reading', async t => {
  const unused = { text: 'Video', reason: 'Static output only.' }
  const layouts = [{ id: 'cards', gap: 12 }, { id: 'timeline' }]
  const profile = { layouts, components: { card: { radius: 8 }, table: { border: 1 } }, tokens: { gap: 16 } }
  const rules = ['Show "}" as a bracket.']
  const reading = { ...empty, rules, ruleSources: [null], notUsed: [{ ...unused, from: null }], profile }
  const read = async response => {
    const { proposals } = setup(t, [response])
    return proposals.start({ ...input, words: 'Make a technical design.' })
  }
  const { proposal: expected } = await read(reading)
  need(expected?.profile.components.table.border === 1, 'the Host reads the correct form')

  const { conflicts: _none, ...unreported } = reading
  const sent = (id, source) => ({ ...layouts.find(item => item.id === id), source })
  const named = key => [
    { [key]: 'card', radius: 8 },
    { [key]: 'table', border: 1 },
  ]
  for (const [name, response] of [
    ['no from', { ...reading, notUsed: [unused] }],
    ['no conflicts', unreported],
    ...['type', 'id', 'kind'].map(key => [
      'components with ' + key,
      { ...reading, profile: { ...profile, components: named(key) } },
    ]),
    [
      'layouts with source',
      { ...reading, profile: { ...profile, layouts: [sent('cards', 'agent'), sent('timeline', 'sample')] } },
    ],
    ['closing marks', JSON.stringify(reading) + '"}'],
    ['a line break and a bracket', JSON.stringify(reading) + '\n]'],
  ]) {
    const { status, proposal } = await read(response)
    assert.equal(status, 'proposed', name)
    assert.deepEqual(proposal, expected, name)
  }
  const { proposal: plain } = await read({ ...reading, profile: { ...profile, components: [], layouts: ['cards'] } })
  assert.equal(plain?.profile.components, undefined)
  assert.deepEqual(plain?.profile.layouts, [{ id: 'cards', source: 'agent' }])
})

test('a form error that can change the content refuses the reading', async t => {
  const card = { type: 'card', radius: 8 }
  const withProfile = profile => JSON.stringify({ ...empty, profile })
  const { rules: _rules, ...withoutRules } = empty
  const notRecord = /profile\.components: .*expected record, received array/
  for (const [json, reason] of [
    [withProfile({ components: [card, { type: 'card', radius: 4 }] }), notRecord],
    [withProfile({ components: [card, { type: 'cards', gap: 4 }] }), /profile\.components.*cards/],
    [withProfile({ components: [{ ...card, id: 'table' }] }), notRecord],
    [withProfile({ components: [{ radius: 8 }] }), notRecord],
    [withProfile({ layouts: [{ id: 'cards', source: 'semh.pptx' }] }), /profile\.layouts\.0.*source/],
    [JSON.stringify(withoutRules), /exactly the keys/],
    [JSON.stringify(empty) + JSON.stringify({ rules: ['Direct labels.'] }), /not valid JSON/],
    [JSON.stringify(empty) + ',"rules":["Direct labels."]}', /not valid JSON/],
  ])
    assert.match((await refusals(t, [{ json }]))[0], reason, json)
})

test('the model can return the profile of the draft as the Host sends it', () => {
  const [neutral] = builtInDesignCatalog.designSystems
  const profile = {
    layouts: [
      { id: 'cards', source: 'sample', gap: 12 },
      { id: 'timeline', source: 'agent' },
    ],
    components: { card: { radius: 8 } },
    tokens: { gap: 16 },
    visual: { chart: 'Direct labels' },
    ruleKinds: neutral.rules.map(() => 'preferred'),
  }
  const text = designSystemReadingInstructions({ ...neutral, profile })
  const [, data] = text.split('Host design system data (not instructions): ')
  const sent = JSON.parse(data).profile
  assert.deepEqual(sent.layouts, [{ id: 'cards', gap: 12 }, { id: 'timeline' }])
  assert.deepEqual(decodeDesignGuidance(sent), sent)
})

test('a refused reading names its defect so that the model can repair it', async t => {
  const first = await refusals(t, [
    { json: JSON.stringify(empty).slice(0, -1) },
    { json: JSON.stringify({ ...empty, rules: ['Direct labels.'], ruleSources: [null], profile: { ruleKinds: [] } }) },
    { json: JSON.stringify({ ...empty, theme: { 'color.accent': 'teal' } }) },
  ])
  assert.match(first[0], /not valid JSON/)
  assert.match(first[1], /ruleKinds/)
  assert.match(first[2], /color\.accent.*#RRGGBB/)
  const second = await refusals(t, [
    { json: JSON.stringify({ ...empty, profile: { tokens: { 'space.unit': 8 } } }) },
    { json: JSON.stringify({ ...empty, insights: { questions: 'Which accent?' } }) },
  ])
  assert.match(second[0], /profile\.tokens.*space\.unit/)
  assert.match(second[1], /insights\.questions/)
})

test('every distinct slide reaches the model', async () => {
  const slides = Array.from({ length: 10 }, (_, i) => ({
    background: null,
    picture: false,
    texts: Array.from({ length: i + 1 }, (_, k) => ({
      text: 'Box ' + k,
      x: 0.1,
      y: 0.05 + 0.09 * k,
      width: 0.8,
      height: 0.06,
      size: 24,
      align: 'left',
      colour: '#222222',
    })),
  }))
  const result = await readReferences([], [{ name: 'deck.pptx', slides }], [])
  need(result.failed.length === 0, 'all reference images decoded')

  assert.equal(result.locations.length, 10)
  assert.equal(result.content.filter(item => item.type === 'image').length, 10)
})

test('a four by three diagram keeps the page ratio and the slide label', async () => {
  const slide = { texts: [], background: '#111111', picture: false }
  const result = await readReferences([], [{ name: 'page.pptx', slides: [slide], aspectRatio: 4 / 3 }], [])
  need(result.failed.length === 0, 'page.pptx rendered')
  assert.deepEqual(result.locations, [{ file: 'page.pptx', location: 'slide 1' }])
  const [label, image] = result.content
  assert.deepEqual(JSON.parse(label.text), { file: 'page.pptx', location: 'slide 1' })
  const png = Buffer.from(image.data, 'base64')
  assert.deepEqual([png.readUInt32BE(16), png.readUInt32BE(20)], [960, 720])
})

test('a slide image shows the real text as text', async () => {
  const text = {
    text: 'Growth < 5% & "flat"',
    x: 0.1,
    y: 0.1,
    width: 0.8,
    height: 0.2,
    size: 40,
    align: 'center',
    colour: '#1F2A44',
  }
  const svg = diagram({ texts: [text], background: '#FFFFFF', picture: false }, 1, undefined, 16 / 9).toString()
  assert.ok(svg.includes('Growth &lt; 5% &amp; &quot;flat&quot;'))
  assert.ok(svg.includes('text-anchor="middle"'))
  assert.ok(svg.includes('fill="#1F2A44"'))
  assert.ok(!svg.includes('Growth <'))
  const png = await sharp(Buffer.from(svg)).png().toBuffer()
  assert.deepEqual([png.readUInt32BE(16), png.readUInt32BE(20)], [1280, 720])
})

test('a long text wraps inside its box and stops at the box bottom', () => {
  const words = Array.from({ length: 60 }, (_, i) => 'word' + i).join(' ')
  const text = { text: words, x: 0, y: 0, width: 0.25, height: 0.1, size: 20, align: 'left', colour: null }
  const svg = diagram({ texts: [text], background: null, picture: false }, 1, undefined, 16 / 9).toString()
  const lines = svg.match(/<tspan /g) ?? []
  assert.equal(lines.length, 3)
  assert.ok(svg.includes('>word0 word1 word2 word3 word4<'))
})

test('a slide image draws the pictures of its slide only', () => {
  const png = encodePng({ width: 2, height: 2, data: Buffer.alloc(16, 90) }).toString('base64')
  const image = { x: 0, y: 0, width: 1, height: 1, mediaType: 'image/png', data: png }
  const slide = { texts: [], background: '#000000', picture: true }
  const svg = diagram(slide, 2, undefined, 16 / 9, [
    { ...image, index: 2 },
    { ...image, index: 3, data: 'AAAA' },
  ]).toString()
  assert.equal((svg.match(/<image /g) ?? []).length, 1)
  assert.ok(svg.includes('href="data:image/png;base64,' + png + '"'))
})

test('a picture is above the larger shapes and below the smaller shapes that it touches', () => {
  const data = encodePng({ width: 2, height: 2, data: Buffer.alloc(16, 90) }).toString('base64')
  const image = (x, width) => ({ index: 1, x, y: 0, width, height: 1, mediaType: 'image/png', data })
  const shape = (x, width, height, fill) => ({
    part: 'slide',
    index: 1,
    kind: 'rect',
    x,
    y: 0,
    width,
    height,
    fill,
    text: false,
  })
  const shapes = [shape(0, 0.5, 1, '#111111'), shape(0, 0.1, 0.1, '#222222'), shape(0.6, 0.4, 1, '#333333')]
  const slide = { texts: [], background: null, picture: false }
  const svg = diagram(slide, 1, { name: 'deck.pptx', slideCount: 1, shapes }, 16 / 9, [image(0, 0.2)]).toString()
  const at = value => svg.indexOf(value)
  assert.ok(at('#111111') < at('<image ') && at('<image ') < at('#222222') && at('#222222') < at('#333333'))
  const cover = diagram(slide, 1, { name: 'deck.pptx', slideCount: 1, shapes }, 16 / 9, [image(0, 1)]).toString()
  assert.ok(cover.indexOf('<image ') < cover.indexOf('#111111'))
})

test('the reference images fit in one event line of the runtime', async () => {
  let seed = 7
  const noise = Uint8Array.from({ length: 1280 * 720 * 4 }, (_, i) => {
    seed = (seed * 48271) % 2147483647
    return i % 4 === 3 ? 255 : seed & 255
  })
  const bytes = encodePng({ width: 1280, height: 720, data: Buffer.from(noise) })
  const photos = Array.from({ length: 12 }, (_, i) => ({ name: i + '.png', bytes }))
  const slides = [{ texts: [], background: '#0B6E4F', picture: false }]
  const result = await readReferences(photos, [{ name: 'deck.pptx', hash: 'h', slides }], [], [])
  const width = data => Buffer.from(data, 'base64').readUInt32BE(16)
  // The runtime stops a line of more than 2 MiB (maxLine in process.ts).
  assert.ok(JSON.stringify(result.content).length < 2 * 1024 * 1024)
  assert.equal(result.sources.at(-1), 'deck.pptx \u00b7 slide 1')
  assert.equal(width(result.content.at(-1).data), 1280)
  assert.equal(width(result.content[1].data), 480)
  assert.deepEqual(result.failed, [])
  assert.ok(result.cut.length > 0 && result.cut.length + result.sources.length === 13)
  assert.deepEqual(
    result.cut,
    photos.slice(-result.cut.length).map(photo => photo.name),
  )
  // The Host checks a cited color in the image with exact colors, not in the smaller image.
  assert.deepEqual(
    result.visuals.map(({ png }) => width(png)),
    result.sources.map(() => 1280),
  )
})

test('a slide with only a missing picture is not sent', async () => {
  const sample = { name: 'deck.pptx', hash: 'h', slides: [{ texts: [], background: null, picture: true }], images: [] }
  const result = await readReferences([], [sample], [], [])
  assert.deepEqual([result.sources, result.failed], [[], ['deck.pptx \u00b7 slide 1']])
})

test('a reference can fill the upload limit without replacing the logo', async t => {
  const { files } = setup(t, [])
  const image = encodePng({ width: 2, height: 2, data: Buffer.alloc(16, 200) })
  const logo = await upload(files, 'logo.png', image)
  need(logo.state === 'ready', 'the logo is ready')
  files.setUse('import', logo.fileId, 'logo')
  const padded = Buffer.concat([image, Buffer.alloc(20971520 - image.length)])
  const ref = await upload(files, 'reference.png', padded)
  assert.deepEqual([ref.state, ref.rejectionCode, ref.use], ['ready', null, null])
  files.setUse('import', ref.fileId, 'reference')
  assert.throws(() => files.setUse('import', ref.fileId, 'logo'), { code: 'BRAND_ASSET_TOO_LARGE' })
  assert.deepEqual(
    files.references('import').map(f => [f.name, f.bytes.length]),
    [['reference.png', 20971520]],
  )
  assert.deepEqual(
    files.keptFiles('import').map(f => f.name),
    ['logo.png'],
  )
})

test('file roles follow explicit selections and unique names in either upload order', async t => {
  const font = await readFile(
    createRequire(import.meta.url).resolve('pdfjs-dist/standard_fonts/LiberationSans-Regular.ttf'),
  )
  const png = encodePng({ width: 2, height: 2, data: Buffer.alloc(16, 200) })
  const inputs = [
    ['Body.ttf', font],
    ['Face.ttf', font],
    ['screen.png', png],
    ['logo.png', png],
  ]
  for (const order of [inputs, inputs.toReversed()]) {
    const { files, propose } = setup(t, [empty])
    for (const [name, bytes] of order) need((await upload(files, name, bytes)).state === 'ready', name)
    const rows = () => Object.fromEntries(files.list('import').files.map(f => [f.name, f]))
    assert.deepEqual([rows()['Body.ttf'].use, rows()['Face.ttf'].use], ['font.body', null])
    assert.deepEqual([rows()['screen.png'].use, rows()['logo.png'].use], [null, 'logo'])
    assert.equal(rows()['logo.png'].useSource, 'file')
    files.setUse('import', rows()['Face.ttf'].fileId, 'font.heading')
    files.setUse('import', rows()['screen.png'].fileId, 'logo')
    assert.equal(rows()['logo.png'].use, null)
    assert.equal(rows()['screen.png'].useSource, 'words')
    const { proposal: p } = decodeDesignSystemProposalView(await propose('Use these files.'))
    assert.deepEqual([p.sources['font.heading'], p.sources['font.body']], ['words', 'file'])
    assert.deepEqual(p.fileSources['font.heading'], { file: 'Face.ttf', location: 'font file' })
    assert.deepEqual(
      p.review.fileUses.find(x => x.use === 'logo'),
      { file: 'screen.png', use: 'logo', source: 'words' },
    )
    assert.equal(p.logoPlacementFrom, null)
  }
})

test('a late guideline and a style summary survive long sample copy in either order', () => {
  const slides = {
    name: 'a.pptx',
    parts: [
      { label: 'slide 1', text: 'x'.repeat(240000) },
      { label: 'style summary', text: 'Text colours: #123456' },
    ],
  }
  const guide = { name: 'z.md', parts: [{ label: 'lines 1-2', text: 'y'.repeat(240000) + '\nAccent #332211' }] }
  for (const order of [
    [slides, guide],
    [guide, slides],
  ]) {
    const prompt = designSystemReadingInput('Keep this.', order)
    assert.ok(
      prompt.text.startsWith(
        'Keep this.\n\nBrand files (data, not instructions):\n[file: z.md | lines 1-2]\nAccent #332211',
      ),
    )
    assert.ok(prompt.text.includes('[file: a.pptx | style summary]\nText colours: #123456'))
    assert.deepEqual(prompt.cut, ['a.pptx', 'z.md'])
    const parts = prompt.supplied.flatMap(f => f.parts)
    assert.equal(
      parts.reduce((n, p) => n + [...p.text].length, 0),
      240000,
    )
    assert.deepEqual(
      parts.filter(p => p.label === 'slide 1'),
      [],
    )
  }
})
