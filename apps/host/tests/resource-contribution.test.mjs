/**
 * Tests the private contribution preflight with in-process data and no mock.
 * Run: corepack pnpm@11.28.5 build && node --test --test-reporter=tap apps/host/tests/resource-contribution.test.mjs
 * Expected behavior: design systems plan, Revision 13, Task 126.
 */
import assert from 'node:assert/strict'
import test from 'node:test'
import { classifyContribution } from '../lib/types/modules/design-systems/resource-contribution.js'

test('avoid duplicate proposals and block disclosure before upload', () => {
  const base = { requested: true, clean: true, permitted: true, open: false, limited: false, difference: 'structure' }
  const cases = [
    [{ requested: false }, 'private'],
    [{ clean: false, open: true }, 'blocked'],
    [{ permitted: false, difference: 'equal' }, 'blocked'],
    [{ difference: 'equal' }, 'reuse'],
    [{ difference: 'values' }, 'private'],
    [{ difference: 'theme' }, 'private'],
    [{ open: true, limited: true }, 'revise'],
    [{ limited: true }, 'limited'],
    [{ difference: 'parameters' }, 'variant'],
    [{ difference: 'correction' }, 'release'],
    [{ difference: 'semantics' }, 'compare'],
    [{}, 'new'],
  ]
  for (const [patch, expected] of cases) assert.equal(classifyContribution({ ...base, ...patch }), expected)
})
