// Checks the Host check of declared theme values across brand files and the CIEDE2000 colour difference.
// Environment: the built Host modules in lib/. No database and no model.
// Run: corepack pnpm@11.28.5 build && node --test apps/host/tests/declared-conflicts.test.mjs
// Expected values: docs/UCs/design-systems.md (FR-163, FR-164, UC-010.A7), the CIEDE2000 test data of
// Sharma, Wu and Dalal (2005), and the tolerance 2.0 of the plan decision `Conflicts`.
import assert from 'node:assert/strict'
import test from 'node:test'
import { deltaE00, hexToLab } from '../lib/types/modules/design-systems/color-difference.js'
import { declaredConflicts } from '../lib/types/modules/design-systems/declared-conflicts.js'

const deck = (name, colours, fonts) => ({
  name,
  parts: [
    {
      label: 'style summary',
      text: [`Theme colours, declared: ${colours}`, `Theme fonts, declared: ${fonts}`, 'Text colours: #123456: 4'].join(
        '\n',
      ),
    },
  ],
})

const a = deck('a.pptx', 'dk2 #1F2A44; accent1 #0B6E4F', 'heading Georgia; body Verdana')
const at = { file: 'a.pptx', location: 'style summary' }

const reading = {
  theme: { 'color.accent': '#0B6E4F', 'font.heading': 'Georgia' },
  fileSources: { 'color.accent': at },
}

test('CIEDE2000 gives the published values', () => {
  assert.equal(deltaE00([50, 2.6772, -79.7751], [50, 0, -82.7485]).toFixed(4), '2.0425')
  assert.equal(deltaE00([50, 3.1571, -77.2803], [50, 0, -82.7485]).toFixed(4), '2.8615')
  assert.equal(deltaE00([50, 0, 0], [50, -1, 2]).toFixed(4), '2.3669')
  assert.equal(deltaE00([60.2574, -34.0099, 36.2677], [60.4626, -34.1751, 39.4387]).toFixed(4), '1.2644')
  assert.ok(Math.abs(deltaE00(hexToLab('#0B6E4F'), hexToLab('#0B724F')) - 1.69) < 0.01)
  assert.ok(Math.abs(deltaE00(hexToLab('#0B6E4F'), hexToLab('#0B734F')) - 2.11) < 0.01)
})

test('two declared accents above the tolerance are a conflict', () => {
  const b = deck('b.pptx', 'accent1 #0B734F', 'heading Georgia; body Verdana')
  assert.deepEqual(declaredConflicts(reading, [a, b], []), [
    { subject: 'color.accent', values: ['#0B6E4F (a.pptx, accent1)', '#0B734F (b.pptx, accent1)'] },
  ])
  const near = deck('b.pptx', 'accent1 #0B724F', 'heading Georgia; body Verdana')
  assert.deepEqual(declaredConflicts(reading, [a, near], []), [])
})

test('two other files that do not agree give a conflict', () => {
  const b = deck('b.pptx', 'accent1 #0B6A4F', 'heading Georgia; body Verdana')
  const c = deck('c.pptx', 'accent1 #0B724F', 'heading Georgia; body Verdana')
  const values = ['#0B6E4F (a.pptx, accent1)', '#0B6A4F (b.pptx, accent1)', '#0B724F (c.pptx, accent1)']
  assert.deepEqual(declaredConflicts(reading, [a, b, c], []), [{ subject: 'color.accent', values }])
})

test('declared fonts give no conflict', () => {
  const other = deck('b.pptx', 'dk2 #1F2A44', 'heading Arial; body Verdana')
  const fonts = { ...reading, fileSources: { ...reading.fileSources, 'font.heading': at } }
  assert.deepEqual(declaredConflicts(fonts, [a, other], []), [])
})

test('a decided role, a banned value, a slot of one file and a value from free text give no conflict', () => {
  const b = deck('b.pptx', 'accent1 #C8553D', 'heading Georgia; body Verdana')
  const ban = {
    id: 'r1',
    turn: 1,
    scope: 'all',
    operator: 'forbid',
    value: '#C8553D',
    text: 'Never use #C8553D.',
    replaces: [],
  }
  for (const subject of ['color.accent', 'color.any'])
    assert.deepEqual(declaredConflicts(reading, [a, b], [{ ...ban, subject }]), [])
  const set = {
    id: 'r1',
    turn: 1,
    subject: 'color.accent',
    scope: 'all',
    operator: 'set',
    value: '#0B6E4F',
    text: 'Accent #0B6E4F.',
    replaces: [],
  }
  assert.deepEqual(declaredConflicts(reading, [a, b], [set]), [])
  const plain = deck('b.pptx', 'dk2 #000000', 'heading Georgia; body Verdana')
  assert.deepEqual(declaredConflicts(reading, [a, plain], []), [])
  const guide = { name: 'guide.md', parts: [{ label: 'lines 1-1', text: 'Accent #0B6E4F.' }] }
  const fromGuide = { ...reading, fileSources: { 'color.accent': { file: 'guide.md', location: 'lines 1-1' } } }
  assert.deepEqual(declaredConflicts(fromGuide, [guide, b], []), [])
})
