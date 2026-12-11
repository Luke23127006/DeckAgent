/**
 * Tests: the interview asks the deck kind, and the design system question lists the design systems of that kind.
 * Environment: the built packages in `lib/`. No fake.
 * Run: corepack pnpm@11.28.5 build && node --test packages/presentation/deck/tests/interview-deck-kind.test.mjs
 * Expected values source: docs/UCs/deck.md (FR-021.m) and the rules table of
 * docs/build/feature/design-systems/plan/task-97-ask-the-deck-kind-in-the-interview.md.
 */
import assert from 'node:assert/strict'
import test from 'node:test'
import { builtInDesignCatalog } from '@deckagent/design'
import { interviewState, validateBriefDraft } from '../lib/index.js'
import { brief } from './fixtures/brief.mjs'

const { designSystem: _designSystem, template: _template, ...open } = brief()

const question = (draft, topic) =>
  interviewState(draft, false, builtInDesignCatalog).questions.find(q => q.topic === topic)

const order = draft => interviewState(draft, false, builtInDesignCatalog).questions.map(q => q.topic)

test('The interview asks the deck kind before the template', () => {
  assert.deepEqual(question(open, 'deck-kind').suggestions, [
    'Pitching',
    'Lecture',
    'Student report',
    'Business report',
    'Other',
  ])
  assert.deepEqual(order(open).slice(-3), ['deck-kind', 'template', 'design-system'])
})

test('A selected kind lists its design systems and DeckAgent Neutral', () => {
  const draft = { ...open, deckKind: 'pitch' }
  assert.equal(question(draft, 'deck-kind'), undefined)
  assert.deepEqual(question(draft, 'design-system').suggestions, [
    'Pitch Minimal',
    'Pitch Bold Dark',
    'Pitch Playful',
    'DeckAgent Neutral',
  ])
})

test('A skipped kind lists each design system', () => {
  const draft = { ...open, answers: [{ topic: 'deck-kind', value: 'Skipped by user' }] }
  assert.equal(question(draft, 'deck-kind'), undefined)
  assert.equal(question(draft, 'design-system').suggestions.length, builtInDesignCatalog.designSystems.length)
})

test('The Host takes the deck kind from the selected design system', () => {
  const pitch = { ...open, designSystem: { id: 'pitch-minimal', version: 1 } }
  assert.equal(validateBriefDraft(pitch, builtInDesignCatalog).deckKind, 'pitch')
  const neutral = { ...open, designSystem: { id: 'deckagent-neutral', version: 1 } }
  assert.equal(validateBriefDraft(neutral, builtInDesignCatalog).deckKind, undefined)
  const other = { ...pitch, answers: [{ topic: 'deck-kind', value: 'Other' }] }
  assert.equal(validateBriefDraft(other, builtInDesignCatalog).deckKind, undefined)
  const chosen = { ...pitch, deckKind: 'lecture' }
  assert.equal(validateBriefDraft(chosen, builtInDesignCatalog).deckKind, 'lecture')
})
