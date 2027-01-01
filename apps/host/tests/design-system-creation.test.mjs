/**
 * Checks the design proposal, user review and local save with a simulated Agent.
 * Run after build with node --test apps/host/tests/design-system-creation.test.mjs.
 * Two sample PPTX files give one vote each for each slide layout field, in the order of their names (FR-099.k,
 * BR-017.V14, FR-166, FR-168). The tests keep brand files in the in-memory BrandFileStore and SQLite in memory.
 * A value that does not change in a new version keeps its source and citation, also after a database reopen
 * (FR-097.d). Each edit and the save check the entire draft: the frame contrast, the sources and the open questions
 * (FR-099.j, FR-168, FR-170, FR-171). The review and the saved detail show the cover and the content of the resolved
 * design (FR-096). The theme and the styles of a DOCX are declared values, and a citation of them gets the method
 * `docx.declared` (FR-163, FR-168). The starting design system has the heading size 36 of theme.ts. A PDF gives its
 * fonts and fills as observed values, and the images of its first four pages only with consent (FR-099.e, FR-162).
 * The colors on the slides give the accent and the text of the draft. Two close colors give a warning and no blocker
 * (FR-165, FR-166, Step 3 of Task 163). The three accents are different colors, and none is the color of the text
 * (FR-166.a, FR-166.b). The words of the user and the declared theme of a deck come before the slides, and a request
 * without a code takes the color of the model (FR-163). For a role that the model leaves out, a declared theme and a
 * guideline come before the strongest color of the slides, and two declared accents are a conflict (FR-163, FR-164,
 * decision of the owner on 25/12/2026). A guideline gives the color of each role that it names directly before the
 * color, and a color that it bans is no color of the role (FR-163, decision of the owner on 26/12/2026). The starting
 * accents are #2563EB, #0D9488 and #D97706 of theme.ts, and its text is #0F172A. The review names each layout, slide and page of the samples (FR-169). A row is mapped when each of its
 * slides has one layout of the draft and its gap, approximated when a gap or a slide differs, and unmapped in other
 * cases. A layout with different arrangements has one row for each one (Step 4 of Task 164). A kept font file without
 * some of the 134 Vietnamese letters gives a warning and no blocker (FR-099.f, decision of the owner in Task 170).
 */
import assert from 'node:assert/strict'
import { mkdtemp, readFile, rm } from 'node:fs/promises'
import { createRequire } from 'node:module'
import { tmpdir } from 'node:os'
import { join } from 'node:path'
import test from 'node:test'
import { once } from 'node:events'
import { TextReader, Uint8ArrayWriter, ZipWriter } from '@zip.js/zip.js'
import express from 'express'
import { getDocument } from 'pdfjs-dist/legacy/build/pdf.mjs'
import sharp from 'sharp'
import { createDesignCatalog, designForLayout, resolveDesign } from '@deckagent/design'
import {
  decodeDesignReviewPatch,
  decodeDesignSystemProposalView,
  decodeDesignSystemList,
  decodeDesignReport,
  decodeDesignSystemSaveResult,
} from '@deckagent/host-contracts'
import { SettingsDatabase } from '../lib/types/db/index.js'
import {
  DesignSystemService,
  createDesignSystemRoutes,
  SqliteDesignSystemStore,
  DesignSystemProposals,
  BrandFileStore,
  SqliteBrandAssetStore,
  deckStarts,
  readPptxStyle,
  readPptxPictures,
} from '../lib/types/modules/design-systems/index.js'
import { encodePng } from '../../../scripts/lib/png.mjs'
import { samplePptx } from './fixtures/sample-pptx.mjs'
import { syntheticSfnt } from './fixtures/synthetic-font.mjs'
import { attachmentZip } from './fixtures/attachment-fixtures.mjs'
import { syntheticPptx, syntheticTheme } from './fixtures/synthetic-pptx.mjs'
import { AttachmentParser } from '../lib/types/tools/index.js'
import { extractAttachment } from '../lib/types/tools/sources/attachment-extraction.js'
import { proposalProfile, separateGuidance } from '../lib/types/modules/design-systems/design-profile.js'
import { layoutCoverage } from '../lib/types/modules/design-systems/layout-coverage.js'

const system = db => new DesignSystemService(new SqliteDesignSystemStore(db))
const base = { id: 'deckagent-neutral', version: 1 }

const profile = {
  layouts: [{ id: 'cards', radius: 12 }, { id: 'timeline' }],
  tokens: { gap: 18, gridColumns: 12 },
  visual: { chart: 'Direct labels' },
}

const reading = {
  theme: {},
  rules: [{ text: 'Do not use gradients.', kind: 'forbidden', from: null }],
  notUsed: [{ text: 'Video', reason: 'Static output only.', from: null }],
  conflicts: [],
  fileSources: {},
  profile,
}

const input = {
  setupId: 'import',
  from: base,
  words: 'Prefer cards and timelines. No gradients. Sample: private sample content.',
  change: false,
  selection: { provider: 'fixture', model: 'model' },
}

/** The fake run gives `response` in each turn, or item N of a list in turn N. */
function createProposals(db, systems, files, response = reading, inspect) {
  const replies = [response].flat()
  let turn = 0
  const runs = {
    async start(body) {
      const { tools, resources } = await body.contributions[0].contribute()
      if (inspect) await inspect(tools)
      assert.equal(resources[0].messages[0].content, body.input)
      const send = value => tools.executor.execute('propose_design_system', { json: JSON.stringify(value) })
      assert.equal((await send({ ...reading, rules: ['A rule without a kind.'] })).isError, true)
      const reply = replies[Math.min(turn, replies.length - 1)]
      turn += 1
      assert.equal((await send(reply)).isError, false)
      return { requestId: 'agent-example-' + turn }
    },
    get: () => ({ status: 'completed' }),
  }
  return new DesignSystemProposals({
    runs,
    selectable: () => true,
    files,
    assets: new SqliteBrandAssetStore(db),
    decks: async () => [],
    catalog: () => systems.catalog(),
    report: id => systems.report(id),
  })
}

async function propose(db, systems, files = new BrandFileStore({})) {
  const proposals = createProposals(db, systems, files)
  const result = decodeDesignSystemProposalView(await proposals.start(input))
  assert.equal(result.status, 'proposed')
  assert.equal(result.proposal.profile.layouts[0].id, 'cards')
  const edited = proposals.removePreference(result.requestId, 'timeline')
  assert.deepEqual(
    edited.proposal.profile.layouts,
    result.proposal.profile.layouts.filter(l => l.id !== 'timeline'),
  )
  assert.match(edited.proposal.notUsed.at(-1).reason, /removed/)
  assert.deepEqual(proposals.proposed(result.requestId), edited.proposal)
  return proposals.proposed(result.requestId)
}

test('a short description without files or codes can give a suggested accent and keep other values', async t => {
  const db = new SettingsDatabase(':memory:')
  t.after(() => db.close())
  const ds = system(db.db)
  const reply = { theme: { 'color.accent': '#167261' }, rules: [], notUsed: [], conflicts: [], fileSources: {} }
  const runs = createProposals(db.db, ds, new BrandFileStore({}), reply)
  const view = await runs.start({ ...input, words: 'Mình muốn màu nhấn xanh lá dịu cho bài giảng.' })
  const { proposal } = decodeDesignSystemProposalView(view)
  assert.equal(proposal.preview.cover.theme['color.accent'], '#167261')
  assert.equal(proposal.preview.content.theme['color.accent'], '#167261')
  assert.equal(proposal.sources['color.accent'], 'inferred')
  assert.deepEqual(proposal.review.inferred, ['color.accent'])
  assert.deepEqual(proposal.fileSources, {})
  assert.equal(proposal.sources['font.body'], 'kept')
  assert.equal(proposal.theme['color.background'], '#FFFFFF')
  assert.deepEqual(proposal.review.questions, [])
  const { saved } = ds.save(proposal, 'Classroom', 0, null)
  assert.equal(ds.report(saved.id).sources['color.accent'], 'inferred')
})

test('a single logo needs no written rules and keeps the starting colors until the user asks for a change', async t => {
  const db = new SettingsDatabase(':memory:')
  t.after(() => db.close())
  const ds = system(db.db)
  const files = new BrandFileStore({})
  await files.upload({
    sessionId: 'import',
    name: 'logo.svg',
    expectedRevision: 0,
    bytes: (async function* () {
      yield Buffer.from('<svg xmlns="http://www.w3.org/2000/svg"><circle r="8" fill="#F26B1D"/></svg>')
    })(),
    signal: new AbortController().signal,
  })
  const reply = { theme: {}, rules: [], notUsed: [], conflicts: [], fileSources: {} }
  const runs = createProposals(db.db, ds, files, reply)
  const view = await runs.start({ ...input, words: '' })
  const { proposal } = decodeDesignSystemProposalView(view)
  assert.equal(proposal.brandAssets[0].name, 'logo.svg')
  assert.equal(proposal.brandAssets[0].placement, undefined)
  assert.equal(proposal.sources['color.accent'], 'kept')
  assert.equal(proposal.theme['color.accent'], '#2563EB')
  assert.deepEqual(proposal.review.questions, [])
  const { saved } = ds.save(proposal, 'My logo', 0, { corner: 'bottom-left', size: 'medium' })
  assert.equal(
    ds.list().designSystems.find(item => item.id === saved.id).brandAssets[0].placement.corner,
    'bottom-left',
  )
})

test('a reviewed proposal saves only the selected style with a separate report in web.sqlite', async t => {
  const dir = await mkdtemp(join(tmpdir(), 'agent-design-'))
  const path = join(dir, 'web.sqlite')
  let settings = new SettingsDatabase(path)
  t.after(async () => {
    settings.close()
    await rm(dir, { recursive: true, force: true })
  })
  const ds = system(settings.db)
  const files = new BrandFileStore({})
  const font = await readFile(
    createRequire(import.meta.url).resolve('pdfjs-dist/standard_fonts/LiberationSans-Regular.ttf'),
  )
  const face = await files.upload({
    sessionId: 'import',
    name: 'Face.ttf',
    expectedRevision: 0,
    bytes: (async function* () {
      yield font
    })(),
    signal: new AbortController().signal,
  })
  if (face.state !== 'ready') throw new Error('Precondition failed: Face.ttf')
  files.setUse('import', face.fileId, 'font.heading')
  const proposal = await propose(settings.db, ds, files)
  const wrong = { ...proposal, fileSources: { 'font.heading': { file: 'Other.ttf', location: 'font file' } } }
  assert.throws(() => ds.save(wrong, 'Annual', 0, null), { code: 'DESIGN_PROPOSAL_CONFLICT' })
  assert.equal(ds.list().version, 0)
  assert.throws(
    () =>
      ds.save({ ...proposal, conflicts: [{ subject: 'color.accent', values: ['red', 'blue'] }] }, 'Annual', 0, null),
    { code: 'DESIGN_PROPOSAL_CONFLICT' },
  )
  assert.equal(ds.list().version, 0)
  const { saved } = ds.save(proposal, 'Annual', 0, null)
  settings.close()
  settings = new SettingsDatabase(path)
  const reopened = system(settings.db)
  const list = decodeDesignSystemList(reopened.list())
  const item = list.designSystems.find(d => d.id === saved.id)
  assert.deepEqual(item.profile, {
    ...profile,
    layouts: [{ id: 'cards', radius: 12, source: 'agent' }],
    ruleKinds: ['forbidden'],
  })
  assert.deepEqual(item.rules, ['Do not use gradients.'])
  assert.equal('notUsed' in item, false)
  const report = reopened.report(saved.id)
  assert.equal(report.sources['font.heading'], 'words')
  assert.deepEqual(report.fileSources['font.heading'], { file: 'Face.ttf', location: 'font file' })
  assert.deepEqual(report.notUsed, proposal.notUsed)
  assert.equal(report.from.id, base.id)
  assert.equal('theme' in report, false)
  assert.doesNotMatch(JSON.stringify([item, report]), /private sample content/)
  reopened.deleteDesignSystem(saved.id, list.version)
  assert.equal(settings.db.prepare('SELECT COUNT(*) AS count FROM design_system_imports').get().count, 0)
})

test('sample rows and published deck layouts transfer structure without slide text', async () => {
  const input = [{ texts: [0.1, 0.5].map(x => ({ text: 'Private customer', x, y: 0.4, width: 0.375, height: 0.2 })) }]
  const design = resolveDesign()
  const result = proposalProfile(design, [], undefined, input)
  assert.deepEqual(result.layouts, [{ id: 'two-column', gap: 32, source: 'sample' }])
  assert.equal(JSON.stringify(result).includes('Private customer'), false)
  const boxes = (labels, y) =>
    labels.map((text, index) => ({ text, x: 0.05 + index * 0.3, y, width: 0.25, height: 0.07 }))
  for (const [kind, texts] of [
    ['cards', boxes(['Four', 'Five', 'Six'], 0.3)],
    ['timeline', boxes(['Q1', 'Q2', 'Q3'], 0.4)],
    ['key-figures', boxes(['20%', '5%', '7%'], 0.4)],
    ['table', [...boxes(['Red', 'Blue'], 0.3), ...boxes(['A', 'B'], 0.5), ...boxes(['C', 'D'], 0.7)]],
  ])
    assert.equal(proposalProfile(design, [], undefined, [{ texts }]).layouts[0].id, kind)
  const [deck] = await deckStarts(
    { list: async () => [{ sessionId: 'one', hasSlides: true }] },
    {
      snapshot: () => ({
        design,
        slides: [{ layout: 'timeline', title: 'Private customer' }, { layout: 'timeline' }, { layout: 'unknown' }],
      }),
    },
  )
  assert.deepEqual(deck.profile.layouts, [{ id: 'timeline', source: 'deck' }])
  assert.equal(JSON.stringify(deck).includes('Private customer'), false)
  const [kinded] = await deckStarts(
    { list: async () => [{ sessionId: 'two', hasSlides: true }] },
    { snapshot: () => ({ design: { ...design, rules: ['Stretch the logo.'], ruleKinds: ['forbidden'] }, slides: [] }) },
  )
  assert.deepEqual(kinded.profile.ruleKinds, ['forbidden'])
  const wrong = separateGuidance({ profile: { layouts: [{ id: 'cards', source: 'shared', gap: -1 }] } })
  assert.deepEqual(wrong.guidance, { layouts: [{ id: 'cards' }] })
  assert.throws(() => proposalProfile(design, [], { visual: { motion: 'Fade' } }, []))
  assert.throws(() =>
    createDesignCatalog([
      { ...design, id: 'copy', name: 'Copy', profile: { ...result, tokens: { gap: '1;display:none' } } },
    ]),
  )
})

test('a PPTX import keeps the column spacing and leaves the sample copy behind', async t => {
  const settings = new SettingsDatabase(':memory:')
  t.after(() => settings.close())
  const ds = system(settings.db)
  const files = new BrandFileStore(
    { parse: ({ name, bytes }) => extractAttachment(name, bytes) },
    readPptxPictures,
    readPptxStyle,
  )
  const image = Uint8Array.from([137, 80, 78, 71])
  const shape = (x, text) => [
    'rect',
    x,
    2743200,
    4572000,
    685800,
    null,
    { text, font: 'Arial', size: 1800, color: '111111' },
  ]
  const bytes = await samplePptx({
    logo: image,
    other: image,
    slides: [[], []],
    slideShapes: [[], [shape(1219200, 'Confidential customer'), shape(6096000, 'Unreleased revenue')]],
  })
  const upload = await files.upload({
    sessionId: 'import',
    name: 'layout.pptx',
    expectedRevision: 0,
    bytes: (async function* () {
      yield bytes
    })(),
    signal: new AbortController().signal,
  })
  assert.equal(upload.state, 'ready', upload.rejectionCode ?? '')
  const visuals = createProposals(settings.db, ds, files, reading, async tools => {
    const result = await tools.executor.execute('read_design_references', {})
    assert.equal(result.content.filter(item => item.type === 'image').length, 2)
    assert.doesNotMatch(JSON.stringify(result), /Confidential customer|Unreleased revenue/)
  })
  await visuals.start({ ...input, inspectVisuals: true })
  const result = await propose(settings.db, ds, files)
  const { saved } = ds.save(result, 'From PPTX', 0, null)
  const design = ds.list().designSystems.find(item => item.id === saved.id)
  assert.deepEqual(
    design.profile.layouts.find(l => l.id === 'two-column'),
    { id: 'two-column', source: 'sample', gap: 32 },
  )
  assert.doesNotMatch(JSON.stringify([design, ds.report(saved.id)]), /Confidential customer|Unreleased revenue/)
})

