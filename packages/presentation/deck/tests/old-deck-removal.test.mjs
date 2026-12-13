/**
 * Tests: version 12 of the deck database removes the decks on template v1 to v3 and the old Brief values.
 * Environment: real SQLite files in a temporary folder. No fake.
 * Run: corepack pnpm@11.28.5 build && node --test packages/presentation/deck/tests/old-deck-removal.test.mjs
 * Expected values source: docs/UCs/deck.md (FR-145, FR-145.b), docs/UCs/design-systems.md (BR-017.V13),
 * and the Decisions of docs/build/feature/design-systems/plan/README.md.
 */
import assert from 'node:assert/strict'
import test from 'node:test'
import { mkdtemp, rm } from 'node:fs/promises'
import { tmpdir } from 'node:os'
import { join } from 'node:path'
import { DatabaseSync } from 'node:sqlite'
import { DeckStore } from '../lib/index.js'

const design = version => JSON.stringify({ template: { id: 'html-basic', version } })

function seed(db, chat, { deck, intentVersion, briefVersion, brief = {} }) {
  if (deck) {
    db.prepare('INSERT INTO decks VALUES(?,?,?,1)').run(chat, 'outline-1', '{}')
    db.prepare('INSERT INTO slides(session_id,slide_id,title,position) VALUES(?,?,?,0)').run(chat, 's1', 'One')
    db.prepare('INSERT INTO deck_designs VALUES(?,?)').run(chat, design(intentVersion ?? 4))
  }
  if (intentVersion !== undefined)
    db.prepare("INSERT INTO generation_intents VALUES(?,?,?,'generated',NULL,?)").run(
      chat,
      `intent-${chat}`,
      `request-${chat}`,
      JSON.stringify({ design: JSON.parse(design(intentVersion)) }),
    )
  db.prepare('INSERT INTO outline_heads VALUES(?,1,NULL,NULL)').run(chat)
  db.prepare('INSERT INTO brief_heads VALUES(?,?,1)').run(chat, `brief-${chat}`)
  const payload = JSON.stringify({ template: { id: 'html-basic', version: briefVersion }, answers: [], ...brief })
  db.prepare('INSERT INTO brief_versions VALUES(?,1,?,?,?,?)').run(
    `brief-${chat}`,
    chat,
    payload,
    design(briefVersion),
    '2026-12-13T00:00:00.000Z',
  )
  db.prepare('INSERT INTO image_search_attempts VALUES(?,?,1)').run(`search-${chat}`, chat)
}

const count = (db, table, chat) =>
  Number(db.prepare(`SELECT count(*) AS n FROM ${table} WHERE session_id=?`).get(chat).n)

test('the first start of version 12 removes old decks and keeps the chats on template v4', async t => {
  const dir = await mkdtemp(join(tmpdir(), 'deck-v12-'))
  const path = join(dir, 'deck.sqlite')
  t.after(() => rm(dir, { recursive: true, force: true }))
  new DeckStore(path).close()
  const old = new DatabaseSync(path)
  seed(old, 'chat-v3', { deck: true, intentVersion: 3, briefVersion: 3 })
  seed(old, 'chat-no-intent', { deck: true, briefVersion: 4 })
  seed(old, 'chat-brief-v2', { deck: false, briefVersion: 2 })
  const pitch = { id: 'pitch-minimal', version: 1 }
  const answers = [
    { topic: 'deck-kind', value: 'Pitching' },
    { topic: 'topic', value: 'Solar roofs' },
  ]
  const brief = {
    deckKind: 'pitch',
    answers,
    designSystem: pitch,
    designSystemMatch: { designSystem: pitch, quote: 'minimal' },
  }
  seed(old, 'chat-v4', { deck: true, intentVersion: 4, briefVersion: 4, brief })
  old.exec('PRAGMA user_version=11')
  old.close()

  new DeckStore(path).close()

  const db = new DatabaseSync(path)
  const version = db.prepare('PRAGMA user_version').get().user_version
  const tables = [
    'decks',
    'slides',
    'deck_designs',
    'generation_intents',
    'outline_heads',
    'brief_heads',
    'image_search_attempts',
  ]
  const counts = Object.fromEntries(
    ['chat-v3', 'chat-no-intent', 'chat-brief-v2', 'chat-v4'].map(chat => [
      chat,
      Object.fromEntries([...tables, 'brief_versions'].map(table => [table, count(db, table, chat)])),
    ]),
  )
  const saved = JSON.parse(db.prepare("SELECT payload FROM brief_versions WHERE session_id='chat-v4'").get().payload)
  db.close()
  assert.equal(version, 12)
  for (const chat of ['chat-v3', 'chat-no-intent', 'chat-brief-v2'])
    for (const table of [...tables, 'brief_versions']) assert.equal(counts[chat][table], 0, `${chat} ${table}`)
  for (const table of tables) assert.equal(counts['chat-v4'][table], 1, `chat-v4 ${table}`)
  assert.deepEqual(saved, { template: { id: 'html-basic', version: 4 }, answers: [answers[1]] })
})
