/**
 * Tests: scripts/check-ui-style.mjs, which finds color values and backdrop filters in the components of apps/web, finds
 * extra CSS files, and stops the old style (legacy.css rules, raw <button> elements, Tailwind palette colors) and the
 * findings that the code had when the rules started from growing.
 * Environment: in-memory source text and numbers. No files and no git.
 * Run: node --test --test-reporter=tap tests/check-ui-style.test.mjs
 * Expected values source: docs/conventions/code.md (Style), the One Blur Rule of apps/web/DESIGN.md, the
 * backdrop:bg-black/30 class of apps/web/src/components/workspace-controls.tsx, and the counts and the files with
 * findings in scripts/check-ui-style.baseline.json, all at commit 297e9c5.
 * Break-once: with the hex test removed from checkComponent, the first test failed; with the ">" of the per-file
 * comparison in compareWithBaseline changed to ">=", the "permits the same or a smaller count" test failed.
 */
import assert from 'node:assert/strict'
import { test } from 'node:test'
import {
  checkComponent,
  checkCssFile,
  compareWithBaseline,
  countFindings,
  isUiComponentTarget,
  isUiCssTarget,
  measure,
  nextBaseline,
  wentDown,
} from '../scripts/check-ui-style.mjs'

const component = 'apps/web/src/components/chat-list.tsx'

test('finds each line of a component that has a color value', () => {
  const text = [
    "<div className='bg-[#0066cc]' />",
    "const edge = 'rgba(255, 255, 255, 0.75)'",
    "style={{ color: 'oklch(0.6 0.1 250)' }}",
    "const ring = '#fff'",
    "const tint = 'color-mix(in srgb, red, blue)'",
  ].join('\n')
  assert.deepEqual(checkComponent(component, text), [
    { line: 1, rule: 'ui-color-literal' },
    { line: 2, rule: 'ui-color-literal' },
    { line: 3, rule: 'ui-color-literal' },
    { line: 4, rule: 'ui-color-literal' },
    { line: 5, rule: 'ui-color-literal' },
  ])
})

test('accepts theme utilities, a request number and an HTML character reference', () => {
  const text = [
    '<p className="text-muted-foreground bg-primary/90 border-border" />',
    "const code = 'Request #12'",
    "const ellipsis = '&#8230;'",
    "const label = 'label(x)'",
  ].join('\n')
  assert.deepEqual(checkComponent(component, text), [])
})

test('finds a backdrop filter in a component that is not a primitive', () => {
  const text = ["<aside className='backdrop-blur-md' />", "style={{ backdropFilter: 'blur(4px)' }}"].join('\n')
  assert.deepEqual(checkComponent(component, text), [
    { line: 1, rule: 'ui-backdrop-filter' },
    { line: 2, rule: 'ui-backdrop-filter' },
  ])
})

test('accepts the backdrop variant of a dialog, and a backdrop filter in a primitive', () => {
  assert.deepEqual(
    checkComponent('apps/web/src/components/workspace-controls.tsx', '<dialog className="p-5 backdrop:bg-black/30" />'),
    [],
  )
  assert.deepEqual(checkComponent('apps/web/src/components/ui/dialog.tsx', "<div className='backdrop-blur-xl' />"), [])
})

test('finds a CSS file other than app.css and legacy.css', () => {
  assert.deepEqual(checkCssFile('apps/web/src/components/chat-list.css'), [{ line: 1, rule: 'ui-css-file' }])
  assert.deepEqual(checkCssFile('apps/web/src/styles/app.css'), [])
  assert.deepEqual(checkCssFile('apps\\web\\src\\styles\\legacy.css'), [])
})

test('checks only the source files of apps/web', () => {
  assert.equal(isUiComponentTarget('apps/web/src/components/chat-list.tsx'), true)
  assert.equal(isUiComponentTarget('apps\\web\\src\\pages\\settings\\settings-page.tsx'), true)
  assert.equal(isUiComponentTarget('apps/web/src/background/koi.ts'), false)
  assert.equal(isUiComponentTarget('apps/web/tests/deck-screens.test.tsx'), false)
  assert.equal(isUiComponentTarget('apps/host/src/server.tsx'), false)
  assert.equal(isUiCssTarget('apps/web/src/components/a.css'), true)
  assert.equal(isUiCssTarget('apps/web/dist/assets/index.css'), false)
})