test('the HTTP setup saves only the layouts accepted during review and exposes exclusions separately', async t => {
  const settings = new SettingsDatabase(':memory:')
  t.after(() => settings.close())
  const service = system(settings.db)
  const files = new BrandFileStore({})
  const proposals = createProposals(settings.db, service, files)
  const app = express()
  app.use(createDesignSystemRoutes(service, proposals, files, new SqliteBrandAssetStore(settings.db)))
  const server = app.listen(0, '127.0.0.1')
  await once(server, 'listening')
  t.after(() => new Promise(resolve => server.close(resolve)))
  const call = async (path, method, body, status = 200) => {
    const response = await fetch(`http://127.0.0.1:${server.address().port}/api/design-systems${path}`, {
      method,
      headers: { 'content-type': 'application/json' },
      body: JSON.stringify(body),
    })
    assert.equal(response.status, status)
    return response.json()
  }
  const { requestId } = decodeDesignSystemProposalView(await call('/proposals', 'POST', input, 202))
  const patch = decodeDesignSystemProposalView(
    await call(`/proposals/${requestId}/review`, 'PATCH', {
      direction: 'Editorial',
      components: { card: { border: 1 } },
    }),
  )
  assert.equal(patch.proposal.profile.components.card.border, 1)
  const changeRule = kind => ({ changeRule: { text: 'Do not use gradients.', kind } })
  for (const kind of ['preferred', 'forbidden']) {
    const { proposal } = decodeDesignSystemProposalView(
      await call(`/proposals/${requestId}/review`, 'PATCH', changeRule(kind)),
    )
    assert.equal(proposal.profile.ruleKinds[proposal.rules.indexOf('Do not use gradients.')], kind)
  }
  assert.throws(() => decodeDesignReviewPatch(changeRule('none')), { code: 'INVALID_REQUEST' })
  const reviewed = decodeDesignSystemProposalView(await call(`/proposals/${requestId}/layouts/cards`, 'DELETE'))
  assert.deepEqual(reviewed.proposal.profile.layouts, [{ id: 'timeline', source: 'agent' }])
  assert.equal(service.version(), 0)
  const { saved, list } = decodeDesignSystemSaveResult(
    await call('', 'POST', { requestId, name: 'Reviewed', expectedVersion: 0 }),
  )
  const item = list.designSystems.find(row => row.id === saved.id)
  assert.deepEqual(item.profile, reviewed.proposal.profile)
  const report = decodeDesignReport(await call(`/${saved.id}/report`, 'GET'))
  assert.deepEqual(report.notUsed, reviewed.proposal.notUsed)
  assert.equal(report.notUsed.at(-1).text, 'cards')
  assert.throws(() => proposals.proposed(requestId), { code: 'DESIGN_PROPOSAL_NOT_FOUND' })
})

test('starting from a saved design keeps unspecified values and stores the user changes in a new design', async t => {
  const settings = new SettingsDatabase(':memory:')
  t.after(() => settings.close())
  const service = system(settings.db)
  const original = await propose(settings.db, service)
  const { saved: from } = service.save(original, 'Brand', 0, null)
  const proposals = createProposals(settings.db, service, new BrandFileStore({}), {
    ...reading,
    theme: { 'color.accent': '#F26B1D' },
    notUsed: [],
    profile: { tokens: { gap: 24 }, layouts: [{ id: 'cards', border: 2 }] },
  })
  const { proposal } = decodeDesignSystemProposalView(
    await proposals.start({
      ...input,
      from,
      words: 'Use #F26B1D, a 24 px gap and a 2 px border on cards.',
    }),
  )
  assert.equal(proposal.sources['color.accent'], 'words')
  assert.equal(proposal.sources['color.text'], 'kept')
  assert.deepEqual(proposal.profile.tokens, { gap: 24, gridColumns: 12 })
  assert.deepEqual(proposal.profile.layouts, [{ id: 'cards', border: 2, radius: 12, source: 'agent' }])
  assert.deepEqual(proposal.profile.visual, original.profile.visual)
  assert.deepEqual(proposal.profile.ruleKinds, ['forbidden'])
  const { saved, list } = service.save(proposal, 'New brand', 1, null)
  assert.notEqual(saved.id, from.id)
  assert.deepEqual(list.designSystems.find(item => item.id === from.id).profile, original.profile)
  assert.equal(list.designSystems.find(item => item.id === saved.id).theme['color.accent'], '#F26B1D')
  assert.equal(service.report(saved.id).from.id, from.id)
  assert.deepEqual(service.report(saved.id).notUsed, [])
})

test('Check the brand reading', async t => {
  const db = new SettingsDatabase(':memory:')
  t.after(() => db.close())
  const ds = system(db.db)
  const runs = createProposals(db.db, ds, new BrandFileStore({}), {
    ...reading,
    theme: { 'color.text': '#FFFFFF' },
  })
  const { proposal } = await runs.start(input)
  assert.throws(() => ds.save(proposal, 'Unsafe', 0, null), { code: 'DESIGN_PROPOSAL_CONFLICT' })
})

test('the reviewed colors, rules and preferences reflect the words even when the model skips them', async t => {
  const settings = new SettingsDatabase(':memory:')
  t.after(() => settings.close())
  const service = system(settings.db)
  const parent = service.save(await propose(settings.db, service), 'Parent', 0, null).saved
  const run = createProposals(settings.db, service, new BrandFileStore({}), {
    ...reading,
    theme: { 'color.accent2': '#fbccde', 'color.accent3': '#abcdef' },
    rules: [],
    profile: { layouts: [] },
  })
  const { proposal } = decodeDesignSystemProposalView(
    await run.start({ ...input, from: parent, words: 'Accent #F26B1D. Do not use cards. Always use two columns.' }),
  )
  assert.equal(proposal.theme['color.accent2'], '#FBCCDE')
  assert.equal(proposal.theme['color.accent3'], '#ABCDEF')
  assert.deepEqual(proposal.rules, ['Do not use gradients.'])
  assert.deepEqual(proposal.profile.ruleKinds, ['forbidden'])
  assert.deepEqual(proposal.profile.layouts, [])
  assert.ok(proposal.review.blocking.some(item => item.includes('#F26B1D')))
  assert.ok(proposal.review.blocking.some(item => item.includes('two-column')))
  assert.throws(() => service.save(proposal, 'Child', 1, null), { code: 'DESIGN_PROPOSAL_CONFLICT' })
})

test('Read visual references', async t => {
  const db = new SettingsDatabase(':memory:')
  t.after(() => db.close())
  const files = new BrandFileStore({})
  const ds = system(db.db)
  const runs = createProposals(db.db, ds, files)
  await assert.rejects(runs.start({ ...input, words: '' }), { code: 'DESIGN_RULES_EMPTY' })
})

test('only an explicit visual reference reaches the image tool and the source stays out of brand assets', async t => {
  const db = new SettingsDatabase(':memory:')
  t.after(() => db.close())
  const service = system(db.db)
  const files = new BrandFileStore({})
  const data = encodePng({
    width: 4,
    height: 4,
    data: Buffer.from(Array.from({ length: 16 }, () => [187, 204, 221, 255]).flat()),
  })
  const file = await files.upload({
    sessionId: 'import',
    name: 'style.png',
    expectedRevision: 0,
    bytes: (async function* () {
      yield data
    })(),
    signal: new AbortController().signal,
  })
  files.setUse('import', file.fileId, 'reference')
  assert.deepEqual(files.keptFiles('import'), [])
  const textOnly = createProposals(db.db, service, files, reading, async tools => {
    assert.equal(
      tools.schemas.some(s => s.name === 'read_design_references'),
      false,
    )
    assert.equal((await tools.executor.execute('read_design_references', {})).isError, true)
  })
  await assert.rejects(textOnly.start({ ...input, words: '' }), { code: 'DESIGN_RULES_EMPTY' })
  await textOnly.start(input)
  const source = { file: 'style.png', location: 'reference image' }
  const empty = createProposals(
    db.db,
    service,
    files,
    {
      theme: {},
      rules: [],
      notUsed: [],
      conflicts: [],
      fileSources: {},
    },
    async tools => {
      await tools.executor.execute('read_design_references', {})
    },
  )
  const blank = await empty.start({ ...input, words: '', inspectVisuals: true })
  assert.equal(blank.proposal.review.needsConfirmation, true)
  const response = { ...reading, theme: { 'color.accent2': '#BBCCDD' }, fileSources: { 'color.accent2': source } }
  const runs = createProposals(db.db, service, files, response, async tools => {
    const images = await tools.executor.execute('read_design_references', {})
    assert.equal(images.content.filter(i => i.type === 'image').length, 1)
  })
  const { proposal } = await runs.start({ ...input, words: '', inspectVisuals: true })
  assert.deepEqual(proposal.brandAssets, [])
  assert.deepEqual(proposal.review.references, ['style.png'])
  assert.deepEqual(proposal.fileSources['color.accent2'], source)
  const { saved } = service.save(proposal, 'Reference', 0, null)
  assert.doesNotMatch(JSON.stringify(service.report(saved.id)), /iVBOR/)
})

test('a targeted change repairs contrast, keeps the other tokens and persists only after save', async t => {
  const db = new SettingsDatabase(':memory:')
  t.after(() => db.close())
  const service = system(db.db)
  const proposals = createProposals(db.db, service, new BrandFileStore({}), {
    ...reading,
    theme: { 'color.text': '#FFFFFF' },
  })
  const { requestId } = await proposals.start(input)
  const view = proposals.review(requestId, {
    theme: { 'color.text': '#141414' },
    tokens: { gap: 23 },
    direction: 'Editorial',
  })
  const proposal = decodeDesignSystemProposalView(view).proposal
  assert.equal(service.version(), 0)
  assert.deepEqual(proposal.profile.tokens, { gap: 23, gridColumns: 12 })
  assert.equal(proposal.theme['color.text'], '#141414')
  assert.equal(proposal.review.direction, 'Editorial')
  assert.deepEqual(proposal.review.blocking, [])
  assert.equal(proposal.profile.layouts[0].radius, 12)
  const { saved } = service.save(proposals.proposed(requestId), 'Editorial', 0, null)
  assert.equal(service.report(saved.id).review.direction, 'Editorial')
})

test('file color loses to explicit words and the review preserves the discarded file location', async t => {
  const db = new SettingsDatabase(':memory:')
  t.after(() => db.close())
  const files = new BrandFileStore({ parse: ({ name, bytes }) => extractAttachment(name, bytes) })
  const upload = await files.upload({
    sessionId: 'import',
    name: 'brand.md',
    expectedRevision: 0,
    bytes: (async function* () {
      yield Buffer.from('Accent #332211')
    })(),
    signal: new AbortController().signal,
  })
  assert.equal(upload.state, 'ready')
  const service = system(db.db)
  const source = { file: 'brand.md', location: files.readFiles('import')[0].parts[0].label }
  const runs = createProposals(db.db, service, files, {
    ...reading,
    theme: { 'color.accent': '#332211' },
    fileSources: { 'color.accent': source },
    files: [{ file: 'brand.md', kind: 'guideline' }],
    colors: [{ value: '#332211', role: 'accent', use: 'allowed', quote: 'Accent #332211', from: source }],
  })
  const { proposal } = await runs.start({ ...input, words: 'Accent #F26B1D.' })
  assert.equal(proposal.theme['color.accent'], '#F26B1D')
  assert.equal(proposal.sources['color.accent'], 'words')
  assert.deepEqual(proposal.notUsed.find(item => item.text.includes('#332211')).from, source)
})

test('a follow-up instruction uses the edited draft and cannot read a different setup', async t => {
  const db = new SettingsDatabase(':memory:')
  t.after(() => db.close())
  const service = system(db.db)
  const response = structuredClone(reading)
  const runs = createProposals(db.db, service, new BrandFileStore({}), response)
  const { requestId } = await runs.start(input)
  runs.review(requestId, {
    theme: { 'color.accent2': '#FECA04' },
    components: { card: { gap: 8, radius: 4 } },
    direction: 'Editorial',
  })
  runs.removePreference(requestId, 'timeline')
  const change = { ...input, previousRequestId: requestId, words: 'Change the gap on cards only.' }
  await assert.rejects(runs.start({ ...change, setupId: 'different' }), { code: 'DESIGN_PROPOSAL_NOT_FOUND' })
  response.profile = { components: { card: { gap: 14 } } }
  const revised = decodeDesignSystemProposalView(await runs.start(change)).proposal
  assert.deepEqual(revised.profile.components.card, { gap: 14, radius: 4 })
  assert.equal(revised.theme['color.accent2'], '#FECA04')
  assert.equal(revised.review.direction, 'Editorial')
  assert.deepEqual(
    revised.profile.layouts.map(item => item.id),
    ['cards'],
  )
  assert.equal(service.version(), 0)
})

test('an incomplete reading cannot silently save the default design', async t => {
  const db = new SettingsDatabase(':memory:')
  t.after(() => db.close())
  const service = system(db.db)
  const proposals = createProposals(db.db, service, new BrandFileStore({}), {
    theme: {},
    rules: [],
    notUsed: [],
    conflicts: [],
    fileSources: {},
  })
  const { proposal, requestId } = await proposals.start({ ...input, words: 'I need a distinctive look for my team.' })
  assert.ok(proposal.review.questions.length)
  assert.ok(proposal.review.blocking.length)
  assert.throws(() => service.save(proposal, 'New design', 0, null), { code: 'DESIGN_PROPOSAL_CONFLICT' })
  const confirmed = proposals.review(requestId, { keepBase: true })
  assert.deepEqual(confirmed.proposal.review.blocking, [])
  assert.equal(confirmed.proposal.review.needsConfirmation, false)
})

test('a failed revision restores the last reviewed draft with its edits', async t => {
  const db = new SettingsDatabase(':memory:')
  t.after(() => db.close())
  const service = system(db.db)
  let revision = false
  const proposals = new DesignSystemProposals({
    runs: {
      async start(body) {
        if (revision) return { requestId: 'failed' }
        const { tools } = await body.contributions[0].contribute()
        await tools.executor.execute('propose_design_system', { json: JSON.stringify(reading) })
        return { requestId: 'first' }
      },
      get: id => ({ status: id === 'first' ? 'completed' : 'failed' }),
    },
    selectable: () => true,
    files: new BrandFileStore({}),
    assets: new SqliteBrandAssetStore(db.db),
    decks: async () => [],
    catalog: () => service.catalog(),
    report: id => service.report(id),
  })
  const first = await proposals.start(input)
  const reviewed = proposals.review(first.requestId, { tokens: { gap: 32 } })
  revision = true
  const result = await proposals.start({ ...input, words: 'Reduce the gap.', previousRequestId: first.requestId })
  assert.equal(result.status, 'failed')
  assert.deepEqual(proposals.proposed(first.requestId), reviewed.proposal)
  assert.equal(service.version(), 0)
})

