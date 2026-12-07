/**
 * Tests: scripts/check-source-language.mjs, which finds Vietnamese text in application source, development mocks and display examples.
 * Environment: in-memory source text.
 * Run: node --test --test-reporter=tap tests/check-source-language.test.mjs
 * Expected values source: docs/conventions/code.md and past Vietnamese UI strings from text.ts and interview.ts.
 * Fault evidence: the previous target filter rejected development mocks. The expanded scope test failed on that filter.
 */
import assert from 'node:assert/strict'
import { test } from 'node:test'
import { checkSourceLanguage, isSourceLanguageTarget, RULE } from '../scripts/check-source-language.mjs'

test('finds each line of a past Vietnamese UI string, a message and a comment', () => {
  const text = [
    "  loadingWorkspace: 'Đang mở không gian làm việc…',",
    "  ['topic', 'Bạn muốn trình bày chủ đề gì?', []],",
    '  /** ID đã cấp trước, ví dụ khi xác nhận deck. */',
    "  label: 'Ungrouped chats',",
  ].join('\n')
  assert.deepEqual(checkSourceLanguage(text), [
    { line: 1, rule: RULE },
    { line: 2, rule: RULE },
    { line: 3, rule: RULE },
  ])
})

test('finds a Vietnamese letter without a tone mark, such as đ or ư', () => {
  assert.equal(checkSourceLanguage("const a = 'đ'\nconst b = 'ư'").length, 2)
})

test('accepts English text with typographic symbols', () => {
  assert.deepEqual(checkSourceLanguage("const a = 'Workspace “A” · default — Saving…'\r\nconst b = '😀'"), [])
})

test('checks production source, development mocks, prototypes and display examples', () => {
  assert.equal(isSourceLanguageTarget('apps/web/src/text.ts'), true)
  assert.equal(isSourceLanguageTarget('apps/web/src/styles/legacy.css'), true)
  assert.equal(isSourceLanguageTarget('packages/presentation/deck/src/interview.ts'), true)
  assert.equal(isSourceLanguageTarget('packages\\presentation\\deck\\src\\interview.ts'), true)
  assert.equal(isSourceLanguageTarget('apps/web/tests/deck-screens.test.tsx'), false)
  assert.equal(isSourceLanguageTarget('apps/web/mocks/handlers.ts'), true)
  assert.equal(isSourceLanguageTarget('scripts/lib/layout-fixtures.mjs'), true)
  assert.equal(isSourceLanguageTarget('docs/design/prototypes/design-systems/src/data.mjs'), true)
  assert.equal(isSourceLanguageTarget('docs/design/prototypes/design-systems/html/A-open-design-systems.html'), true)
  assert.equal(isSourceLanguageTarget('config/deck.confirmed.example.json'), true)
  assert.equal(isSourceLanguageTarget('scripts/check-docs.mjs'), false)
  assert.equal(isSourceLanguageTarget('e2e/browser-smoke.test.mjs'), false)
  assert.equal(isSourceLanguageTarget('apps/web/src/logo.png'), false)
})
