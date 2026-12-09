/**
 * Tests: the PPTX format maps an embedded font of a design system to the face of system-ui.
 * Environment: the built package in `lib/`. No fake.
 * Run: corepack pnpm@11.28.5 build && node --test packages/presentation/pptx/tests/pptx-brand-font.test.mjs
 * Expected values source: the Decisions of docs/build/feature/design-systems/plan/README.md (Scope of Revision 6, Font value).
 */
import assert from 'node:assert/strict'
import test from 'node:test'
import { resolveFontFace } from '../lib/index.js'

test('An embedded font uses the face of system-ui in PPTX', () => {
  const fonts = { 'system-ui, sans-serif': 'Arial' }
  assert.equal(resolveFontFace('"da-0123456789abcdef", system-ui, sans-serif', fonts), 'Arial')
  assert.throws(
    () => resolveFontFace('"Bahnschrift", sans-serif', fonts),
    error => error.code === 'FORMAT_FONT_MAPPING_REQUIRED',
  )
})