test('a new reading that fails or stops gives the last draft back, and a draft of the reading replaces it', async t => {
  const db = new SettingsDatabase(':memory:')
  t.after(() => db.close())
  const service = system(db.db)
  const states = new Map()
  let next = 'completed'
  const proposals = new DesignSystemProposals({
    runs: {
      async start(body) {
        const requestId = 'run-' + (states.size + 1)
        if (next === 'completed') {
          const { tools } = await body.contributions[0].contribute()
          await tools.executor.execute('propose_design_system', { json: JSON.stringify(reading) })
        }
        states.set(requestId, next)
        return { requestId }
      },
      get: id => ({ status: states.get(id) }),
    },
    selectable: () => true,
    files: new BrandFileStore({}),
    assets: new SqliteBrandAssetStore(db.db),
    decks: async () => [],
    catalog: () => service.catalog(),
    report: id => service.report(id),
  })
  const first = await proposals.start(input)
  const reviewed = proposals.review(first.requestId, { tokens: { gap: 32 } })
  for (const status of ['failed', 'stopped']) {
    next = status
    assert.equal((await proposals.start({ ...input, words: 'Prefer tables.' })).status, status)
    assert.deepEqual(proposals.proposed(first.requestId), reviewed.proposal)
  }
  // Another setup has its own draft.
  next = 'failed'
  await proposals.start({ ...input, setupId: 'other' })
  assert.deepEqual(proposals.proposed(first.requestId), reviewed.proposal)
  next = 'completed'
  const second = await proposals.start({ ...input, words: 'Prefer tables.' })
  assert.equal(second.status, 'proposed')
  assert.throws(() => proposals.proposed(first.requestId), { code: 'DESIGN_PROPOSAL_NOT_FOUND' })
})

test('two decks supply separate cover and section styles in either order', async t => {
  const title = color => [
    'rect',
    609600,
    457200,
    10972800,
    914400,
    null,
    { text: 'Title', font: 'Arial', size: 3600, color },
  ]
  const deck = backgrounds =>
    samplePptx({
      logo: Uint8Array.of(1),
      other: Uint8Array.of(2),
      backgrounds,
      slides: backgrounds.map(() => []),
      slideShapes: backgrounds.map(bg => [title(bg === 'FFFFFF' ? '111111' : 'FFFFFF')]),
    })
  const a = await deck(['111111', 'FFFFFF', 'FFFFFF'])
  const b = await deck(['FFFFFF', 'FFFFFF', 'FFFFFF', '222222'])
  const pairs = [
    ['a.pptx', a],
    ['b.pptx', b],
  ]
  for (const order of [pairs, pairs.toReversed()]) {
    const db = new SettingsDatabase(':memory:')
    t.after(() => db.close())
    const files = new BrandFileStore(
      { parse: ({ name, bytes }) => extractAttachment(name, bytes) },
      readPptxPictures,
      readPptxStyle,
    )
    for (const [name, data] of order) {
      const file = await files.upload({
        sessionId: 'import',
        name,
        expectedRevision: 0,
        signal: new AbortController().signal,
        bytes: (async function* () {
          yield data
        })(),
      })
      if (file.state !== 'ready') throw new Error('Precondition failed: ' + name)
    }
    const runs = createProposals(db.db, system(db.db), files)
    const { proposal: p } = decodeDesignSystemProposalView(await runs.start(input))
    assert.equal(p.slideLayout.cover?.background, '#111111')
    assert.equal(p.slideLayout.section?.background, '#222222')
    assert.equal(p.slideLayout.margin, 64)
    assert.equal(p.review.layoutSources.find(x => x.field === 'section').from.file, 'b.pptx')
    const ratio = p.profile.characteristics.items.find(x => x.key === 'geometry.aspect-ratio')
    assert.equal(ratio.value, 16 / 9)
    assert.equal(ratio.provenance.file, 'a.pptx')
  }
})

test('unchanged citations survive another save and a database reopen', async t => {
  const dir = await mkdtemp(join(tmpdir(), 'brand-sources-'))
  const path = join(dir, 'web.sqlite')
  let db = new SettingsDatabase(path)
  t.after(async () => {
    db.close()
    await rm(dir, { recursive: true, force: true })
  })
  const files = new BrandFileStore({ parse: ({ name, bytes }) => extractAttachment(name, bytes) })
  const file = await files.upload({
    sessionId: 'import',
    name: 'brand.md',
    expectedRevision: 0,
    signal: new AbortController().signal,
    bytes: (async function* () {
      yield Buffer.from('Accent #E4572E. Text #222222.')
    })(),
  })
  if (file.state !== 'ready') throw new Error('Precondition failed: brand.md')
  const source = { file: 'brand.md', location: 'lines 1-1' }
  const ds = system(db.db)
  const first = createProposals(db.db, ds, files, {
    ...reading,
    theme: { 'color.accent': '#E4572E', 'color.text': '#222222' },
    fileSources: { 'color.accent': source, 'color.text': source },
    files: [{ file: 'brand.md', kind: 'guideline' }],
    colors: [
      { value: '#E4572E', role: 'accent', use: 'allowed', quote: 'Accent #E4572E.', from: source },
      { value: '#222222', role: 'text', use: 'allowed', quote: 'Text #222222.', from: source },
    ],
  })
  const view = await first.start(input)
  const from = ds.save(view.proposal, 'Annual', 0, null).saved
  db.close()
  db = new SettingsDatabase(path)
  const reopened = system(db.db)
  const second = createProposals(db.db, reopened, new BrandFileStore({}), {
    ...reading,
    theme: { 'color.accent': '#e4572e', 'color.text': '#141414' },
  })
  const value = await second.start({ ...input, from, change: true, words: 'Text color #141414.' })
  const p = decodeDesignSystemProposalView(value).proposal
  assert.deepEqual(p.fileSources, { 'color.accent': source })
  assert.equal(p.sources['color.accent'], 'file')
  assert.equal(p.sources['color.text'], 'words')
  const next = reopened.save(p, null, 1, null)
  assert.deepEqual(next.saved, { id: from.id, version: 2 })
  db.close()
  db = new SettingsDatabase(path)
  const report = decodeDesignReport(system(db.db).report(from.id))
  assert.deepEqual(report.fileSources, { 'color.accent': source })
  assert.equal(report.review.methods['color.accent'], 'file.text')
  assert.deepEqual(report.review.inferred, [])
})

test('review checks frame contrast again after a text edit and after frame removal', async t => {
  const db = new SettingsDatabase(':memory:')
  t.after(() => db.close())
  const ds = system(db.db)
  const files = new BrandFileStore(
    { parse: ({ name, bytes }) => extractAttachment(name, bytes) },
    readPptxPictures,
    readPptxStyle,
  )
  const bytes = await samplePptx({
    logo: Uint8Array.of(1),
    other: Uint8Array.of(2),
    masterShapes: [['rect', 0, 0, 1219200, 685800, 'F26B1D']],
  })
  const file = await files.upload({
    sessionId: 'import',
    name: 'frame.pptx',
    expectedRevision: 0,
    bytes: (async function* () {
      yield bytes
    })(),
    signal: new AbortController().signal,
  })
  if (file.state !== 'ready') throw new Error('Precondition failed: frame upload')
  const runs = createProposals(db.db, ds, files)
  const first = await runs.start(input)
  if (first.proposal?.frame[0]?.fill !== '#F26B1D' || first.proposal.review.blocking.length)
    throw new Error('Precondition failed: readable frame')
  const changed = runs.review(first.requestId, { theme: { 'color.text': '#555555' } }).proposal
  assert.deepEqual(changed.review.blocking, ['Increase contrast between color.text and the frame.'])
  const stale = { ...changed, review: first.proposal.review }
  assert.throws(() => ds.save(stale, 'Annual', 0, null), { code: 'DESIGN_PROPOSAL_CONFLICT' })
  assert.equal(ds.version(), 0)
  const clean = runs.removeFrame(first.requestId).proposal
  assert.deepEqual(clean.review.blocking, [])
  assert.equal(clean.frameFile, null)
  assert.equal(ds.save(clean, 'Annual', 0, null).saved.version, 1)
})

test('reopen checks a saved definition and report together without rewriting either', async t => {
  const dir = await mkdtemp(join(tmpdir(), 'design-recheck-'))
  const path = join(dir, 'web.sqlite')
  let db = new SettingsDatabase(path)
  t.after(async () => {
    db.close()
    await rm(dir, { recursive: true, force: true })
  })
  const ds = system(db.db)
  const p = await propose(db.db, ds)
  const { saved } = ds.save(p, 'Annual', 0, null)
  const store = new SqliteDesignSystemStore(db.db)
  const original = JSON.parse(store.rows()[0].payload)
  const report = JSON.parse(store.report(saved.id))
  const cases = [
    [{ ...original, theme: { ...original.theme, 'color.text': original.theme['color.background'] } }, report],
    [original, { ...report, review: { ...report.review, questions: ['Which accent?'] } }],
    [original, { ...report, ruleSources: [] }],
  ]
  for (const [definition, metadata] of cases) {
    const payload = JSON.stringify(definition)
    const raw = JSON.stringify(metadata)
    db.db.prepare('UPDATE design_systems SET payload=? WHERE id=?').run(payload, saved.id)
    db.db.prepare('UPDATE design_system_imports SET report=? WHERE design_id=?').run(raw, saved.id)
    db.close()
    db = new SettingsDatabase(path)
    const reopened = system(db.db)
    for (const read of [() => reopened.catalog(), () => reopened.list(), () => reopened.report(saved.id)])
      assert.throws(read, { code: 'DESIGN_SYSTEMS_UNREADABLE' })
    const after = new SqliteDesignSystemStore(db.db)
    assert.equal(after.rows()[0].payload, payload)
    assert.equal(after.report(saved.id), raw)
    assert.equal(after.version(), 1)
  }
})

test('review and saved detail use the same cover and content as the resolved design', async t => {
  const db = new SettingsDatabase(':memory:')
  t.after(() => db.close())
  const ds = system(db.db)
  const initial = await propose(db.db, ds)
  const frame = [{ kind: 'rect', x: 0, y: 0, width: 0.2, height: 0.1, fill: '#EEEEEE' }]
  const cover = { background: '#112233', text: '#FFFFFF', align: 'center', frame: false, gradient: '#223344' }
  const { saved: from } = ds.save(
    {
      ...initial,
      frame,
      frameFrom: 'kept',
      slideLayoutFrom: 'kept',
      slideLayout: { margin: 48, titleAlign: 'left', cover },
    },
    'Source',
    0,
    null,
  )
  const runs = createProposals(db.db, ds, new BrandFileStore({}))
  const { requestId } = await runs.start({ ...input, from })
  const next = runs.review(requestId, { theme: { 'color.accent': '#123456' } })
  const p = decodeDesignSystemProposalView(next).proposal
  assert.ok(p.preview)
  assert.equal(p.preview.cover.theme['color.background'], '#112233')
  assert.equal(p.preview.cover.slideLayout.titleAlign, 'center')
  assert.deepEqual(p.preview.cover.frame, [])
  assert.deepEqual(p.preview.content.frame, frame)
  assert.equal(p.preview.content.theme['color.accent'], '#123456')
  const { saved } = ds.save(p, 'Copy', 1, null)
  const snap = resolveDesign({ designSystem: saved }, ds.catalog())
  const wire = s => ({
    theme: s.theme,
    brandAssets: s.brandAssets,
    frame: s.frame ?? [],
    slideLayout: s.slideLayout ?? null,
  })
  assert.deepEqual(p.preview, {
    cover: wire(designForLayout(snap, 'cover')),
    content: wire(designForLayout(snap, 'title-body')),
  })
  const item = decodeDesignSystemList(ds.list()).designSystems.find(row => row.id === saved.id)
  assert.deepEqual(item.preview, p.preview)
  assert.equal('preview' in ds.report(saved.id), false)
  const row = new SqliteDesignSystemStore(db.db).rows().find(entry => entry.id === saved.id)
  assert.equal('preview' in JSON.parse(row.payload), false)
  assert.throws(() =>
    decodeDesignSystemProposalView({
      ...next,
      proposal: { ...p, preview: { ...p.preview, cover: { ...p.preview.cover, raw: true } } },
    }),
  )
})

test('DOCX declarations precede the text and keep their source', async t => {
  const db = new SettingsDatabase(':memory:')
  t.after(() => db.close())
  const files = new BrandFileStore({
    parse: ({ name, bytes, brandFile }) => extractAttachment(name, bytes, { brandFile }),
  })
  const ns = 'xmlns:w="http://schemas.openxmlformats.org/wordprocessingml/2006/main"'
  const theme = `<a:theme xmlns:a="http://schemas.openxmlformats.org/drawingml/2006/main"><a:themeElements>
    <a:clrScheme name="Brand"><a:dk2><a:srgbClr val="1F2A44"/></a:dk2><a:accent1><a:srgbClr val="0b6e4f"/></a:accent1></a:clrScheme>
    <a:fontScheme name="Brand"><a:majorFont><a:latin typeface="Georgia"/></a:majorFont>
    <a:minorFont><a:latin typeface="Verdana"/></a:minorFont></a:fontScheme></a:themeElements></a:theme>`
  const style = (id, name, fields) =>
    `<w:style w:type="paragraph" w:styleId="${id}">${name && `<w:name w:val="${name}"/>`}<w:rPr>${fields}</w:rPr></w:style>`
  const styles =
    `<w:styles ${ns}>` +
    style('Binhthng', 'Normal', '<w:rFonts w:asciiTheme="minorHAnsi"/><w:sz w:val="21"/><w:color w:val="112233"/>') +
    style('Tiu', 'Title', '<w:rFonts w:ascii="Alegreya"/><w:sz w:val="60"/><w:color w:val="ab12cd"/>') +
    style(
      'u1',
      'heading 1',
      '<w:rFonts w:asciiTheme="majorHAnsi"/><w:sz w:val="48"/><w:color w:themeColor="accent1" w:val="BBBBBB"/>',
    ) +
    style('Heading2', '', '<w:rFonts w:hAnsi="Arial"/><w:sz w:val="36"/><w:color w:val="auto"/>') +
    style('Heading3', 'My Style', '<w:color w:val="DEADBE"/>') +
    style('u3', 'heading 3', '<w:sz w:val="0"/><w:color w:themeColor="text2" w:val="BBBBBB"/>') +
    style('u4', 'heading 4', '<w:color w:val="CCCCCC"/>') +
    '</w:styles>'
  // Word 2016 writes these values in a document without a design.
  const defaults =
    `<w:styles ${ns}>` +
    style(
      'u1',
      'heading 1',
      '<w:rFonts w:asciiTheme="majorHAnsi"/>' +
        '<w:color w:val="2F5496" w:themeColor="accent1" w:themeShade="BF"/><w:sz w:val="32"/>',
    ) +
    '</w:styles>'
  const office = theme
    .replaceAll('name="Brand"', 'name="Office"')
    .replace('1F2A44', '44546A')
    .replace('0b6e4f', '4472C4')
    .replace('Georgia', 'Calibri Light')
    .replace('Verdana', 'Calibri')
  async function upload(name, extra) {
    const writer = new ZipWriter(new Uint8ArrayWriter())
    const type = 'application/vnd.openxmlformats-officedocument.wordprocessingml.document.main+xml'
    await writer.add(
      '[Content_Types].xml',
      new TextReader(`<Types><Override PartName="/word/document.xml" ContentType="${type}"/></Types>`),
    )
    await writer.add(
      'word/document.xml',
      new TextReader(`<w:document ${ns}><w:body><w:p><w:r><w:t>Guide</w:t></w:r></w:p></w:body></w:document>`),
    )
    for (const [part, xml] of extra) await writer.add(part, new TextReader(xml))
    const bytes = await writer.close()
    return files.upload({
      sessionId: 'import',
      name,
      expectedRevision: 0,
      bytes: (async function* () {
        yield bytes
      })(),
      signal: new AbortController().signal,
    })
  }
  const view = await upload('Guide.DOCX', [
    ['word/styles.xml', styles],
    ['word/theme/theme1.xml', theme],
  ])
  assert.equal(view.state, 'ready')
  await upload('plain.docx', [
    ['word/styles.xml', defaults],
    ['word/theme/theme1.xml', office],
  ])
  await upload('damaged.docx', [
    ['word/styles.xml', '<broken>'],
    ['word/theme/theme1.xml', theme],
  ])
  const [guide, plain, damaged] = files.readFiles('import')
  assert.equal(guide.parts[0].label, 'style summary', 'DOCX_DECLARATIONS_MISSING')
  assert.deepEqual(guide.parts[0].text.split('\n'), [
    'Theme colours, declared: dk2 #1F2A44; accent1 #0B6E4F',
    'Theme fonts, declared: heading Georgia; body Verdana',
    'Title, declared: Alegreya, 30 pt, #AB12CD',
    'Heading 1, declared: Georgia, 24 pt, #0B6E4F',
    'Heading 2, declared: Arial, 18 pt',
    'Heading 3, declared: #1F2A44',
    'Normal, declared: Verdana, 10.5 pt, #112233',
  ])
  assert.deepEqual(guide.parts.slice(1), [{ label: 'lines 1-1', text: 'Guide' }])
  assert.deepEqual(plain.parts, [{ label: 'lines 1-1', text: 'Guide' }])
  assert.equal(
    damaged.parts[0].text,
    'Theme colours, declared: dk2 #1F2A44; accent1 #0B6E4F\nTheme fonts, declared: heading Georgia; body Verdana',
  )
  const at = { file: 'Guide.DOCX', location: 'style summary' }
  const runs = createProposals(db.db, system(db.db), files, {
    ...reading,
    theme: { 'color.accent': '#0B6E4F', 'type.heading': 24 },
    fileSources: { 'color.accent': at, 'type.heading': at },
    files: ['Guide.DOCX', 'plain.docx', 'damaged.docx'].map(file => ({ file, kind: 'guideline' })),
  })
  const { proposal: p } = decodeDesignSystemProposalView(await runs.start(input))
  assert.equal(p.review.methods['color.accent'], 'docx.declared')
  // A size of a printed page is not a slide size, so the size of the starting design system stays.
  assert.equal(p.sources['type.heading'], 'kept')
  assert.equal(p.theme['type.heading'], 36)
})

