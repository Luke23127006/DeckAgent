/**
 * Tests: the design catalog of `@deckagent/design` (layouts, theme validation, snapshots, and the catalog of
 * built-in and custom design systems).
 * Environment: the built package in `lib/`. No fake. The package has no I/O.
 * Run: corepack pnpm@11.28.5 build && node --test packages/presentation/design/tests/design-catalog.test.mjs
 * Expected values source: docs/UCs/deck.md (BR-003.V1, BR-018), docs/UCs/design-systems.md (BR-017, FR-106),
 * and the Decisions of docs/build/feature/design-systems/plan/README.md.
 */
import assert from 'node:assert/strict'
import test from 'node:test'
import {
  builtInDesignCatalog,
  createDesignCatalog,
  decodeDesignSnapshot,
  findCompatibleLayouts,
  listDesignSystems,
  resolveDesign,
} from '../lib/index.js'

test('each catalog layout admits its content at capacity and refuses excess or duplicate blocks', () => {
  const image = { kind: 'image', attachmentId: 'att-00000000-0000-0000-0000-000000000001', caption: 'c'.repeat(160) }
  const cases = [
    ['cover', [{ kind: 'subtitle', text: 's'.repeat(160) }], [{ kind: 'subtitle', text: 's'.repeat(161) }]],
    ['section', [{ kind: 'lead', text: 'l'.repeat(240) }], [{ kind: 'lead', text: 'l'.repeat(241) }]],
    [
      'title-body',
      [{ kind: 'bullets', items: Array(5).fill('b'.repeat(140)) }],
      [{ kind: 'bullets', items: Array(6).fill('b') }],
    ],
    [
      'two-column',
      [{ kind: 'columns', columns: Array.from({ length: 2 }, () => ({ bullets: Array(3).fill('b'.repeat(120)) })) }],
      [{ kind: 'columns', columns: Array.from({ length: 3 }, () => ({ bullets: ['b'] })) }],
    ],
    [
      'key-figures',
      [
        { kind: 'metrics', items: Array.from({ length: 3 }, () => ({ value: 'v'.repeat(24), label: 'l'.repeat(80) })) },
        { kind: 'source-note', text: 'n'.repeat(160) },
      ],
      [{ kind: 'metrics', items: Array.from({ length: 4 }, () => ({ value: '1', label: 'label' })) }],
    ],
    [
      'image-text',
      [image, { kind: 'bullets', items: Array(3).fill('b'.repeat(140)) }],
      [
        { ...image, caption: 'c'.repeat(161) },
        { kind: 'bullets', items: ['b'] },
      ],
    ],
  ]
  for (const [id, blocks, excess] of cases) {
    assert.deepEqual(
      findCompatibleLayouts({ title: 't'.repeat(80), blocks }, { id: 'html-basic', version: 2 }).candidates.map(
        x => x.id,
      ),
      [id],
    )
    for (const plan of [
      { title: 't'.repeat(81), blocks },
      { title: 't', blocks: excess },
      { title: 't', blocks: [...blocks, ...blocks] },
    ])
      assert.equal(findCompatibleLayouts(plan, { id: 'html-basic', version: 2 }).fallbackAllowed, true, id)
  }
  assert.throws(() => findCompatibleLayouts({ title: 't', blocks: [{ kind: 'bullets', items: [] }] }), {
    code: 'DESIGN_CONTENT_INVALID',
  })
})

test('snapshot round trips preserve overrides without applying catalog defaults and detect tampering', () => {
  const snapshot = resolveDesign({ overrides: { 'type.body': 28, 'color.accent': '#112233' } })
  assert.deepEqual(decodeDesignSnapshot(JSON.parse(JSON.stringify(snapshot))), snapshot)
  assert.equal(resolveDesign().theme['type.body'], 24)
  assert.throws(() => decodeDesignSnapshot({ ...snapshot, theme: { ...snapshot.theme, 'type.body': 30 } }), {
    code: 'DESIGN_SNAPSHOT_INVALID',
  })
  assert.throws(() => resolveDesign({ template: { id: 'html-basic', version: 99 } }), {
    code: 'DESIGN_TEMPLATE_NOT_FOUND',
  })
  assert.throws(() => resolveDesign({ designSystem: { id: 'missing', version: 1 } }), {
    code: 'DESIGN_SYSTEM_NOT_FOUND',
  })
  for (const value of [null, -1, 0, NaN, Infinity])
    assert.throws(() => resolveDesign({ overrides: { 'type.body': value } }), { code: 'DESIGN_THEME_INVALID' })
})

