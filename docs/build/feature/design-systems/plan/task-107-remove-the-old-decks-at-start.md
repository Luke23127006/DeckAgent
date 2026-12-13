# Task 107: Remove the old decks at start

Read this file to learn the steps of Task 107, which adds version 12 of the deck database.

**Type:** Code

**Read first:**
- [Global Constraints and Task protocol](README.md#global-constraints) in `README.md`
- `packages/presentation/deck/src/schema.ts`
- `packages/presentation/deck/tests/generation-continuation.test.mjs` (the first test, for the pattern of an old file)
- `.agents/skills/tdd/SKILL.md`

**Files:**
- Change: `packages/presentation/deck/src/schema.ts` (the functions `initialize` and `applyMigrations`, a new function `migrateToVersion12`)
- Create: `packages/presentation/deck/tests/old-deck-removal.test.mjs`
- Change: `packages/presentation/deck/tests/generation-continuation.test.mjs`, `apps/host/tests/image-research.test.mjs` (only the expected `user_version` 11 becomes 12)
- Change: `packages/presentation/deck/tests/outline-state.test.mjs` (the test `migration preserves a TASK-005 v1 published deck and enables independent outline workflows`), `packages/presentation/deck/tests/deck-brief.test.mjs` (the test `v2 migration preserves published Deck and Outline without inventing a Brief or changing history`)

**Interfaces:**
- Produces: deck database `user_version` 12. `function migrateToVersion12(db: DatabaseSync): void` (not exported).

**STOP when:** Task protocol only

**Forbidden:** Change a table or a column of the deck database.

Rules of the migration (FR-145, FR-145.b, decisions of the user on 2026-12-13):

1. An old chat is each `session_id` that this SQL gives:

```sql
SELECT d.session_id FROM decks d WHERE NOT EXISTS (SELECT 1 FROM generation_intents g WHERE g.session_id = d.session_id)
UNION SELECT session_id FROM generation_intents WHERE json_extract(payload, '$.design.template.version') < 4
UNION SELECT session_id FROM deck_designs WHERE json_extract(design, '$.template.version') < 4
UNION SELECT v.session_id FROM brief_heads h JOIN brief_versions v ON v.brief_id = h.brief_id AND v.version = h.version
  WHERE json_extract(v.payload, '$.template.version') < 4 OR json_extract(v.design, '$.template.version') < 4
```

2. For each old chat, remove its rows in this order: `artifact_revisions`, `revisions`, `slides`, `publications`, `generation_intents`, `deck_designs`, `decks`, `prepared_images`, `outline_details`, `outline_proposals`, `outline_heads`, `brief_request_receipts`, `brief_versions`, `brief_heads`, `image_search_attempts`. Each table has the column `session_id`.
3. For each other row of `brief_versions`, parse `payload`. Remove the key `deckKind`. Remove each item of `answers` with `topic` `deck-kind`. Remove `designSystem` when its `id` is a removed id. Remove `designSystemMatch` when its `designSystem.id` is a removed id. Write `payload` again only when it changed. The removed ids are `pitch-minimal`, `pitch-bold`, `pitch-playful`, `lecture-calm`, `lecture-kids`, `student-report`, `student-creative`, `student-heritage`, `business-corporate`, `business-green`.
4. `initialize` accepts the versions 1 to 12. `applyMigrations` runs `migrateToVersion12` when the version is less than 12, then sets `PRAGMA user_version=12`. The migration runs in the transaction of `initialize`.

- [x] **Step 1: Write the failing test**

Create `packages/presentation/deck/tests/old-deck-removal.test.mjs`:

```js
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
    db.prepare("INSERT INTO generation_intents VALUES(?,?,?,'generated',NULL,?)")
      .run(chat, `intent-${chat}`, `request-${chat}`, JSON.stringify({ design: JSON.parse(design(intentVersion)) }))
  db.prepare('INSERT INTO outline_heads VALUES(?,1,NULL,NULL)').run(chat)
  db.prepare('INSERT INTO brief_heads VALUES(?,?,1)').run(chat, `brief-${chat}`)
  const payload = JSON.stringify({ template: { id: 'html-basic', version: briefVersion }, answers: [], ...brief })
  db.prepare('INSERT INTO brief_versions VALUES(?,1,?,?,?,?)')
    .run(`brief-${chat}`, chat, payload, design(briefVersion), '2026-12-13T00:00:00.000Z')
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
  const answers = [{ topic: 'deck-kind', value: 'Pitching' }, { topic: 'topic', value: 'Solar roofs' }]
  const brief = { deckKind: 'pitch', answers, designSystem: pitch, designSystemMatch: { designSystem: pitch, quote: 'minimal' } }
  seed(old, 'chat-v4', { deck: true, intentVersion: 4, briefVersion: 4, brief })
  old.exec('PRAGMA user_version=11')
  old.close()

  new DeckStore(path).close()

  const db = new DatabaseSync(path)
  t.after(() => db.close())
  assert.equal(db.prepare('PRAGMA user_version').get().user_version, 12)
  const tables = ['decks', 'slides', 'deck_designs', 'generation_intents', 'outline_heads', 'brief_heads', 'image_search_attempts']
  for (const chat of ['chat-v3', 'chat-no-intent', 'chat-brief-v2'])
    for (const table of [...tables, 'brief_versions']) assert.equal(count(db, table, chat), 0, `${chat} ${table}`)
  for (const table of tables) assert.equal(count(db, table, 'chat-v4'), 1, `chat-v4 ${table}`)
  const saved = JSON.parse(db.prepare("SELECT payload FROM brief_versions WHERE session_id='chat-v4'").get().payload)
  assert.deepEqual(saved, { template: { id: 'html-basic', version: 4 }, answers: [answers[1]] })
})
```

- [x] **Step 2: Run the test and make sure that it fails**

Run: `corepack pnpm@11.28.5 build && node --test packages/presentation/deck/tests/old-deck-removal.test.mjs`
Expected: FAIL. The output contains `11 !== 12` or `12` in an assertion message.

- [x] **Step 3: Implement `migrateToVersion12` in `packages/presentation/deck/src/schema.ts`**

Obey the rules above. Use `db.prepare(...).all()` for the old chats and the rows of `brief_versions`, and `JSON.parse` and `JSON.stringify` for rule 3. Change the expected `user_version` 11 to 12 in `generation-continuation.test.mjs` and `image-research.test.mjs`.

The fixture `deck-v1.sql` has a deck `legacy` without a generation intent, so FR-145 removes it. In the two legacy tests of the `Files` block, remove each assertion whose arguments name `'legacy'`. Then add this assertion after the `DeckStore` opens. Use the path variable of the test:

```js
const raw = new DatabaseSync(path)
assert.equal(raw.prepare("SELECT count(*) AS n FROM decks WHERE session_id='legacy'").get().n, 0)
raw.close()
```

Change the two test names to `migration removes a v1 deck and enables independent outline workflows` and `migrations keep the Outline of a chat without a Brief and remove a v1 deck`.

- [x] **Step 4: Run the tests and make sure that they pass**

Run: `corepack pnpm@11.28.5 build && node --test packages/presentation/deck/tests/*.test.mjs apps/host/tests/image-research.test.mjs`
Expected: PASS. The output contains `ℹ fail 0`.

Run: `corepack pnpm@11.28.5 lint && corepack pnpm@11.28.5 format && corepack pnpm@11.28.5 format:check && corepack pnpm@11.28.5 test:generation-publication`
Expected: exit code 0 and `ℹ fail 0`.

- [x] **Step 5: Write the report file and stop**

Do the step `Write the report file and stop` of the Task protocol.
