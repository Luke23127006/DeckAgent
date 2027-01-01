/**
 * Tests: the render check of a slide sees the logo of the brand, and it reads the colors of a brand that has white.
 * Environment: real local headless Chromium via CDP on a 1280x720 viewport with the network blocked.
 * Run: corepack pnpm@11.28.5 build && node --test apps/host/tests/brand-slide-check.test.mjs
 * Expected values source: docs/UCs/design-systems.md (BR-017.V8: the logo does not cover the content) and
 * docs/UCs/deck.md (FR-092). The large logo is 40 px high in a top margin of 72 px, so it is at y 16 to 56.
 */
import assert from 'node:assert/strict'
import { mkdtempSync, rmSync } from 'node:fs'
import { tmpdir } from 'node:os'
import { join } from 'node:path'
import test, { after } from 'node:test'
import { builtInDesignCatalog, createDesignCatalog, resolveDesign } from '@deckagent/design'
import { HtmlFormatAdapter } from '@deckagent/html-format'
import { artifactRenderer } from '../lib/types/modules/deck/rendering/index.js'

const { theme } = builtInDesignCatalog.designSystems[0]
const directory = mkdtempSync(join(tmpdir(), 'da-slide-check-'))
const renderer = artifactRenderer(directory, { idleMs: 5000 })

after(async () => {
  await renderer.close()
  rmSync(directory, { recursive: true, force: true, maxRetries: 10, retryDelay: 200 })
})

const svg = (width, height, size = '') =>
  Buffer.from(
    `<svg xmlns="http://www.w3.org/2000/svg" ${size} viewBox="0 0 ${width} ${height}"><rect width="${width}" height="${height}"/></svg>`,
  )

/** The check of one slide of a brand: the code of a refusal or the paths of the warnings. */
async function check(brand, layoutId, { title, nodes }, mode) {
  const brandAssets = brand.logo
    ? [
        {
          id: `ba-${'d'.repeat(64)}`,
          kind: 'logo',
          name: 'logo.svg',
          mediaType: 'image/svg+xml',
          role: null,
          placement: { corner: brand.corner, size: 'large' },
        },
      ]
    : []
  const system = { id: 'ds', version: 1, name: 'Brand', theme: { ...theme, ...brand.theme }, rules: [], brandAssets }
  const html = new HtmlFormatAdapter(undefined, () => ({ mediaType: 'image/svg+xml', bytes: brand.logo }))
  const context = {
    design: resolveDesign(
      { designSystem: { id: 'ds', version: 1 }, template: { id: 'html-basic', version: 4 } },
      createDesignCatalog([system]),
    ),
    layoutId,
    document: { schemaVersion: 1, slideId: 'slide', title, layoutIntent: layoutId, nodes, provenance: [] },
    assets: [],
  }
  const built = await html.build(html.context(context).starter, context)
  const page = html.read(built.bytes, [])
  return renderer.render(page, [title], AbortSignal.timeout(30000), mode).then(
    result => ({ code: 'ok', warnings: result.warnings.map(warning => warning.path) }),
    error => ({ code: error.code, path: error.issues?.[0]?.path }),
  )
}

// This quote fills the slide, so its title is at y 44 to 108 and x 32 to 1098, and the slide has no other fault.
const large = { 'type.display': 64, 'type.heading': 48 }

const quote = {
  title: 'What the new students say about the first term',
  nodes: [
    {
      id: 'lead',
      kind: 'lead',
      text: 'We looked at the recordings in the evening, and for the first time all of us could follow the course in mathematics during the full term. Without the recordings, many of us had to take the course again in summer.',
    },
    { id: 'note', kind: 'source-note', text: 'A first-year student' },
  ],
}

test('A slide whose title is on the logo is refused, and an edit of the user gets a warning', async () => {
  const brand = { theme: large, corner: 'top-left', logo: svg(400, 100, 'width="400" height="100"') }
  assert.deepEqual(await check(brand, 'quote', quote, 'strict'), {
    code: 'ARTIFACT_OVERFLOW',
    path: 'document.__title',
  })
  assert.deepEqual(await check(brand, 'quote', quote, 'user-edit'), { code: 'ok', warnings: ['document.__title'] })
})

test('A title beside the logo is correct, also when the logo is narrow and its file gives no size', async () => {
  // The logo is at x 1208 to 1248.
  const brand = { theme: large, corner: 'top-right', logo: svg(100, 100) }
  assert.deepEqual(await check(brand, 'quote', quote, 'strict'), { code: 'ok', warnings: [] })
})

test('A title on the outer part of a wide logo is refused, because the logo has its full height', async () => {
  // A logo of 7:1 is 280 px wide, so it is at x 968 to 1248.
  const brand = { theme: large, corner: 'top-right', logo: svg(700, 100) }
  assert.equal((await check(brand, 'quote', quote, 'strict')).code, 'ARTIFACT_OVERFLOW')
})

test('A table with a white header on black slides is correct', async () => {
  const mono = {
    'color.background': '#000000',
    'color.surface': '#1F1F1F',
    'color.text': '#FFFFFF',
    'color.muted': '#D4D4D4',
    'color.accent': '#FFFFFF',
    'color.onAccent': '#000000',
    'color.border': '#404040',
  }
  const columns = [{ bullets: ['Phase', 'Pilot', 'Launch'] }, { bullets: ['Weeks', '4', '8'] }]
  const table = { title: 'Project plan', nodes: [{ id: 'plan', kind: 'columns', columns }] }
  assert.deepEqual(await check({ theme: mono }, 'table', table, 'strict'), { code: 'ok', warnings: [] })
  // Black text on a black slide stays a fault.
  const hidden = { ...mono, 'color.text': '#000000' }
  assert.equal((await check({ theme: hidden }, 'table', table, 'strict')).code, 'ARTIFACT_UNREADABLE')
})