test('counts legacy rule blocks, raw buttons outside primitives and palette colors', () => {
  const counts = measure({
    legacyCss: 'button{min-height:30px}\n@media(max-width:720px){#app{height:auto}.composer{padding:0}}',
    components: [
      { path: 'apps/web/src/components/a.tsx', text: '<button type="button" /><button>\n<buttons />' },
      { path: 'apps/web/src/components/ui/button.tsx', text: '<button data-slot="button" />' },
      { path: 'apps/web/src/components/b.tsx', text: 'className="backdrop:bg-black/30 text-red-500 bg-primary"' },
    ],
  })
  assert.deepEqual(counts, { 'legacy-css-rules': 4, 'raw-button': 2, 'palette-color': 2 })
})

const baseline = {
  counts: { 'legacy-css-rules': 546, 'raw-button': 87, 'palette-color': 1 },
  known: {
    'apps/web/src/components/chip.tsx': { 'ui-color-literal': 1, 'ui-backdrop-filter': 1 },
    'apps/web/src/components/workspace-controls.tsx': { 'ui-backdrop-filter': 1 },
  },
}

test('counts the findings of each file by rule and leaves out a file without a finding', () => {
  assert.deepEqual(
    countFindings([
      {
        path: 'apps\\web\\src\\components\\chip.tsx',
        findings: [
          { line: 81, rule: 'ui-color-literal' },
          { line: 81, rule: 'ui-backdrop-filter' },
          { line: 90, rule: 'ui-color-literal' },
        ],
      },
      { path: 'apps/web/src/components/chat-list.tsx', findings: [] },
    ]),
    { 'apps/web/src/components/chip.tsx': { 'ui-color-literal': 2, 'ui-backdrop-filter': 1 } },
  )
})

test('reports each count, and each rule of a file, that is larger than the baseline', () => {
  const current = {
    counts: { 'legacy-css-rules': 547, 'raw-button': 87, 'palette-color': 2 },
    known: {
      'apps/web/src/components/chip.tsx': { 'ui-color-literal': 2, 'ui-backdrop-filter': 1 },
      'apps/web/src/components/chat-list.tsx': { 'ui-backdrop-filter': 1 },
    },
  }
  assert.deepEqual(compareWithBaseline(current, baseline), [
    { metric: 'legacy-css-rules', current: 547, baseline: 546, rule: 'ui-ratchet' },
    { metric: 'palette-color', current: 2, baseline: 1, rule: 'ui-ratchet' },
    { path: 'apps/web/src/components/chip.tsx', rule: 'ui-color-literal', current: 2, baseline: 1 },
    { path: 'apps/web/src/components/chat-list.tsx', rule: 'ui-backdrop-filter', current: 1, baseline: 0 },
  ])
})

test('permits the same or a smaller count, and a known finding that is gone', () => {
  const current = {
    counts: { 'legacy-css-rules': 546, 'raw-button': 80, 'palette-color': 0 },
    known: { 'apps/web/src/components/chip.tsx': { 'ui-color-literal': 1 } },
  }
  assert.deepEqual(compareWithBaseline(current, baseline), [])
  assert.equal(wentDown(current, baseline), true)
  assert.equal(wentDown(baseline, baseline), false)
})

test('an update lowers the baseline and never raises it', () => {
  const lower = {
    counts: { 'legacy-css-rules': 540, 'raw-button': 87, 'palette-color': 0 },
    known: { 'apps/web/src/components/chip.tsx': { 'ui-color-literal': 1 } },
  }
  assert.deepEqual(nextBaseline(lower, baseline), {
    counts: { 'legacy-css-rules': 540, 'raw-button': 87, 'palette-color': 0 },
    known: { 'apps/web/src/components/chip.tsx': { 'ui-color-literal': 1 } },
  })
  const higher = { counts: { 'legacy-css-rules': 540, 'raw-button': 88, 'palette-color': 0 }, known: {} }
  assert.equal(nextBaseline(higher, baseline), undefined)
})