/** A PDF with `count` pages of the same content stream. */
function brandPdfBytes(stream, count = 1) {
  const kids = Array.from({ length: count }, (_, i) => i + 5 + ' 0 R')
  const objects = [
    '<< /Type /Catalog /Pages 2 0 R >>',
    `<< /Type /Pages /Kids [${kids.join(' ')}] /Count ${count} >>`,
    '<< /Type /Font /Subtype /Type1 /BaseFont /ABCDEF+Helvetica /Encoding /WinAnsiEncoding >>',
    `<< /Length ${stream.length} >>\nstream\n${stream}\nendstream`,
    ...kids.map(
      () =>
        '<< /Type /Page /Parent 2 0 R /MediaBox [0 0 200 100] /Resources << /Font << /F1 3 0 R >> >> /Contents 4 0 R >>',
    ),
  ]
  let data = '%PDF-1.4\n',
    xref = '0000000000 65535 f \n'
  for (const [i, obj] of objects.entries()) {
    xref += String(data.length).padStart(10, '0') + ' 00000 n \n'
    data += `${i + 1} 0 obj\n${obj}\nendobj\n`
  }
  return Buffer.from(
    data +
      `xref\n0 ${objects.length + 1}\n${xref}trailer\n<< /Size ${objects.length + 1} /Root 1 0 R >>\nstartxref\n${data.length}\n%%EOF\n`,
    'ascii',
  )
}

test('PDF pages need consent and text uses operator evidence', async t => {
  const db = new SettingsDatabase(':memory:'),
    parser = new AttachmentParser(),
    files = new BrandFileStore(parser)
  t.after(async () => {
    db.close()
    await parser.close()
  })
  const upload = (name, bytes) =>
    files.upload({
      sessionId: 'import',
      name,
      expectedRevision: 0,
      bytes: (async function* () {
        yield bytes
      })(),
      signal: new AbortController().signal,
    })
  const scan = brandPdfBytes('q 200 0 0 100 0 0 cm BI /W 1 /H 1 /CS /RGB /BPC 8 /F /AHx ID FF0000> EI Q', 5)
  const task = getDocument({ data: new Uint8Array(scan), verbosity: 0 }),
    f = (await task.promise).canvasFactory
  await task.destroy()
  assert.ok(f?.create && f.destroy, 'PDF_CANVAS_FACTORY_MISSING')
  await parser.parse({
    name: 'ok.pdf',
    bytes: brandPdfBytes('BT /F1 12 Tf 10 40 Td (OK) Tj ET'),
    signal: new AbortController().signal,
  })
  const file = await upload('scan.pdf', scan)
  assert.deepEqual([file.state, file.read, file.rejectionCode], ['ready', false, null], 'PDF_PAGES_REJECTED')
  const tool = 'read_design_references',
    documents = ['type.PDF', 'large.pdf'].map(file => ({ file, kind: 'document' })),
    run = inspect => createProposals(db.db, system(db.db), files, { ...reading, files: documents }, inspect)
  const yes = run(async tools => {
    const { content } = await tools.executor.execute(tool, {})
    assert.equal(content.length, 8)
    assert.deepEqual(
      content.filter(c => c.type === 'text').map(c => JSON.parse(c.text).location),
      ['page 1', 'page 2', 'page 3', 'page 4'],
    )
    const png = sharp(Buffer.from(content[1].data, 'base64')),
      m = await png.metadata()
    assert.deepEqual([m.format, m.width, m.height], ['png', 1280, 640])
    assert.deepEqual(
      [...(await png.extract({ left: 640, top: 320, width: 1, height: 1 }).removeAlpha().raw().toBuffer())],
      [255, 0, 0],
    )
  })
  const { proposal } = await yes.start({ ...input, words: '', inspectVisuals: true })
  assert.deepEqual(
    proposal.review.references,
    ['page 1', 'page 2', 'page 3', 'page 4'].map(page => 'scan.pdf · ' + page),
  )
  assert.deepEqual(
    proposal.notUsed.filter(item => item.text === 'scan.pdf').map(item => item.reason),
    ['DeckAgent read only a part of this file.'],
  )
  await upload(
    'type.PDF',
    brandPdfBytes(
      '0 1 0 RG 0 0 1 rg 0 0 5 5 re f 1 0 0 rg 0 0 10 10 re f 1 0 0 rg BT /F1 12 Tf 10 40 Td (Guide) Tj ET',
    ),
  )
  const [doc] = files.readFiles('import')
  assert.deepEqual(doc.parts[0], {
    label: 'style summary',
    text: [
      'PDF fonts: Helvetica: 1',
      'PDF text colours, as the count of characters: #FF0000: 5',
      'PDF shape colours, as the covered percent of one page: #FF0000: 0.5; #0000FF: 0.1',
    ].join('\n'),
  })
  assert.deepEqual([doc.parts[1].label, doc.parts[1].text.trim()], ['p. 1', 'Guide'])
  // An image of 20 million pixels is over the limit. The text and the fills of its page stay.
  const large =
    'BT /F1 12 Tf (Large) Tj ET 0 0 1 rg BI /W 5000 /H 4000 /CS /RGB /BPC 8 /F /AHx ID FF0000> EI 0 0 10 10 re f'
  assert.equal((await upload('large.pdf', brandPdfBytes(large))).read, true)
  assert.match(
    files.readFiles('import')[1].parts[0].text,
    /^PDF shape colours, as the covered percent of one page: #0000FF: 0\.5$/m,
  )
  assert.deepEqual(
    files.pdfSamples('import').map(sample => sample.pages.length),
    [4, 1, 0],
  )
  // Each page is 200 by 100 pt, also a page with an image over the limit.
  assert.deepEqual(
    files.pdfSamples('import').map(sample => sample.isLandscape),
    [true, true, true],
  )
  const no = run(async tools => {
    assert.equal(
      tools.schemas.some(s => s.name === tool),
      false,
    )
    assert.equal((await tools.executor.execute(tool, {})).isError, true)
  })
  assert.equal((await no.start({ ...input, inspectVisuals: false })).proposal.review.references, undefined)
})

const textBox = (y, text, color) => [
  'rect',
  1219200,
  y,
  9144000,
  685800,
  null,
  { text, color, font: 'Arial', size: 1800 },
]

const mark = (x, width, color) => ['rect', x, 5000000, width, 685800, color]
const summary = { file: 'roles.pptx', location: 'style summary' }

const guidePlace = guide => ({ file: 'brand.md', location: `lines 1-${guide.length}` })

/** The kind of the guideline and one color row for each use of each line. */
function guideFacts(guide) {
  const from = guidePlace(guide)
  const row = (quote, text) => {
    const [role, value] = text.split(' ')
    const isBanned = role === 'banned'
    return { value, role: isBanned ? 'none' : role, use: isBanned ? 'banned' : 'allowed', quote, from }
  }
  return {
    files: [{ file: 'brand.md', kind: 'guideline' }],
    colors: guide.flatMap(([line, ...uses]) => uses.map(text => row(line, text))),
  }
}

/**
 * Reads a deck with one list of shapes for each slide, other `decks`, and a guideline `brand.md`, with fixed replies.
 * Each item of `guide` is one line of the guideline and the uses that the model finds in it, as `accent #0E7C93`.
 */
function deckReader(t) {
  const db = new SettingsDatabase(':memory:')
  t.after(() => db.close())
  const ds = system(db.db)
  // Many readings use the same slides and the same guideline, and a reading does not change the store.
  const imported = new Map(),
    samples = new Map()
  async function importFiles(slideShapes, { photo = false, guide = null, decks = [] }) {
    const files = new BrandFileStore(
      { parse: ({ name, bytes, brandFile }) => extractAttachment(name, bytes, { brandFile }) },
      readPptxPictures,
      readPptxStyle,
    )
    const build = () =>
      samplePptx({
        logo: Uint8Array.of(1),
        other: Uint8Array.of(2),
        slides: slideShapes.map(() => (photo ? [['logo', 0, 0, 12192000, 6858000]] : [])),
        slideShapes,
      })
    if (slideShapes && !photo && !samples.has(slideShapes)) samples.set(slideShapes, await build())
    for (const [name, bytes] of [
      ...(slideShapes ? [['roles.pptx', photo ? await build() : samples.get(slideShapes)]] : []),
      ...decks,
      ...(guide === null ? [] : [['brand.md', Buffer.from(guide.map(([line]) => line).join('\n'))]]),
    ])
      await files.upload({
        sessionId: 'import',
        name,
        expectedRevision: 0,
        bytes: (async function* () {
          yield bytes
        })(),
        signal: new AbortController().signal,
      })
    return files
  }
  /** The last draft after one turn for each item of `turns`, a pair of the words and the reply. */
  async function readTurns(slideShapes, turns, options = {}) {
    const known = imported.get(slideShapes) ?? new Map()
    imported.set(slideShapes, known)
    const { guide = null, ...others } = options
    const isShared = Object.keys(others).length === 0
    const files = (isShared && known.get(guide)) || (await importFiles(slideShapes, options))
    if (isShared) known.set(guide, files)
    const facts = guide ? guideFacts(guide) : {}
    const replies = turns.map(([, reply], turn) => (turn === 0 ? { ...facts, ...reply } : reply))
    const runs = createProposals(db.db, ds, files, replies)
    let view
    for (const [words] of turns)
      view = decodeDesignSystemProposalView(
        await runs.start({ ...input, words, ...(view ? { previousRequestId: view.requestId } : {}) }),
      )
    return view.proposal
  }
  const read = (slideShapes, response = reading, words = '', options = undefined) =>
    readTurns(slideShapes, [[words, response]], options)
  return { ds, read, readTurns }
}

test('a near tie of observed accents does not block the save', async t => {
  const { ds, read } = deckReader(t)
  const row = (accent, body, color) => [
    ['rect', 0, 0, 12192000, 6858000, 'FAFAFA'],
    ['roundRect', 1219200, 2057400, 6096000, 2057400, 'EAF0F5'],
    textBox(342900, 'Title', '123456'),
    textBox(2743200, body, color),
    accent,
  ]
  const first = row(mark(0, 1828800, 'CC3300'), 'An extended paragraph', '222222')
  const second = row(mark(0, 1219200, '0066CC'), 'Word', '333333')
  const copy = row(mark(60960, 1219200, '0066CC'), 'Different and much longer copy on the same layout', '333333')
  const clash = { subject: 'color.accent', values: ['#CC3300', '#0066CC'] }
  const insights = { questions: ['Accent #cc3300 or #0066CC?'] }
  const p = await read([first, second, copy], { ...reading, conflicts: [clash], insights })
  assert.equal(p.theme['color.accent'], '#CC3300', 'OBSERVED_ACCENT_MISSING')
  assert.equal(p.theme['color.text'], '#222222')
  assert.deepEqual(p.fileSources['color.accent'], { file: 'roles.pptx', location: 'slide 1' })
  assert.equal(p.review.methods['color.accent'], 'pptx.observed.slides')
  const items = p.profile.characteristics.items.filter(i => i.key.startsWith('color.observed-'))
  assert.deepEqual(
    items.map(i => [i.key, i.value]),
    [
      ['color.observed-background', '#FAFAFA'],
      ['color.observed-surface', '#EAF0F5'],
      ['color.observed-accent', '#CC3300'],
      ['color.observed-heading', '#123456'],
      ['color.observed-body', '#222222'],
    ],
  )
  assert.deepEqual(
    items.slice(1, 4).map(i => i.provenance.method),
    ['pptx.observed.area', 'pptx.observed.slides', 'pptx.observed.characters'],
  )
  assert.ok(p.review.warnings.includes('Observed accent colors are close. Review #CC3300 and #0066CC.'))
  assert.deepEqual([p.conflicts, p.review.questions, p.review.blocking], [[], [], []])
  assert.equal(ds.save(p, 'Observed', 0, null).saved.version, 1)
  const keep = [
    'Surface #CC3300 or #0066CC?',
    'Accent #CC3300?',
    'Accent 2 #CC3300 or #0066CC?',
    'Accent on cover #CC3300 or #0066CC?',
  ]
  const mixed = await read([first, second], { ...reading, insights: { questions: [...keep, ...insights.questions] } })
  assert.deepEqual(mixed.review.questions, keep)
  const ban = hex => read([first, second], reading, 'Accent is not ' + hex + '.')
  const blue = await ban('#CC3300')
  assert.equal(blue.theme['color.accent'], '#0066CC')
  for (const draft of [blue, await ban('#0066CC')])
    assert.ok(!draft.review.warnings.some(w => w.startsWith('Observed accent')))
  // Two designs of three have the first color, and one design has the second color. This is less than 2/3.
  const below = await read([first, [mark(0, 1828800, 'CC3300')], second])
  assert.deepEqual(
    below.review.warnings.filter(w => w.startsWith('Observed accent')),
    [],
  )
  const weak = await read([[mark(0, 1219200, 'EEEEEE')]], { ...reading, theme: { 'color.accent': '#123456' } })
  assert.equal(weak.theme['color.accent'], '#2563EB')
  assert.equal(weak.sources['color.accent'], 'kept')
  const photo = await read([first], reading, '', { photo: true })
  assert.equal(photo.sources['color.text'], 'kept')
  assert.equal(photo.theme['color.accent'], '#CC3300')
  assert.equal((await read([second])).theme['color.accent'], '#0066CC')
  const user = await read([first, second], { ...reading, theme: { 'color.accent': '#884422' } }, 'Use accent #884422.')
  assert.equal(user.theme['color.accent'], '#884422')
  assert.equal(user.sources['color.accent'], 'words')
  // The leader and the second accent change places, so that the draft keeps both colors.
  const pair = await read([first, second], {
    ...reading,
    theme: { 'color.accent': '#0066CC', 'color.accent2': '#CC3300' },
    fileSources: { 'color.accent': summary, 'color.accent2': summary },
  })
  assert.deepEqual([pair.theme['color.accent'], pair.theme['color.accent2']], ['#CC3300', '#0066CC'])
  assert.deepEqual(pair.fileSources['color.accent2'], { file: 'roles.pptx', location: 'slide 2' })
  // One large highlight on one slide is not the accent of a deck.
  const highlight = [mark(0, 6096000, 'F2DC1E')]
  const often = await read([highlight, first, [mark(0, 1828800, 'CC3300')]])
  assert.equal(often.theme['color.accent'], '#CC3300')
  // A request without a color code is in the value of the model.
  const warm = { ...reading, theme: { 'color.accent': '#884422' } }
  const request = await read([first], warm, 'Make the accent warmer.')
  assert.deepEqual([request.theme['color.accent'], request.sources['color.accent']], ['#884422', 'inferred'])
  // A word for all colors names no role, so a guess of the model does not replace a color of the slides.
  for (const words of ['', 'Use the colors of my deck.', 'Keep this palette.', 'D\u00f9ng m\u00e0u c\u1ee7a deck.'])
    assert.equal((await read([first], warm, words)).theme['color.accent'], '#CC3300', words)
  // The warning names each color with 2/3 of the strength of the first color.
  const third = row(mark(0, 914400, '118833'), 'Text', '444444')
  const three = await read([first, second, third])
  assert.ok(
    three.review.warnings.includes('Observed accent colors are close. Review #CC3300, #0066CC and #118833.'),
    three.review.warnings.join(' '),
  )
  // The white text of a dark slide stays a characteristic, because the draft has a light background.
  const night = [['rect', 0, 0, 12192000, 6858000, '101820'], textBox(2743200, 'A long white paragraph', 'FFFFFF')]
  const dark = await read([night])
  assert.equal(dark.sources['color.text'], 'kept')
  assert.deepEqual(dark.review.blocking, [])
  assert.equal(dark.profile.characteristics.items.find(i => i.key === 'color.observed-body').value, '#FFFFFF')
  // Without a mark on the slides, a checked color of the summary stays.
  const titled = await read([[textBox(342900, 'Title', '0B6E4F'), textBox(2743200, 'A body text', '222222')]], {
    ...reading,
    theme: { 'color.accent': '#0B6E4F' },
    fileSources: { 'color.accent': summary },
  })
  assert.equal(titled.theme['color.accent'], '#0B6E4F')
  assert.deepEqual(titled.fileSources['color.accent'], summary)
})