test('offline catalog resolves accepted defaults and retains an immutable effective snapshot', async () => {
  const { resolveDesign, listDesignSystems, listTemplates } = await import('../lib/index.js')
  const selection = { format: 'html', overrides: { 'color.accent': '#CC3311' } }
  const snapshot = resolveDesign(selection)
  assert.equal(snapshot.designSystem.id, 'deckagent-neutral')
  assert.equal(snapshot.template.id, 'html-basic')
  assert.equal(snapshot.theme['color.accent'], '#CC3311')
  assert.equal(snapshot.theme['type.body'], 24)
  assert.equal(snapshot.viewport.width, 1280)
  assert.equal(snapshot.viewport.height, 720)
  selection.overrides['color.accent'] = '#000000'
  assert.equal(snapshot.theme['color.accent'], '#CC3311')
  assert.ok(Object.isFrozen(snapshot.theme))
  assert.equal(listDesignSystems()[0].theme['color.accent'], '#2563EB')
  assert.equal(listTemplates('html')[0].layouts.length, 14)
  assert.equal(listTemplates('html').find(t => t.version === 1).layouts.length, 6)
  assert.equal(snapshot.template.version, 4)
  assert.throws(() => resolveDesign({ format: 'pptx' }), { code: 'DESIGN_FORMAT_UNAVAILABLE' })
  assert.throws(() => resolveDesign({ format: 'html', template: { id: 'missing', version: 1 } }), {
    code: 'DESIGN_TEMPLATE_NOT_FOUND',
  })
})

test('layout candidates count actual Unicode content and allow fallback only when no built-in fits', async () => {
  const design = await import('../lib/index.js')
  const plan = { title: 'Title', blocks: [{ kind: 'bullets', items: ['😀'.repeat(140)] }] }
  assert.deepEqual(
    design.findCompatibleLayouts(plan).candidates.map(x => x.id),
    ['title-body'],
  )
  assert.throws(() => design.resolveLayout(plan, 'custom'), { code: 'DESIGN_LAYOUT_INCOMPATIBLE' })
  const tooLong = { ...plan, blocks: [{ kind: 'bullets', items: ['😀'.repeat(141)] }] }
  assert.equal(design.findCompatibleLayouts(tooLong).fallbackAllowed, false)
  assert.throws(() => design.resolveLayout(tooLong, 'custom'), { code: 'DESIGN_LAYOUT_INCOMPATIBLE' })
  assert.equal(design.findCompatibleLayouts(tooLong, { id: 'html-basic', version: 2 }).fallbackAllowed, true)
  assert.equal(design.resolveLayout(tooLong, 'custom', { id: 'html-basic', version: 2 }).kind, 'custom')
  assert.throws(() => design.resolveLayout(tooLong, 'title-body'), { code: 'DESIGN_LAYOUT_INCOMPATIBLE' })
  assert.throws(() => design.findCompatibleLayouts({ title: 'T', blocks: [{ kind: 'script', text: 'x' }] }), {
    code: 'DESIGN_CONTENT_INVALID',
  })
  const incomplete = { ...design.listDesignSystems()[0].theme }
  delete incomplete['color.text']
  assert.throws(() => design.validateTheme(incomplete), { code: 'DESIGN_THEME_INVALID' })
  assert.throws(() => design.resolveDesign({ overrides: { 'font.body': 'Uninstalled remote font' } }), {
    code: 'DESIGN_FONT_UNAVAILABLE',
  })
  assert.throws(() => design.resolveDesign({ overrides: { 'color.extra': '#123456' } }), {
    code: 'DESIGN_THEME_INVALID',
  })
})

