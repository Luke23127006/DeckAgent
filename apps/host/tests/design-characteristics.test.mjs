/**
 * Checks the characteristic profile of a design system: decoding, per-value provenance and the copy to a new version.
 * Environment: the built packages `@deckagent/design`, `@deckagent/host-contracts` and the built Host module in lib/. No fake. No I/O.
 * Run: corepack pnpm@11.28.5 build && node --test apps/host/tests/design-characteristics.test.mjs
 * Expected values: docs/UCs/design-systems.md (BR-017.V14, FR-168).
 */
import assert from 'node:assert/strict'
import test from 'node:test'
import { builtInDesignCatalog, createDesignCatalog, readCharacteristics } from '@deckagent/design'
import { decodeDesignSystemList, readDesignGuidance } from '@deckagent/host-contracts'
import { proposalProfile } from '../lib/types/modules/design-systems/design-profile.js'

const hash = 'a'.repeat(64)
const provenance = { kind: 'guideline', file: 'brand.pdf', locator: 'p. 4', method: 'pdf.text', scope: 'all', hash }

const characteristics = {
  version: 1,
  items: [
    { key: 'type.title.size', status: 'known', value: 44, provenance },
    { key: 'chart.palette.1', status: 'unknown', value: null, provenance: null },
    { key: 'layout.agenda', status: 'unmapped', value: null, provenance: null },
  ],
}

const neutral = builtInDesignCatalog.designSystems[0]

const profile = {
  layouts: [],
  tokens: {},
  visual: {},
  ruleKinds: neutral.rules.map(() => 'preferred'),
  characteristics,
}

const custom = { ...neutral, id: 'custom-0f8fad5b-d9cb-469f-a165-70867728950e', version: 1, name: 'Acme', profile }

test('a characteristic profile with provenance is valid', () => {
  assert.deepEqual(readCharacteristics(characteristics), characteristics)
})

test('a known value needs a value and a provenance', () => {
  const item = characteristics.items[0]
  for (const bad of [
    { ...item, value: null },
    { ...item, provenance: null },
    { ...item, key: 'brand.title' },
    { ...item, status: 'unknown' },
    { ...item, provenance: { ...provenance, hash: 'x' } },
  ])
    assert.equal(readCharacteristics({ version: 1, items: [bad] }), null)
  assert.equal(readCharacteristics({ version: 2, items: [] }), null)
  assert.equal(readCharacteristics({ version: 1, items: [item, item] }), null)
})

test('a saved design system keeps its characteristics', () => {
  const saved = createDesignCatalog([custom]).designSystems.find(row => row.id === custom.id)
  assert.deepEqual(saved.profile.characteristics, characteristics)
  const { characteristics: _removed, ...rest } = profile
  const plain = { ...custom, profile: rest }
  assert.equal(
    createDesignCatalog([plain]).designSystems.find(row => row.id === custom.id).profile.characteristics,
    undefined,
  )
})

test('the list contract keeps the characteristics', () => {
  const view = {
    id: custom.id,
    version: 1,
    name: 'Acme',
    origin: 'custom',
    theme: neutral.theme,
    rules: neutral.rules,
    brandAssets: neutral.brandAssets,
    frame: neutral.frame ?? [],
    profile,
    savedAt: '2026-12-18T00:00:00.000Z',
  }
  const list = decodeDesignSystemList({ version: 1, designSystems: [view] })
  assert.deepEqual(list.designSystems[0].profile.characteristics, characteristics)
})

test('the model cannot give characteristics', () => {
  const { data, removed } = readDesignGuidance({ characteristics, tokens: { gap: 12 } })
  assert.deepEqual(data, { tokens: { gap: 12 } })
  assert.deepEqual(
    removed.map(part => part.path),
    ['profile.characteristics'],
  )
})

test('a new version keeps the characteristics of the starting design system', () => {
  const next = proposalProfile(custom, custom.rules, { tokens: { gap: 12 } }, [])
  assert.deepEqual(next.characteristics, characteristics)
  assert.equal(next.tokens.gap, 12)
})