// Teal is on four slides, orange on three, green on two and yellow on one. The text is dark grey.
const brandSlides = [
  ['0E7C93', 'D9531E', '7AB800', 'F2DC1E'],
  ['0E7C93', 'D9531E', '7AB800'],
  ['0E7C93', 'D9531E'],
  ['0E7C93'],
].map(colors => [
  textBox(2743200, 'A body text', '2A3339'),
  ...colors.map((color, at) => mark(at * 2438400, 1828800, color)),
])

const accentRoles = ['color.accent', 'color.accent2', 'color.accent3']
const accentsOf = draft => accentRoles.map(key => draft.theme[key])

/** A reading of the model that cites the style summary for each accent. An accent without a color is absent. */
function accentReading(...colors) {
  const cited = colors.flatMap((color, at) => (color ? [['color.accent' + (at ? at + 1 : ''), color]] : []))
  return {
    ...reading,
    theme: Object.fromEntries(cited),
    fileSources: Object.fromEntries(cited.map(([key]) => [key, summary])),
  }
}

test('the slides give three different accents for each reading of the model', async t => {
  const { ds, read } = deckReader(t)
  for (const colors of [
    [],
    ['#0E7C93'],
    [null, '#7AB800', '#0E7C93'],
    ['#7AB800', '#0E7C93', '#2A3339'],
    ['#0E7C93', '#7AB800', '#D9531E'],
    ['#0E7C93', '#7AB800', '#F2DC1E'],
  ]) {
    const draft = await read(brandSlides, accentReading(...colors))
    assert.deepEqual(accentsOf(draft), ['#0E7C93', '#D9531E', '#7AB800'], colors.join())
    for (const key of accentRoles) {
      assert.equal(draft.sources[key], 'file')
      assert.deepEqual(draft.fileSources[key], { file: 'roles.pptx', location: 'slide 1' })
      assert.equal(draft.review.methods[key], 'pptx.observed.slides')
    }
    assert.deepEqual(draft.review.blocking, [])
  }
  const draft = await read(brandSlides, accentReading())
  assert.equal(ds.save(draft, 'Accents', 0, null).saved.version, 1)
})

test('a decision of the user or of a guideline keeps its accent role', async t => {
  const { read } = deckReader(t)
  const inWords = (key, value) => ({ ...reading, theme: { [key]: value } })
  for (const [words, response, expected] of [
    ['Accent 2 is #F2DC1E.', inWords('color.accent2', '#F2DC1E'), ['#0E7C93', '#F2DC1E', '#D9531E']],
    ['Accent 3 is #D9531E.', inWords('color.accent3', '#D9531E'), ['#0E7C93', '#7AB800', '#D9531E']],
    ['Accent 2 is #0E7C93.', inWords('color.accent2', '#0E7C93'), ['#D9531E', '#0E7C93', '#7AB800']],
    ['Accent 2 is #2A3339.', inWords('color.accent2', '#2A3339'), ['#0E7C93', '#2A3339', '#D9531E']],
    ['Accent 2 is not #D9531E.', reading, ['#0E7C93', '#7AB800', '#D9531E']],
    ['Accent is not #D9531E.', reading, ['#0E7C93', '#7AB800', '#F2DC1E']],
    [
      'Accent is #0E7C93. Accent 2 is #0E7C93.',
      { ...reading, theme: { 'color.accent': '#0E7C93', 'color.accent2': '#0E7C93' } },
      ['#0E7C93', '#0E7C93', '#D9531E'],
    ],
    ['Second accent is not #D9531E.', reading, ['#0E7C93', '#7AB800', '#D9531E']],
    ['M\u00e0u nh\u1ea5n th\u1ee9 hai kh\u00f4ng ph\u1ea3i #D9531E.', reading, ['#0E7C93', '#7AB800', '#D9531E']],
    ['M\u00e0u nh\u1ea5n ph\u1ee5 1 kh\u00f4ng ph\u1ea3i #D9531E.', reading, ['#0E7C93', '#7AB800', '#D9531E']],
    ['Use #F2DC1E.', accentReading('#0E7C93', '#7AB800', '#F2DC1E'), ['#0E7C93', '#D9531E', '#F2DC1E']],
    // The words ask for the color, but not for two roles with it.
    ['Use #0E7C93.', accentReading('#0E7C93', '#0E7C93'), ['#0E7C93', '#D9531E', '#7AB800']],
    // One name with two colors is no conflict. The first color gets a name of one role.
    ...[
      'The secondary color is #F2DC1E and #7AB800.',
      'M\u00e0u ph\u1ee5 l\u00e0 #F2DC1E v\u00e0 #7AB800.',
      'The accents are #F2DC1E and #7AB800.',
      'C\u00e1c m\u00e0u nh\u1ea5n l\u00e0 #F2DC1E v\u00e0 #7AB800.',
    ].map(words => [
      words,
      { ...reading, theme: { 'color.accent2': '#F2DC1E', 'color.accent3': '#7AB800' } },
      ['#0E7C93', '#F2DC1E', '#7AB800'],
    ]),
  ]) {
    const draft = await read(brandSlides, response, words)
    assert.deepEqual(accentsOf(draft), expected, words)
    assert.equal(draft.theme['color.text'], '#2A3339', words)
    assert.deepEqual(draft.review.blocking, [], words)
  }

  // The slides decide the text also when the user gives its color to an accent.
  const both = { ...reading, theme: { 'color.accent2': '#2A3339', 'color.text': '#101010' } }
  const deckText = await read(brandSlides, both, 'Accent 2 is #2A3339. Use the colors of my deck.')
  assert.deepEqual([deckText.theme['color.accent2'], deckText.theme['color.text']], ['#2A3339', '#2A3339'])

  // The model leaves out a color that the user asks for. The role waits for the user, and it takes no other color.
  const omitted = await read(brandSlides, reading, 'Accent 2 is #F2DC1E.')
  assert.deepEqual(accentsOf(omitted), ['#0E7C93', '#0D9488', '#D9531E'])
  assert.deepEqual(omitted.review.blocking, ['Check the requested color #F2DC1E.'])

  const secondary = value => ['Secondary accent ' + value, 'accent2 ' + value]
  const ink = ['Text #2A3339', 'text #2A3339']
  const guide = [secondary('#F2DC1E'), ink]
  const cited = { file: 'brand.md', location: 'lines 1-2' }
  const from = values => ({
    ...reading,
    theme: values,
    fileSources: Object.fromEntries(Object.keys(values).map(key => [key, cited])),
  })
  const guided = await read(brandSlides, from({ 'color.accent2': '#F2DC1E' }), '', { guide })
  assert.deepEqual(accentsOf(guided), ['#0E7C93', '#F2DC1E', '#D9531E'])
  assert.deepEqual(guided.fileSources['color.accent2'], cited)
  // A color that the guideline gives to another role is no decision for an accent. The named color fills its own role.
  const twice = await read(brandSlides, from({ 'color.accent2': '#F2DC1E', 'color.accent3': '#F2DC1E' }), '', { guide })
  assert.deepEqual(accentsOf(twice), ['#0E7C93', '#F2DC1E', '#D9531E'])
  const text = await read(brandSlides, from({ 'color.text': '#2A3339', 'color.accent3': '#2A3339' }), '', { guide })
  assert.deepEqual(accentsOf(text), ['#0E7C93', '#F2DC1E', '#D9531E'])
  // A guideline can give one color to two roles. A color without a role is no decision.
  for (const [lines, values, expected] of [
    [
      [secondary('#2A3339'), ink],
      ['color.accent2', 'color.text'],
      ['#0E7C93', '#2A3339', '#D9531E'],
    ],
    [
      [secondary('#2A3339'), ink],
      ['color.accent3', 'color.text'],
      ['#0E7C93', '#D9531E', '#7AB800'],
    ],
    [
      [secondary('#F2DC1E'), ink],
      ['color.accent2', 'color.text'],
      ['#0E7C93', '#F2DC1E', '#D9531E'],
    ],
    [
      [['Brand color #2A3339', 'none #2A3339'], ['We opened in 1990']],
      ['color.accent2', 'color.text'],
      ['#0E7C93', '#D9531E', '#7AB800'],
    ],
  ]) {
    const equal = from(Object.fromEntries(values.map(key => [key, '#2A3339'])))
    const draft = await read(brandSlides, equal, '', { guide: lines })
    assert.deepEqual(accentsOf(draft), expected, lines.join() + values.join())
    assert.equal(draft.theme['color.text'], '#2A3339', lines.join())
  }
  const navyGuide = [['Primary: #112233', 'accent #112233'], ['We opened in 1990']]
  const navy = await read(brandSlides, from({ 'color.accent': '#112233' }), '', { guide: navyGuide })
  assert.deepEqual(accentsOf(navy), ['#112233', '#0E7C93', '#D9531E'])
  // The model cites the counts of the deck. The same color in a guideline or on a slide text is no decision.
  const [front, ...others] = brandSlides
  const mention = [[...front, textBox(4572000, 'Yellow #F2DC1E', '2A3339')], ...others]
  for (const [slides, options] of [
    [brandSlides, { guide: [['Border #F2DC1E.', 'border #F2DC1E']] }],
    [mention, {}],
  ]) {
    const draft = await read(slides, accentReading('#0E7C93', '#F2DC1E'), '', options)
    assert.deepEqual(accentsOf(draft), ['#0E7C93', '#D9531E', '#7AB800'], JSON.stringify(options))
  }

  const conflicts = [{ subject: 'color.accent2', values: ['#F2DC1E', '#7AB800'] }]
  const open = await read(brandSlides, { ...reading, conflicts })
  assert.deepEqual(open.conflicts, conflicts)
  assert.deepEqual(accentsOf(open), ['#0E7C93', '#0D9488', '#D9531E'])
})

test('a request for another accent without a color code keeps the color of the model', async t => {
  const { read } = deckReader(t)
  // The model can cite the deck for a color that is also on the slides.
  const second = { ...reading, theme: { 'color.accent2': '#F2DC1E' } }
  const third = { ...reading, theme: { 'color.accent3': '#F2DC1E' } }
  const onSecond = ['#0E7C93', '#F2DC1E', '#D9531E']
  const onThird = ['#0E7C93', '#D9531E', '#F2DC1E']
  for (const [words, reply, expected] of [
    ['Make accent 2 yellow.', accentReading(null, '#F2DC1E'), onSecond],
    ['Make the second accent yellow.', second, onSecond],
    ['Make the secondary color yellow.', second, onSecond],
    ['Make the secondary colour yellow.', second, onSecond],
    ['\u0110\u1ed5i m\u00e0u ph\u1ee5 sang v\u00e0ng.', second, onSecond],
    ['\u0110\u1ed5i m\u00e0u nh\u1ea5n ph\u1ee5 sang v\u00e0ng.', second, onSecond],
    ['\u0110\u1ed5i m\u00e0u nh\u1ea5n ph\u1ee5 1 sang v\u00e0ng.', second, onSecond],
    ['\u0110\u1ed5i m\u00e0u nh\u1ea5n 2 sang v\u00e0ng.', second, onSecond],
    ['\u0110\u1ed5i m\u00e0u nh\u1ea5n th\u1ee9 2 sang v\u00e0ng.', second, onSecond],
    ['\u0110\u1ed5i m\u00e0u nh\u1ea5n th\u1ee9 hai sang v\u00e0ng.', second, onSecond],
    ['Make the third accent yellow.', accentReading(null, null, '#F2DC1E'), onThird],
    ['\u0110\u1ed5i m\u00e0u nh\u1ea5n ph\u1ee5 2 sang v\u00e0ng.', third, onThird],
    ['\u0110\u1ed5i m\u00e0u nh\u1ea5n 3 sang v\u00e0ng.', third, onThird],
    ['\u0110\u1ed5i m\u00e0u nh\u1ea5n th\u1ee9 3 sang v\u00e0ng.', third, onThird],
    ['\u0110\u1ed5i m\u00e0u nh\u1ea5n th\u1ee9 ba sang v\u00e0ng.', third, onThird],
    // The words name no accent: a label, the accent without a color of the model, and each color of the deck.
    ['\u0110\u1ed5i m\u00e0u nh\u00e3n ph\u1ee5 sang v\u00e0ng.', second, ['#0E7C93', '#D9531E', '#7AB800']],
    ['Use the second accent for charts.', reading, ['#0E7C93', '#D9531E', '#7AB800']],
    ['Use the colors of my deck.', second, ['#0E7C93', '#D9531E', '#7AB800']],
    // The color of a subtitle has the letters of the secondary color in Vietnamese.
    ['\u0110\u1ed5i m\u00e0u ph\u1ee5 \u0111\u1ec1 sang v\u00e0ng.', second, ['#0E7C93', '#D9531E', '#7AB800']],
    [
      '\u0110\u1ed5i c\u00e1c m\u00e0u ph\u1ee5 \u0111\u1ec1 sang v\u00e0ng.',
      second,
      ['#0E7C93', '#D9531E', '#7AB800'],
    ],
  ])
    assert.deepEqual(accentsOf(await read(brandSlides, reply, words)), expected, words)
  // A plural name is the name of two or three accents.
  const warm = ['#9A3412', '#B45309', '#A16207']
  const warmer = { ...reading, theme: Object.fromEntries(accentRoles.map((key, at) => [key, warm[at]])) }
  for (const [words, main] of [
    ['Make the accents warmer.', '#9A3412'],
    ['C\u00e1c m\u00e0u nh\u1ea5n \u1ea5m h\u01a1n.', '#9A3412'],
    ['Make the secondary accents warmer.', '#0E7C93'],
    ['Make the secondary colors warmer.', '#0E7C93'],
    ['Make the secondary colours warmer.', '#0E7C93'],
    ['C\u00e1c m\u00e0u ph\u1ee5 \u1ea5m h\u01a1n.', '#0E7C93'],
    ['C\u00e1c m\u00e0u nh\u1ea5n ph\u1ee5 \u1ea5m h\u01a1n.', '#0E7C93'],
  ])
    assert.deepEqual(accentsOf(await read(brandSlides, warmer, words)), [main, ...warm.slice(1)], words)
  // The Host gives teal to the accent. Words that only name a role do not keep teal or the text color in it.
  for (const [words, colors] of [
    ['Use the second accent for charts.', ['#7AB800', '#0E7C93', '#D9531E']],
    ['Use the accent for titles and the second accent for charts.', ['#7AB800', '#0E7C93', '#D9531E']],
    ['Use the third accent for charts.', [null, '#7AB800', '#0E7C93']],
    ['Use the third accent for charts.', ['#0E7C93', '#7AB800', '#2A3339']],
  ])
    assert.deepEqual(
      accentsOf(await read(brandSlides, accentReading(...colors), words)),
      ['#0E7C93', '#D9531E', '#7AB800'],
      words + colors.join(),
    )
  for (const colors of [
    [null, '#0E7C93'],
    ['#0E7C93', '#0E7C93'],
  ]) {
    const same = await read(brandSlides, accentReading(...colors), 'Make accent 2 the same as the accent.')
    assert.deepEqual(accentsOf(same), ['#0E7C93', '#0E7C93', '#D9531E'], colors.join())
  }
})