const acmeTheme = {
  'color.background': '#FFFFFF',
  'color.surface': '#FFF4EC',
  'color.text': '#1E1B18',
  'color.muted': '#6B625A',
  'color.accent': '#F26B1D',
  'color.onAccent': '#FFFFFF',
  'color.border': '#E8DDD3',
  'font.heading': 'system-ui, sans-serif',
  'font.body': 'system-ui, sans-serif',
  'type.display': 52,
  'type.heading': 36,
  'type.body': 22,
  'type.caption': 14,
  'space.unit': 8,
  'type.lineHeight': 1.4,
}

const acme = {
  id: 'custom-0f8fad5b-d9cb-469f-a165-70867728950e',
  version: 2,
  name: 'Acme',
  theme: acmeTheme,
  rules: ['Put the logo in the bottom-right corner.'],
  brandAssets: [],
}

test('A custom design system resolves into a snapshot with its own theme and rules', () => {
  const snapshot = resolveDesign({ designSystem: { id: acme.id, version: 2 } }, createDesignCatalog([acme]))
  assert.deepEqual(snapshot.designSystem, { id: 'custom-0f8fad5b-d9cb-469f-a165-70867728950e', version: 2 })
  assert.equal(snapshot.theme['color.accent'], '#F26B1D')
  assert.deepEqual(snapshot.rules, ['Put the logo in the bottom-right corner.'])
})

test('A snapshot of a custom design system decodes after the design system leaves the catalog', () => {
  const snapshot = resolveDesign({ designSystem: { id: acme.id, version: 2 } }, createDesignCatalog([acme]))
  const decoded = decodeDesignSnapshot(JSON.parse(JSON.stringify(snapshot)))
  assert.equal(decoded.theme['color.accent'], '#F26B1D')
  assert.deepEqual(decoded.rules, ['Put the logo in the bottom-right corner.'])
})

test('A version that the catalog does not contain is not found', () => {
  assert.throws(() => resolveDesign({ designSystem: { id: acme.id, version: 1 } }, createDesignCatalog([acme])), {
    code: 'DESIGN_SYSTEM_NOT_FOUND',
  })
})

test('The built-in catalog contains DeckAgent Neutral, then the design systems of the deck kinds', () => {
  assert.throws(() => resolveDesign({ designSystem: { id: acme.id, version: 2 } }), {
    code: 'DESIGN_SYSTEM_NOT_FOUND',
  })
  const ids = builtInDesignCatalog.designSystems.map(item => item.id)
  assert.equal(ids[0], 'deckagent-neutral')
  assert.equal(ids.length, 11)
  assert.deepEqual(
    listDesignSystems().map(item => item.id),
    ids,
  )
})

test('The catalog lists the built-in design system first, then the custom ones in input order', () => {
  const beta = { ...acme, id: 'custom-beta', name: 'Beta' }
  assert.deepEqual(
    listDesignSystems(createDesignCatalog([beta, acme])).map(item => item.id),
    [
      ...builtInDesignCatalog.designSystems.map(item => item.id),
      'custom-beta',
      'custom-0f8fad5b-d9cb-469f-a165-70867728950e',
    ],
  )
})

test('Without a selection, a catalog with custom design systems still uses DeckAgent Neutral', () => {
  const snapshot = resolveDesign({}, createDesignCatalog([acme]))
  assert.deepEqual(snapshot.designSystem, { id: 'deckagent-neutral', version: 1 })
  assert.equal(snapshot.theme['color.accent'], '#2563EB')
})

test('The catalog rejects a custom design system that breaks a rule', () => {
  const cases = [
    [{ ...acme, id: 'deckagent-neutral' }],
    [acme, { ...acme, name: 'Acme copy' }],
    [{ ...acme, id: 'Custom_Upper' }],
    [{ ...acme, version: 0 }],
    [{ ...acme, version: 1.5 }],
    [{ ...acme, name: '   ' }],
    [{ ...acme, theme: { ...acmeTheme, 'color.accent': 'orange' } }],
    [{ ...acme, theme: { ...acmeTheme, 'font.body': 'Segoe UI' } }],
    [{ ...acme, rules: [''] }],
    [{ ...acme, brandAssets: ['logo.svg'] }],
  ]
  for (const custom of cases)
    assert.throws(() => createDesignCatalog(custom), { code: 'DESIGN_CATALOG_INVALID' }, JSON.stringify(custom.at(-1)))
})