test('a request for the main accent without a color code keeps the color of the model', async t => {
  const { read } = deckReader(t)
  const green = '#7AB800'
  const asked = [green, '#0E7C93', '#D9531E']
  const observed = ['#0E7C93', '#D9531E', green]
  // The model can cite the deck for a color that is also on the slides.
  for (const [expected, ...sentences] of [
    [
      asked,
      'Make the accent green.',
      'Use green for the accent.',
      'I want a green accent.',
      'The accent color should be green.',
      'Accent: green.',
      'Make the main color green.',
      'Make the main colour green.',
      'Make the primary color green.',
      'M\u00e0u nh\u1ea5n ch\u00ednh m\u00e0u xanh l\u00e1.',
      'M\u00e0u nh\u1ea5n: xanh l\u00e1.',
      'D\u00f9ng m\u00e0u nh\u1ea5n xanh l\u00e1.',
      '\u0110\u1ed5i m\u00e0u nh\u1ea5n sang xanh l\u00e1.',
      'M\u00e0u ch\u00ednh l\u00e0 xanh l\u00e1.',
      'Use the accent for titles. Make the accent green.',
      'Keep the accent green.',
      'L\u1ea5y m\u00e0u nh\u1ea5n xanh l\u00e1.',
      '\u0110\u1ed5i m\u00e0u nh\u1ea5n c\u1ee7a deck sang xanh l\u00e1.',
      'The accent and the titles should be green.',
      'Use the accent and the text color green.',
    ],
    // A sentence about the use of the accent asks for no color.
    [
      observed,
      'Use the accent for titles.',
      'Prefer the accent color for titles.',
      'Titles use the accent.',
      'Accent on charts, not on tables.',
      'Keep it simple. Accent for titles.',
      'Use the accent of my deck.',
      'D\u00f9ng m\u00e0u nh\u1ea5n cho ti\u00eau \u0111\u1ec1.',
      'D\u00f9ng m\u00e0u nh\u1ea5n ch\u00ednh cho ti\u00eau \u0111\u1ec1.',
      'S\u1eed d\u1ee5ng m\u00e0u nh\u1ea5n tr\u00ean bi\u1ec3u \u0111\u1ed3.',
      'M\u00e0u nh\u1ea5n c\u1ee7a deck m\u1eabu.',
      'Take the accent from my deck.',
      'Keep the accent color of my deck.',
      'Use one accent per slide.',
      'Take the accent and the text color from my deck.',
      'L\u1ea5y m\u00e0u nh\u1ea5n t\u1eeb deck.',
      'Gi\u1eef nguy\u00ean m\u00e0u nh\u1ea5n c\u1ee7a deck.',
      'Lay mau chinh tu deck.',
      'M\u1ed7i slide d\u00f9ng m\u1ed9t m\u00e0u nh\u1ea5n.',
      'D\u00f9ng m\u1ed9t m\u00e0u nh\u1ea5n m\u1ed7i slide.',
      'L\u1ea5y m\u00e0u ch\u00ednh v\u00e0 m\u00e0u ph\u1ee5 t\u1eeb deck.',
    ],
    // The words name no accent: the exact colors of the deck, and each color of the deck.
    [
      observed,
      'L\u1ea5y m\u00e0u ch\u00ednh x\u00e1c t\u1eeb deck.',
      'Lay mau chinh xac tu deck.',
      'Use the colors of my deck.',
    ],
  ])
    for (const words of sentences)
      for (const reply of [accentReading(green), { ...reading, theme: { 'color.accent': green } }])
        assert.deepEqual(accentsOf(await read(brandSlides, reply, words)), expected, words)
})

test('a declared theme gives its accents before the colors that the slides use', async t => {
  const { read } = deckReader(t)
  const at = { file: 'brand.pptx', location: 'style summary' }
  const onSlide = { file: 'brand.pptx', location: 'slide 1' }
  // The declared accents are green, red and yellow. Yellow is on three slides, green on two, blue on one, red on none.
  const deck = (colors = {}) =>
    syntheticPptx({
      theme: { ...syntheticTheme, colors: { ...syntheticTheme.colors, ...colors } },
      slides: [['F2A541', '0B6E4F', '123456'], ['F2A541', '0B6E4F'], ['F2A541']].map(marks => ({
        shapes: marks.map((srgb, x) => ({
          prst: 'rect',
          box: [x * 2438400, 5000000, 1828800, 685800],
          fill: { srgb },
        })),
      })),
    })
  const brand = ['brand.pptx', await deck()]
  const reply = theme => ({
    ...reading,
    theme: { 'color.accent': '#0B6E4F', ...theme },
    fileSources: Object.fromEntries(['color.accent', ...Object.keys(theme)].map(key => [key, at])),
  })
  const other = ['other.pptx', await deck({ accent2: '3D5A80' })]
  for (const [decks, words, response, expected, places] of [
    [[brand], '', reply({}), ['#0B6E4F', '#C8553D', '#F2A541'], [at, at]],
    // The model gives a color of the counts, and the theme does not declare it.
    [[brand], '', reply({ 'color.accent2': '#123456' }), ['#0B6E4F', '#C8553D', '#F2A541'], [at, at]],
    [
      [brand],
      'Make the second accent blue.',
      reply({ 'color.accent2': '#123456' }),
      ['#0B6E4F', '#123456', '#F2A541'],
      [at, at],
    ],
    // Without a declared second accent, the slides give it. The declared third accent stays in its own role.
    ...['Do not use #C8553D.', 'Accent is not #C8553D.', 'Accent 2 is not #C8553D.'].map(words => [
      [brand],
      words,
      reply({}),
      ['#0B6E4F', '#123456', '#F2A541'],
      [onSlide, at],
    ]),
    [
      [['brand.pptx', await deck({ accent2: '0B6E4F' })]],
      'Use the accent for titles and the second accent for charts.',
      reply({}),
      ['#0B6E4F', '#123456', '#F2A541'],
      [onSlide, at],
    ],
    // The user forbids the color of the first deck, so the second deck decides.
    [
      [brand, other],
      'Do not use #C8553D.',
      reply({}),
      ['#0B6E4F', '#3D5A80', '#F2A541'],
      [{ file: 'other.pptx', location: 'style summary' }, at],
    ],
  ]) {
    const draft = await read(null, response, words, { decks })
    const label = words + ' ' + decks.length + ' ' + JSON.stringify(response.theme)
    assert.deepEqual(accentsOf(draft), expected, label)
    assert.deepEqual([draft.fileSources['color.accent2'], draft.fileSources['color.accent3']], places, label)
    assert.deepEqual(draft.review.blocking, [], label)
  }

  // The model cites the counts of a deck without a theme. The theme of the other deck has the color in another role.
  const counted = reply({ 'color.accent2': '#F2A541' })
  counted.fileSources['color.accent2'] = summary
  const mixed = await read([[mark(0, 1828800, 'F2A541')]], counted, '', { decks: [brand] })
  assert.deepEqual(accentsOf(mixed), ['#0B6E4F', '#C8553D', '#F2A541'])

  // Two decks that declare different colors for a role are a conflict for the user (FR-164).
  const values = ['#C8553D (brand.pptx, accent2)', '#3D5A80 (other.pptx, accent2)']
  for (const theme of [{}, { 'color.accent2': '#C8553D' }]) {
    const draft = await read(null, reply(theme), '', { decks: [brand, other] })
    assert.deepEqual(draft.conflicts, [{ subject: 'color.accent2', values }])
    assert.deepEqual(accentsOf(draft), ['#0B6E4F', '#0D9488', '#F2A541'])
    assert.equal(draft.sources['color.accent2'], 'kept')
  }
  const third = ['third.pptx', await deck({ accent1: '8A1C4A', accent2: '3D5A80' })]
  const both = await read(null, reply({}), '', { decks: [brand, third] })
  assert.deepEqual(both.conflicts, [
    { subject: 'color.accent', values: ['#0B6E4F (brand.pptx, accent1)', '#8A1C4A (third.pptx, accent1)'] },
    { subject: 'color.accent2', values: ['#C8553D (brand.pptx, accent2)', '#3D5A80 (third.pptx, accent2)'] },
  ])
})

test('a theme or a guideline gives the main accent and the text that the model leaves out', async t => {
  const { read } = deckReader(t)
  const place = (file, location) => ({ file, location })
  const box = [1219200, 2743200, 9144000, 685800]
  // The declared accents are green, red and yellow. Yellow is on three slides, green on two and blue on one.
  const deck = (texts, colors = {}) =>
    syntheticPptx({
      theme: { ...syntheticTheme, colors: { ...syntheticTheme.colors, ...colors } },
      slides: [['F2A541', '0B6E4F', '123456'], ['F2A541', '0B6E4F'], ['F2A541']].map((marks, slide) => ({
        ...(texts[slide] ? { label: { box, ...texts[slide] } } : {}),
        shapes: marks.map((srgb, x) => ({
          prst: 'rect',
          box: [x * 2438400, 5000000, 1828800, 685800],
          fill: { srgb },
        })),
      })),
    })
  const brand = ['brand.pptx', await deck([])]
  const declared = place('brand.pptx', 'style summary')
  for (const [words, theme, expected, main] of [
    ['', {}, ['#0B6E4F', '#C8553D', '#F2A541'], declared],
    ['Use the accent for titles.', {}, ['#0B6E4F', '#C8553D', '#F2A541'], declared],
    // The user forbids the declared color, or gives it to another accent, so the slides decide.
    ['Do not use #0B6E4F.', {}, ['#F2A541', '#C8553D', '#123456'], place('brand.pptx', 'slide 1')],
    [
      'Accent 2 is #0B6E4F.',
      { 'color.accent2': '#0B6E4F' },
      ['#F2A541', '#0B6E4F', '#123456'],
      place('brand.pptx', 'slide 1'),
    ],
  ]) {
    const draft = await read(null, { ...reading, theme }, words, { decks: [brand] })
    assert.deepEqual(accentsOf(draft), expected, words)
    assert.deepEqual(draft.fileSources['color.accent'], main, words)
    assert.deepEqual(draft.review.blocking, [], words)
  }
  // The accent that the user asks for waits for the user, and two declared accents are a conflict (FR-164).
  const omitted = await read(null, reading, 'Accent is #123456.', { decks: [brand] })
  assert.equal(omitted.sources['color.accent'], 'kept')
  assert.deepEqual(omitted.review.blocking, ['Check the requested color #123456.'])
  const other = ['other.pptx', await deck([], { accent1: '8A1C4A' })]
  const both = await read(null, reading, '', { decks: [brand, other] })
  assert.deepEqual(both.conflicts, [
    { subject: 'color.accent', values: ['#0B6E4F (brand.pptx, accent1)', '#8A1C4A (other.pptx, accent1)'] },
  ])
  assert.equal(both.sources['color.accent'], 'kept')

  // No slide uses the declared accents. A guess of the model gives way to the strongest color of the slides.
  const unused = ['brand.pptx', await deck([], { accent1: '8A1C4A', accent3: '2E5E8A' })]
  for (const [theme, expected, main] of [
    [{}, ['#8A1C4A', '#C8553D', '#2E5E8A'], declared],
    [{ 'color.accent': '#123456' }, ['#F2A541', '#C8553D', '#2E5E8A'], place('brand.pptx', 'slide 1')],
  ]) {
    const draft = await read(null, { ...reading, theme }, '', { decks: [unused] })
    assert.deepEqual([accentsOf(draft), draft.fileSources['color.accent']], [expected, main])
  }

  // The text takes a declared color that the slides use almost as much as the first color.
  const text = (value, srgb) => ({ text: value, run: { font: 'Verdana', size: 1800, srgb } })
  const long = 'A long body text'
  for (const [texts, expected] of [
    [[text(long, '1F2A44')], ['#1F2A44', 'slide 1']],
    [
      [text(long, '445566'), text('A body text', '1F2A44')],
      ['#1F2A44', 'slide 2'],
    ],
    [
      [text(long, '445566'), text('A note', '1F2A44')],
      ['#445566', 'slide 1'],
    ],
  ]) {
    const draft = await read(null, reading, '', { decks: [['brand.pptx', await deck(texts)]] })
    assert.deepEqual([draft.theme['color.text'], draft.fileSources['color.text']?.location], expected)
  }

  // The slides use two text colors almost equally. A caption color of the guideline is no text color.
  const inks = [['brand.pptx', await deck([text(long, '445566'), text('A body text', '5A2A44')])]]
  for (const [guide, expected] of [
    [[['Text: #5A2A44', 'text #5A2A44']], '#5A2A44'],
    [[['Captions: #5A2A44', 'muted #5A2A44']], '#445566'],
    [[['Never use #445566.', 'banned #445566']], '#5A2A44'],
  ])
    assert.equal((await read(null, reading, '', { decks: inks, guide })).theme['color.text'], expected, guide.join())

  // The guideline names the text color that the theme also declares. The slides use it for one short note.
  const note = [['brand.pptx', await deck([text(long, '445566'), text('A note', '1F2A44')])]]
  const named = await read(null, reading, '', { decks: note, guide: [['Text: #1F2A44', 'text #1F2A44']] })
  assert.equal(named.theme['color.text'], '#1F2A44')

  // The declared accent is the color of the text, so it is no accent (FR-166.b).
  const dark = ['brand.pptx', await deck([text(long, '1F2A44')], { accent1: '1F2A44' })]
  const ink = await read(null, reading, '', { decks: [dark] })
  assert.deepEqual([ink.theme['color.accent'], ink.theme['color.text']], ['#F2A541', '#1F2A44'])

  // Teal is on four slides, orange on three and green on two. A guideline comes before the use on the slides (FR-163).
  for (const [guide, expected] of [
    [
      [
        ['Accent: #0E7C93', 'accent #0E7C93'],
        ['Text: #2A3339', 'text #2A3339'],
      ],
      '#0E7C93',
    ],
    [[['Accent: #D9531E', 'accent #D9531E']], '#D9531E'],
    [[['Accent: #7AB800', 'accent #7AB800']], '#7AB800'],
    // The guideline gives the color no role, so the strongest color of the slides decides.
    [[['Brand: #D9531E', 'none #D9531E']], '#0E7C93'],
    // The guideline gives the color to another role, or it bans the color.
    [[['Secondary color: #D9531E', 'accent2 #D9531E']], '#0E7C93'],
    [[['Secondary color: #0E7C93', 'accent2 #0E7C93']], '#D9531E'],
    [[['Accent: #D9531E, secondary color: #0E7C93.', 'accent #D9531E', 'accent2 #0E7C93']], '#D9531E'],
    [[['Retired: #0E7C93', 'banned #0E7C93']], '#D9531E'],
    [
      [
        ['Accent: #0E7C93', 'accent #0E7C93'],
        ['Charts: #0E7C93', 'accent2 #0E7C93'],
      ],
      '#0E7C93',
    ],
  ]) {
    const draft = await read(brandSlides, reading, '', { guide })
    assert.deepEqual([draft.theme['color.accent'], draft.theme['color.text']], [expected, '#2A3339'], guide.join())
  }
  // The words of a sample slide are no guideline, also in a ZIP file.
  const copy = await samplePptx({
    logo: Uint8Array.of(1),
    other: Uint8Array.of(2),
    slides: [[]],
    slideShapes: [[textBox(4572000, 'Accent #D9531E', '2A3339')]],
  })
  const zip = await attachmentZip([{ name: 'copy.pptx', bytes: copy }])
  for (const sample of [
    ['copy.pptx', copy],
    ['copy.zip', zip],
  ]) {
    const draft = await read(brandSlides, reading, '', { decks: [sample] })
    assert.equal(draft.theme['color.accent'], '#0E7C93', sample[0])
  }

  // The model takes the weak color of the guideline and does not cite it.
  const uncited = { ...reading, theme: { 'color.accent': '#7AB800' } }
  const weak = await read(brandSlides, uncited, '', {
    guide: [['Brand: #0E7C93, #7AB800', 'none #0E7C93', 'none #7AB800']],
  })
  assert.equal(weak.theme['color.accent'], '#7AB800')
})

test('a color that a guideline bans is no accent and no text', async t => {
  const { read } = deckReader(t)
  const free = ['#0E7C93', '#D9531E', '#7AB800']
  const banned = ['#0E7C93', '#7AB800', '#F2DC1E']
  const guide = [['Never use #D9531E.', 'banned #D9531E']]
  const orange = { ...reading, theme: { 'color.accent': '#D9531E' } }
  const inGuide = { ...orange, fileSources: { 'color.accent': guidePlace(guide) } }
  for (const reply of [reading, orange, inGuide, accentReading('#D9531E'), accentReading('', '#D9531E')]) {
    const draft = await read(brandSlides, reply, '', { guide })
    assert.deepEqual(accentsOf(draft), banned, JSON.stringify(reply.theme))
    assert.deepEqual(draft.review.blocking, [])
    assert.equal(draft.profile.ruleKinds[draft.rules.indexOf('Never use #D9531E.')], 'forbidden')
  }
  for (const [lines, expected] of [
    [[['Brand: #D9531E', 'none #D9531E']], free],
    [[['Never use #D9531E for text.', 'none #D9531E']], free],
    // A ban of one use of the color stops the color when the model calls it banned.
    [
      [
        ['Accent: #D9531E', 'accent #D9531E'],
        ['Orange #D9531E is retired.', 'banned #D9531E'],
      ],
      banned,
    ],
    // The line does not have the color, so the Host does not accept the ban.
    [[['Never use orange.', 'banned #D9531E'], ['Brand: #D9531E']], free],
  ])
    for (const reply of [reading, accentReading('#0E7C93', '#D9531E')])
      assert.deepEqual(accentsOf(await read(brandSlides, reply, '', { guide: lines })), expected, lines.join())

  // The model cites a line that bans the color.
  const named = accentReading('#0E7C93', '#D9531E')
  named.fileSources['color.accent2'] = guidePlace(guide)
  assert.deepEqual(accentsOf(await read(brandSlides, named, '', { guide })), banned)
  // Without another color of the slides, the accent keeps the starting color.
  const alone = await read([[mark(0, 1828800, 'D9531E')]], inGuide, '', { guide })
  assert.deepEqual([alone.theme['color.accent'], alone.sources['color.accent']], ['#2563EB', 'kept'])

  // The words of the user come before the guideline. A color without its code is no request for a banned color.
  for (const [words, expected] of [
    ['Accent is #D9531E.', ['#D9531E', '#0E7C93', '#7AB800']],
    ['Make the accent orange.', banned],
  ])
    assert.deepEqual(accentsOf(await read(brandSlides, accentReading('#D9531E'), words, { guide })), expected, words)

  // The slides have one text color, so the text keeps the color of the starting design system.
  const text = await read(brandSlides, reading, '', { guide: [['Never use #2A3339.', 'banned #2A3339']] })
  assert.deepEqual([text.theme['color.text'], text.sources['color.text']], ['#0F172A', 'kept'])

  // A declared theme gives no color that the guideline bans.
  const themed = await syntheticPptx({
    theme: syntheticTheme,
    slides: [{ shapes: [{ prst: 'rect', box: [0, 5000000, 1828800, 685800], fill: { srgb: 'F2A541' } }] }],
  })
  const both = [['Never use #0B6E4F and #C8553D.', 'banned #0B6E4F', 'banned #C8553D']]
  const options = { decks: [['brand.pptx', themed]], guide: both }
  assert.deepEqual(accentsOf(await read(null, reading, '', options)).slice(0, 2), ['#F2A541', '#0D9488'])
})

test('an accent that a later turn frees takes no color that the guideline bans', async t => {
  const { readTurns } = deckReader(t)
  const turns = [
    ['', reading],
    ['Accent 3 is #7AB800.', { ...reading, theme: { 'color.accent3': '#7AB800' } }],
  ]
  const accents = async (...given) =>
    accentsOf(await readTurns(brandSlides, given, { guide: [['Never use #D9531E.', 'banned #D9531E']] }))
  assert.deepEqual(await accents(turns[0]), ['#0E7C93', '#7AB800', '#F2DC1E'])
  assert.deepEqual(await accents(...turns), ['#0E7C93', '#F2DC1E', '#7AB800'])
})

test('a guideline gives the color of each accent and of the text', async t => {
  const { read } = deckReader(t)
  const plain = ['#0E7C93', '#D9531E', '#7AB800']
  const primary = ['#D9531E', '#0E7C93', '#7AB800']
  const both = ['#D9531E', '#7AB800', '#0E7C93']
  const main = value => ['Primary: ' + value, 'accent ' + value]
  const second = value => ['Secondary: ' + value, 'accent2 ' + value]
  const brand = value => ['Brand: ' + value, 'none ' + value]
  // A color of the counts gives way to the guideline, as a role that the model omits.
  for (const [guide, expected] of [
    [[second('#7AB800')], ['#0E7C93', '#7AB800', '#D9531E']],
    [[['Third: #F2DC1E', 'accent3 #F2DC1E']], ['#0E7C93', '#D9531E', '#F2DC1E']],
    [[main('#D9531E')], primary],
    [[main('#D9531E'), second('#7AB800')], both],
    [[['Primary #D9531E, secondary #7AB800', 'accent #D9531E', 'accent2 #7AB800']], both],
    [[main('#F2DC1E')], ['#F2DC1E', '#0E7C93', '#D9531E']],
    // Teal goes to the second accent, so the main accent takes the next color of the slides.
    [[second('#0E7C93')], primary],
    // No slide uses the color, and an explicit value comes before the use on the slides.
    [[main('#8A1C4A')], ['#8A1C4A', '#0E7C93', '#D9531E']],
    [[['Buttons: #D9531E', 'none #D9531E']], plain],
    // The color is the starting accent, but the guideline gives it no role.
    [[brand('#2563EB')], plain],
    // The color of the text is no accent.
    [[main('#2A3339')], plain],
  ])
    for (const reply of [reading, accentReading('#0E7C93', '#D9531E')]) {
      const draft = await read(brandSlides, reply, '', { guide })
      assert.deepEqual([accentsOf(draft), draft.theme['color.text']], [expected, '#2A3339'], guide.join())
    }

  const at = { file: 'brand.md', location: 'lines 1-1' }
  const absent = await read(brandSlides, reading, '', { guide: [main('#8A1C4A')] })
  assert.deepEqual(absent.fileSources['color.accent'], at)
  const next = await read(brandSlides, reading, '', { guide: [second('#8A1C4A')] })
  assert.deepEqual(accentsOf(next), ['#0E7C93', '#8A1C4A', '#D9531E'])
  assert.deepEqual(next.fileSources['color.accent2'], at)
  const ink = await read(brandSlides, reading, '', { guide: [['Text: #1B2A33', 'text #1B2A33']] })
  assert.equal(ink.theme['color.text'], '#1B2A33')
  // The slides give only the accents and the text, so the guideline gives the other roles of a deck.
  const page = await read(brandSlides, reading, '', { guide: [['Paper: #FAF9F6', 'background #FAF9F6']] })
  assert.deepEqual([page.theme['color.background'], page.fileSources['color.background']], ['#FAF9F6', at])

  // The model takes one of two colors that the guideline gives to the role, or a color that it gives to no role.
  const two = await read(brandSlides, accentReading('#7AB800'), '', { guide: [main('#D9531E'), main('#7AB800')] })
  assert.equal(two.theme['color.accent'], '#7AB800')
  const palette = { ...reading, theme: { 'color.accent': '#F2DC1E' } }
  const accentOf = async (reply, guide) => (await read(brandSlides, reply, '', { guide })).theme['color.accent']
  assert.equal(await accentOf(palette, [brand('#F2DC1E')]), '#F2DC1E')
  assert.equal(await accentOf(palette, [main('#D9531E'), brand('#F2DC1E')]), '#D9531E')
  // The words of the user come before the guideline.
  assert.deepEqual(accentsOf(await read(brandSlides, reading, 'Do not use #7AB800.', { guide: [second('#7AB800')] })), [
    '#0E7C93',
    '#D9531E',
    '#F2DC1E',
  ])
  // The second guideline gives accent 2 the color of the text, so it gives no other color to the role.
  for (const guide of [[brand('#F2DC1E')], [second('#2A3339'), brand('#F2DC1E')]])
    assert.deepEqual(
      accentsOf(await read(brandSlides, accentReading('#0E7C93', '#F2DC1E'), '', { guide })),
      ['#0E7C93', '#F2DC1E', '#D9531E'],
      guide.join(),
    )
  // The guideline does not have the color of the model, so the slides decide.
  const guess = { ...reading, theme: { 'color.accent': '#8A1C4A' } }
  assert.deepEqual(accentsOf(await read(brandSlides, guess, '', { guide: [brand('#0E7C93')] })), plain)
  // A color of a guideline is explicit, so the user decides between it and a color of the slides (FR-164).
  const conflict = { subject: 'color.accent', values: ['#0E7C93', '#D9531E'] }
  const open = { ...reading, conflicts: [conflict] }
  assert.deepEqual((await read(brandSlides, open, '', { guide: [brand('#D9531E')] })).conflicts, [conflict])
  assert.deepEqual((await read(brandSlides, open)).conflicts, [])
  // A declared theme has the same rank as a guideline, so two different colors are a conflict (FR-163, FR-164).
  const themed = await syntheticPptx({ theme: syntheticTheme, slides: [{ shapes: [] }] })
  const green = { ...reading, theme: { 'color.accent': '#0B6E4F' } }
  green.fileSources = { 'color.accent': { file: 'brand.pptx', location: 'style summary' } }
  for (const reply of [reading, green]) {
    const ranked = await read(brandSlides, reply, '', { decks: [['brand.pptx', themed]], guide: [main('#7AB800')] })
    assert.deepEqual(ranked.conflicts, [
      { subject: 'color.accent', values: ['#0B6E4F (brand.pptx, accent1)', '#7AB800 (brand.md, lines 1-1)'] },
    ])
    assert.equal(ranked.sources['color.accent'], 'kept')
  }
  // The label is no name in the words of the user.
  assert.deepEqual(accentsOf(await read(brandSlides, reading, 'Primary: #D9531E')), plain)
})

test('the main accent that the Host takes from the slides is not the color of the text', async t => {
  const { read } = deckReader(t)
  const slide = (...colors) => [
    textBox(2743200, 'A body text', '1F2A44'),
    ...colors.map((color, at) => mark(at * 2438400, 1828800, color)),
  ]
  const navy = [slide('1F2A44', 'D9531E'), slide('1F2A44')]
  const only = [slide('1F2A44')]
  for (const reply of [reading, accentReading('#1F2A44')]) {
    const other = await read(navy, reply)
    assert.deepEqual([other.theme['color.accent'], other.theme['color.text']], ['#D9531E', '#1F2A44'])
    // Without another color of the slides, the accent keeps the starting color.
    const start = await read(only, reply)
    assert.deepEqual([start.theme['color.accent'], start.sources['color.accent']], ['#2563EB', 'kept'])
  }

  // Without a body text on the slides, the text keeps the cited color of the titles.
  const titled = [[textBox(457200, 'A title', '1F2A44'), mark(0, 1828800, 'D9531E')]]
  const title = { ...reading, theme: { 'color.text': '#1F2A44' }, fileSources: { 'color.text': summary } }
  assert.equal((await read(titled, title)).theme['color.text'], '#1F2A44')

  // The user or a guideline can give one color to the accent and to the text.
  const asked = { ...reading, theme: { 'color.accent': '#1F2A44' } }
  assert.equal((await read(navy, asked, 'Accent is #1F2A44.')).theme['color.accent'], '#1F2A44')
  const cited = { ...asked, fileSources: { 'color.accent': { file: 'brand.md', location: 'lines 1-1' } } }
  const guided = await read(navy, cited, '', {
    guide: [['Accent and text: #1F2A44.', 'accent #1F2A44', 'text #1F2A44']],
  })
  assert.equal(guided.theme['color.accent'], '#1F2A44')
})

test('a deck with one accent keeps the other colors of the model, and then the starting accents', async t => {
  const { read } = deckReader(t)
  const slide = accent => [
    textBox(342900, 'Title', '0B6E4F'),
    textBox(2743200, 'A body text', '2A3339'),
    textBox(3657600, 'Note', '8A3FFC'),
    mark(0, 1828800, accent),
  ]
  for (const [colors, expected, sources] of [
    [[], ['#0E7C93', '#0D9488', '#D97706'], ['file', 'kept', 'kept']],
    [['#0B6E4F'], ['#0E7C93', '#0B6E4F', '#D97706'], ['file', 'file', 'kept']],
    [
      ['#0B6E4F', '#8A3FFC'],
      ['#0E7C93', '#8A3FFC', '#0B6E4F'],
      ['file', 'file', 'file'],
    ],
    [
      ['#0E7C93', '#2A3339', '#0E7C93'],
      ['#0E7C93', '#0D9488', '#D97706'],
      ['file', 'kept', 'kept'],
    ],
    [
      ['#0E7C93', '#0E7C93', '#0B6E4F'],
      ['#0E7C93', '#0B6E4F', '#D97706'],
      ['file', 'file', 'kept'],
    ],
    [
      ['#0B6E4F', '#0E7C93'],
      ['#0E7C93', '#0B6E4F', '#D97706'],
      ['file', 'file', 'kept'],
    ],
  ]) {
    const draft = await read([slide('0E7C93')], accentReading(...colors))
    assert.deepEqual(accentsOf(draft), expected, colors.join())
    const [main, ...others] = accentRoles
    assert.deepEqual(
      accentRoles.map(key => draft.sources[key]),
      sources,
      colors.join(),
    )
    assert.deepEqual(draft.fileSources[main], { file: 'roles.pptx', location: 'slide 1' })
    for (const key of others)
      assert.deepEqual(draft.fileSources[key], draft.sources[key] === 'file' ? summary : undefined, colors.join())
  }
  // The accent of the deck is a starting accent of another role, and that role takes a free starting accent.
  for (const [accent, expected, sources] of [
    ['0D9488', ['#0D9488', '#2563EB', '#D97706'], ['file', 'inferred', 'kept']],
    ['D97706', ['#D97706', '#0D9488', '#2563EB'], ['file', 'kept', 'inferred']],
  ]) {
    const draft = await read([slide(accent)], accentReading())
    assert.deepEqual(accentsOf(draft), expected)
    assert.deepEqual(
      accentRoles.map(key => draft.sources[key]),
      sources,
    )
  }
})

test('an accent that takes the color of another accent in a later turn loses no color of the slides', async t => {
  const { readTurns } = deckReader(t)
  const green = { ...reading, theme: { 'color.accent': '#7AB800' } }
  for (const [words, reply, expected] of [
    ['Accent is #7AB800.', green, ['#7AB800', '#D9531E', '#0E7C93']],
    ['M\u00e0u ch\u00ednh l\u00e0 #7AB800.', reading, ['#7AB800', '#D9531E', '#0E7C93']],
    ['Make the accent green.', green, ['#7AB800', '#D9531E', '#0E7C93']],
    ['Do not use #0E7C93. Accent is #7AB800.', green, ['#7AB800', '#D9531E', '#F2DC1E']],
    ['Accent 2 is #7AB800.', { ...reading, theme: { 'color.accent2': '#7AB800' } }, ['#0E7C93', '#7AB800', '#D9531E']],
    ['Make accent 2 green.', { ...reading, theme: { 'color.accent2': '#7AB800' } }, ['#0E7C93', '#7AB800', '#D9531E']],
    [
      'Make the second accent green.',
      { ...reading, theme: { 'color.accent2': '#7AB800' } },
      ['#0E7C93', '#7AB800', '#D9531E'],
    ],
    ['Use a gap of 20 px.', reading, ['#0E7C93', '#D9531E', '#7AB800']],
    ['Use a gap of 20 px.', { ...reading, theme: { 'color.accent2': '#B45309' } }, ['#0E7C93', '#D9531E', '#7AB800']],
  ]) {
    const draft = await readTurns(brandSlides, [
      ['Use the colors of my deck.', reading],
      [words, reply],
    ])
    assert.deepEqual(accentsOf(draft), expected, words)
    assert.equal(draft.sources['color.accent3'], 'file', words)
    assert.deepEqual(draft.fileSources['color.accent3'], { file: 'roles.pptx', location: 'slide 1' }, words)
    assert.equal(draft.review.methods['color.accent3'], 'pptx.observed.slides', words)
    assert.deepEqual(draft.review.blocking, [], words)
    assert.ok(!draft.notUsed.some(item => expected.includes(item.text)), words)
  }

  const dark = await readTurns(brandSlides, [
    ['', reading],
    ['Text is #D9531E.', { ...reading, theme: { 'color.text': '#D9531E' } }],
  ])
  assert.deepEqual(accentsOf(dark), ['#0E7C93', '#F2DC1E', '#7AB800'])
  // The words of an earlier turn stay in the unused list, also when the slides give the same color again (FR-161).
  const changed = await readTurns(brandSlides, [
    ['Accent is #0E7C93.', { ...reading, theme: { 'color.accent': '#0E7C93' } }],
    ['Accent is #7AB800.', green],
  ])
  assert.deepEqual(accentsOf(changed), ['#7AB800', '#D9531E', '#0E7C93'])
  assert.deepEqual(
    changed.notUsed.filter(item => item.text === '#0E7C93'),
    [{ kind: 'other', text: '#0E7C93', reason: 'Changed during review.', from: null }],
  )
  // Two accents that the user sets keep one color, also when the user gives no code.
  const same = await readTurns(brandSlides, [
    ['Make accent 2 the same as the accent.', { ...reading, theme: { 'color.accent2': '#0E7C93' } }],
    ['Use a gap of 20 px.', reading],
  ])
  assert.deepEqual(accentsOf(same), ['#0E7C93', '#0E7C93', '#D9531E'])
  const equal = await readTurns(brandSlides, [
    ['Accent 3 is #7AB800.', { ...reading, theme: { 'color.accent3': '#7AB800' } }],
    ['Accent is #7AB800.', green],
  ])
  assert.deepEqual(accentsOf(equal), ['#7AB800', '#D9531E', '#7AB800'])
  assert.deepEqual(equal.review.blocking, [])

  const cited = { file: 'brand.md', location: 'lines 1-1' }
  const guided = {
    ...reading,
    theme: { 'color.accent': '#112233', 'color.accent2': '#F2DC1E' },
    fileSources: { 'color.accent': cited, 'color.accent2': cited },
  }
  const swapped = await readTurns(
    null,
    [
      ['Use my guideline.', guided],
      ['Accent is #F2DC1E.', { ...reading, theme: { 'color.accent': '#F2DC1E' } }],
    ],
    { guide: [['Accent #112233, secondary accent #F2DC1E.', 'accent #112233', 'accent2 #F2DC1E']] },
  )
  assert.deepEqual(accentsOf(swapped), ['#F2DC1E', '#112233', '#D97706'])
  assert.deepEqual(swapped.fileSources['color.accent2'], cited)
  assert.ok(!swapped.notUsed.some(item => item.text === '#112233'))
})

test('a request for all colors in a later turn changes each color that the deck gives', async t => {
  const { readTurns } = deckReader(t)
  const panel = ['rect', 1219200, 1371600, 9144000, 914400, 'E8F6F8']
  const line = ['rect', 0, 6400800, 12192000, 91440, 'DDE7CC']
  const slides = brandSlides.map(shapes => [panel, line, textBox(3657600, 'A note', '6B7780'), ...shapes])
  const deckColors = { 'color.surface': '#E8F6F8', 'color.border': '#DDE7CC', 'color.muted': '#6B7780' }
  const first = accentReading('#0E7C93')
  const cited = Object.fromEntries(Object.keys(deckColors).map(key => [key, summary]))
  const full = {
    ...first,
    theme: { ...first.theme, ...deckColors },
    fileSources: { ...first.fileSources, ...cited },
  }
  const warm = {
    'color.accent': '#C2410C',
    'color.accent2': '#B45309',
    'color.accent3': '#A16207',
    'color.surface': '#FFF7ED',
    'color.border': '#FED7AA',
    'color.muted': '#78716C',
  }
  const chosen = draft => Object.fromEntries(Object.keys(warm).map(key => [key, draft.theme[key]]))
  const fromDeck = {
    'color.accent': '#0E7C93',
    'color.accent2': '#D9531E',
    'color.accent3': '#7AB800',
    ...deckColors,
  }
  for (const [words, expected] of [
    ['Use warmer colors.', warm],
    ['Use a warmer palette.', warm],
    ['\u0110\u1ed5i b\u1ea3ng m\u00e0u sang t\u00f4ng \u1ea5m h\u01a1n.', warm],
    ['\u0110\u1ed5i m\u00e0u ph\u1ee5 \u0111\u1ec1 sang t\u00f4ng \u1ea5m h\u01a1n.', warm],
    ['Make the accents warmer.', { ...warm, ...deckColors }],
    ['Use a gap of 20 px.', fromDeck],
  ]) {
    const draft = await readTurns(slides, [
      ['', full],
      [words, { ...reading, theme: warm }],
    ])
    assert.deepEqual(chosen(draft), expected, words)
  }
})

test('the unused list names each replaced color and no color of the draft', async t => {
  const { read } = deckReader(t)
  const unusedColors = draft => draft.notUsed.filter(item => item.text.includes('#'))
  const replaced = await read(brandSlides, { ...accentReading('#F2DC1E', '#7AB800', '#F2DC1E'), notUsed: [] })
  assert.deepEqual(accentsOf(replaced), ['#0E7C93', '#D9531E', '#7AB800'])
  assert.deepEqual(unusedColors(replaced), [
    { kind: 'other', text: '#F2DC1E', reason: 'Replaced by observed use.', from: summary },
  ])
  const gradient = { text: 'Gradient from #0E7C93 to #7AB800', reason: 'Slides have no gradient.', from: null }
  const listed = await read(brandSlides, {
    ...accentReading('#7AB800', '#0E7C93', '#2A3339'),
    notUsed: [
      { text: 'Text colour #7AB800', reason: 'Used as the accent.', from: summary },
      { text: 'Shape fill colours #F2DC1E, #D9531E and #0E7C93', reason: 'No theme role.', from: summary },
      { text: '#D9531E, #F2DC1E shape fills', reason: 'No theme role.', from: summary },
      gradient,
    ],
  })
  assert.deepEqual(unusedColors(listed), [
    { kind: 'other', text: 'Shape fill colours #F2DC1E', reason: 'No theme role.', from: summary },
    { kind: 'other', text: '#F2DC1E shape fills', reason: 'No theme role.', from: summary },
    { kind: 'other', ...gradient },
  ])
})

test('layout coverage follows the draft and keeps all sample locations', async t => {
  const db = new SettingsDatabase(':memory:'),
    ds = system(db.db)
  t.after(() => db.close())
  const parser = { parse: ({ name, bytes, brandFile }) => extractAttachment(name, bytes, { brandFile }) }
  const files = new BrandFileStore(parser, readPptxPictures, readPptxStyle)
  const box = x => [
    'rect',
    x,
    2743200,
    4572000,
    685800,
    null,
    { text: 'Private', color: '111111', font: 'Arial', size: 1800 },
  ]
  const deck = await samplePptx({
    logo: Uint8Array.of(1),
    other: Uint8Array.of(2),
    slides: [[], [], []],
    slideShapes: [[box(1219200), box(6096000)], [box(1219200), box(7315200)], []],
  })
  const shared = await syntheticPptx({ slides: [{ title: { text: 'Private' } }, { title: { text: 'Secret' } }] })
  for (const [name, data] of [
    ['b.pptx', shared],
    ['a.pptx', deck],
    ['a.pdf', brandPdfBytes('0 1 0 rg 0 0 10 10 re f BT /F1 12 Tf 10 40 Td (Guide) Tj ET', 2)],
  ]) {
    const file = await files.upload({
      sessionId: 'import',
      name,
      expectedRevision: 0,
      bytes: (async function* () {
        yield data
      })(),
      signal: new AbortController().signal,
    })
    assert.equal(file.state, 'ready')
  }
  const runs = createProposals(db.db, ds, files, { ...reading, files: [{ file: 'a.pdf', kind: 'guideline' }] })
  const view = decodeDesignSystemProposalView(await runs.start({ ...input, inspectVisuals: false })),
    rows = view.proposal.review.layoutCoverage
  assert.ok(rows, 'LAYOUT_COVERAGE_MISSING')
  assert.deepEqual(rows, [
    { sample: 1, file: 'a.pptx', unit: 'slide', index: 1, read: [1], status: 'mapped', target: 'two-column' },
    { sample: 1, file: 'a.pptx', unit: 'slide', index: 2, read: [2], status: 'approximated', target: 'two-column' },
    { sample: 1, file: 'a.pptx', unit: 'slide', index: 3, read: [3], status: 'unmapped', target: null },
    { sample: 2, file: 'b.pptx', unit: 'layout', index: 1, read: [1, 2], status: 'unmapped', target: null },
    { sample: 3, file: 'a.pdf', unit: 'page', index: 1, read: [1], status: 'unmapped', target: null },
    { sample: 3, file: 'a.pdf', unit: 'page', index: 2, read: [2], status: 'unmapped', target: null },
  ])
  for (const patch of [{ status: 'known' }, { target: null }, { read: [0] }, { read: [1, 1] }, { text: 'Secret' }]) {
    const review = { ...view.proposal.review, layoutCoverage: [{ ...rows[0], ...patch }] }
    assert.throws(
      () => decodeDesignSystemProposalView({ ...view, proposal: { ...view.proposal, review } }),
      /INVALID_RESPONSE/,
    )
  }
  // The slides of one layout can have different arrangements. Each arrangement gives one row.
  const mixed = { sample: 1, file: 'c.pptx', unit: 'layout', index: 9 }
  const cards = { id: 'cards', gap: 24 }
  const patterns = [cards, { id: 'two-column', gap: 32 }, null, cards]
  const split = layoutCoverage([{ ...mixed, read: [1, 2, 3, 4], patterns }], {
    ...profile,
    layouts: [cards, { id: 'two-column', gap: 16 }],
  })
  assert.deepEqual(split, [
    { ...mixed, read: [1, 4], status: 'mapped', target: 'cards' },
    { ...mixed, read: [2], status: 'approximated', target: 'two-column' },
    { ...mixed, read: [3], status: 'unmapped', target: null },
  ])
  const decode = layoutCoverage => {
    const review = { ...view.proposal.review, layoutCoverage }
    return decodeDesignSystemProposalView({ ...view, proposal: { ...view.proposal, review } })
  }
  assert.deepEqual(decode(split).proposal.review.layoutCoverage, split)
  assert.throws(() => decode([split[0], { ...split[1], read: [4] }]), /INVALID_RESPONSE/)
  assert.throws(() => decode([split[0], { ...split[0], read: [2] }]), /INVALID_RESPONSE/)
  const changed = runs.removePreference(view.requestId, 'two-column').proposal
  assert.deepEqual(
    changed.review.layoutCoverage.slice(0, 2).map(r => r.status),
    ['unmapped', 'unmapped'],
  )
  const report = ds.report(ds.save(changed, 'Inventory', 0, null).saved.id)
  assert.deepEqual(report.review.layoutCoverage[3], {
    sample: 2,
    file: 'b.pptx',
    unit: 'layout',
    index: 1,
    read: [1, 2],
    status: 'unmapped',
    target: null,
  })
  assert.doesNotMatch(JSON.stringify(report.review.layoutCoverage), /Private|Secret/)
})

test('a font without Vietnamese letters gives a review warning', async t => {
  const settings = new SettingsDatabase(':memory:')
  t.after(() => settings.close())
  const files = new BrandFileStore({})
  const plain = await files.upload({
    sessionId: 'import',
    name: 'Plain.ttf',
    expectedRevision: 0,
    bytes: (async function* () {
      yield syntheticSfnt()
    })(),
    signal: new AbortController().signal,
  })
  if (plain.state !== 'ready') throw new Error('Precondition failed: Plain.ttf')
  files.setUse('import', plain.fileId, 'font.body')
  const result = decodeDesignSystemProposalView(
    await createProposals(settings.db, system(settings.db), files).start(input),
  )
  assert.ok(
    result.proposal.review.warnings.includes(
      'The font file Plain.ttf for font.body has no glyph for 134 Vietnamese letters.',
    ),
  )
  assert.deepEqual(result.proposal.review.blocking, [])
})
