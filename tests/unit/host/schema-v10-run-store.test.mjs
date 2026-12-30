/**
 * Tests: chat database schema v10 migration from v9, SqliteRunStore finish metadata and paused slot release,
 * accurate Host-restart interruption timestamps, merged activity records, event bounds, runtime bindings and saved
 * model selections.
 * Environment: real node:sqlite databases in temporary directories; no HTTP, CLI, filesystem outside the temp folder
 * and no wall-clock sleep. The migration test opens a hand-built v9 file and a fresh file to compare final schemas.
 * Run: node --test tests/unit/host/schema-v10-run-store.test.mjs or `pnpm test:unit`.
 * Expected values source: Wave 1 Task 01 contract and schema specification (schema v10, requests/events/usage).
 */
import assert from 'node:assert/strict'
import { mkdtemp, rm } from 'node:fs/promises'
import { tmpdir } from 'node:os'
import { join } from 'node:path'
import { DatabaseSync } from 'node:sqlite'
import test from 'node:test'
import { ChatDatabase, DatabaseError, SettingsDatabase, SqliteRunStore } from '../../../apps/host/lib/types/db/index.js'
import { SqliteChatStore } from '../../../apps/host/lib/types/modules/chats/index.js'
import { SqliteSettingsStore } from '../../../apps/host/lib/types/modules/settings/index.js'

const owner = { kind: 'chat', id: 'chat-1' }

const legacyV9 = `
  CREATE TABLE sessions (
    id TEXT PRIMARY KEY, created_at TEXT NOT NULL, updated_at TEXT NOT NULL,
    provider TEXT, model TEXT, workspace_id TEXT, removed_provider TEXT, removed_model TEXT,
    CHECK ((provider IS NULL AND model IS NULL) OR (provider IS NOT NULL AND model IS NOT NULL))
  ) STRICT;
  CREATE TABLE messages (
    session_id TEXT NOT NULL REFERENCES sessions(id), sequence INTEGER NOT NULL CHECK (sequence > 0),
    payload TEXT NOT NULL, PRIMARY KEY (session_id, sequence)
  ) STRICT;
  CREATE INDEX sessions_workspace ON sessions(workspace_id);
  CREATE TABLE requests (
    id TEXT PRIMARY KEY, owner_kind TEXT NOT NULL, owner_id TEXT NOT NULL,
    status TEXT NOT NULL CHECK (status IN ('active','waiting_approval','completed','failed','stopped','interrupted')),
    provider TEXT NOT NULL, model TEXT NOT NULL, history_start INTEGER NOT NULL CHECK (history_start >= 0),
    started_at TEXT NOT NULL, ended_at TEXT, error_code TEXT
  ) STRICT;
  CREATE INDEX requests_owner ON requests(owner_kind, owner_id);
  CREATE UNIQUE INDEX requests_one_active ON requests(owner_kind, owner_id) WHERE status IN ('active','waiting_approval');
  CREATE TABLE request_events (
    request_id TEXT NOT NULL REFERENCES requests(id), sequence INTEGER NOT NULL CHECK (sequence > 0),
    created_at TEXT NOT NULL, payload TEXT NOT NULL, PRIMARY KEY (request_id, sequence)
  ) STRICT;
  CREATE TABLE runtime_bindings (
    owner_key TEXT PRIMARY KEY, native_session_id TEXT NOT NULL,
    provider TEXT NOT NULL, model TEXT NOT NULL, context TEXT NOT NULL, last_request_id TEXT NOT NULL, updated_at TEXT NOT NULL
  ) STRICT;
  CREATE TABLE attachments (
    id TEXT PRIMARY KEY, session_id TEXT NOT NULL REFERENCES sessions(id), name TEXT NOT NULL,
    state TEXT NOT NULL CHECK (state IN ('preparing','ready','rejected')),
    byte_size INTEGER NOT NULL DEFAULT 0 CHECK (byte_size >= 0), fingerprint TEXT,
    detected_type TEXT, rejection_code TEXT,
    request_id TEXT REFERENCES requests(id), message_sequence INTEGER,
    preparation TEXT, parsed_fingerprint TEXT,
    FOREIGN KEY (session_id, message_sequence) REFERENCES messages(session_id, sequence)
  ) STRICT;
  CREATE INDEX attachments_session ON attachments(session_id);
  CREATE TABLE sources (
    id TEXT NOT NULL, version INTEGER NOT NULL CHECK (version > 0),
    session_id TEXT NOT NULL REFERENCES sessions(id), attachment_id TEXT NOT NULL REFERENCES attachments(id),
    fingerprint TEXT NOT NULL, label TEXT NOT NULL,
    PRIMARY KEY (id, version), UNIQUE (attachment_id)
  ) STRICT;
  CREATE TABLE request_approvals (
    id TEXT PRIMARY KEY, request_id TEXT NOT NULL REFERENCES requests(id), step_key TEXT NOT NULL,
    operation TEXT NOT NULL CHECK (operation = 'read-file'), target TEXT NOT NULL, reason TEXT NOT NULL,
    state TEXT NOT NULL CHECK (state IN ('pending','allowed','refused','cancelled'))
  ) STRICT;
  CREATE UNIQUE INDEX approvals_one_pending ON request_approvals(request_id) WHERE state = 'pending';
  CREATE INDEX approvals_refused ON request_approvals(request_id, step_key, state);
  CREATE TABLE source_reads (
    source_id TEXT NOT NULL, version INTEGER NOT NULL, session_id TEXT NOT NULL REFERENCES sessions(id),
    origin TEXT NOT NULL, label TEXT NOT NULL, fingerprint TEXT NOT NULL, line_count INTEGER NOT NULL,
    kind TEXT NOT NULL CHECK (kind IN ('project-file','approved-file')), request_id TEXT NOT NULL REFERENCES requests(id),
    PRIMARY KEY (source_id, version), UNIQUE (session_id, origin, version)
  ) STRICT;
  CREATE TABLE request_research (
    request_id TEXT PRIMARY KEY REFERENCES requests(id), selected INTEGER NOT NULL CHECK(selected IN (0,1)),
    attempts INTEGER NOT NULL DEFAULT 0 CHECK(attempts BETWEEN 0 AND 3)
  ) STRICT;
  CREATE TABLE research_sources (
    id TEXT PRIMARY KEY, request_id TEXT NOT NULL REFERENCES requests(id),
    session_id TEXT NOT NULL REFERENCES sessions(id), payload TEXT NOT NULL
  ) STRICT;
  CREATE INDEX research_sources_chat ON research_sources(session_id);
  CREATE TABLE change_versions (
    topic TEXT NOT NULL, key TEXT NOT NULL, version INTEGER NOT NULL CHECK (version >= 0), PRIMARY KEY (topic, key)
  ) STRICT;
  INSERT INTO change_versions (topic, key, version) VALUES ('chats', 'host', 7);
  INSERT INTO sessions (id, created_at, updated_at, provider, model, workspace_id)
    VALUES ('chat-v9', '2026-01-01T00:00:00.000Z', '2026-01-02T00:00:00.000Z', 'openai', 'gpt', 'default');
  INSERT INTO messages (session_id, sequence, payload) VALUES ('chat-v9', 1, '{"role":"user","content":"Keep me"}');
  INSERT INTO requests (id, owner_kind, owner_id, status, provider, model, history_start, started_at, ended_at, error_code)
    VALUES ('req-v9', 'chat', 'chat-v9', 'completed', 'openai', 'gpt', 0,
      '2026-01-02T00:00:00.000Z', '2026-01-02T00:01:00.000Z', NULL);
  INSERT INTO request_events (request_id, sequence, created_at, payload) VALUES
    ('req-v9', 1, '2026-01-02T00:00:00.000Z', '{"kind":"status","status":"active"}'),
    ('req-v9', 2, '2026-01-02T00:00:30.000Z', '{"kind":"text","part":"p1","text":"Kept text"}'),
    ('req-v9', 3, '2026-01-02T00:01:00.000Z', '{"kind":"status","status":"completed"}');
  INSERT INTO request_research (request_id, selected, attempts) VALUES ('req-v9', 0, 0);
  INSERT INTO attachments (id, session_id, name, state, byte_size, fingerprint, detected_type, request_id, message_sequence, preparation, parsed_fingerprint)
    VALUES ('att-11111111-1111-4111-8111-111111111111', 'chat-v9', 'notes.md', 'ready', 12,
      '${'a'.repeat(64)}', 'text/markdown', 'req-v9', 1, NULL, '${'b'.repeat(64)}');
  INSERT INTO sources (id, version, session_id, attachment_id, fingerprint, label)
    VALUES ('src-11111111-1111-4111-8111-111111111111', 1, 'chat-v9',
      'att-11111111-1111-4111-8111-111111111111', '${'a'.repeat(64)}', 'notes.md');
  INSERT INTO request_approvals (id, request_id, step_key, operation, target, reason, state)
    VALUES ('approval-v9', 'req-v9', '${'c'.repeat(64)}', 'read-file', 'C:/notes.md', 'Read notes', 'allowed');
  INSERT INTO source_reads (source_id, version, session_id, origin, label, fingerprint, line_count, kind, request_id)
    VALUES ('src-11111111-1111-4111-8111-111111111111', 1, 'chat-v9', 'notes.md', 'notes.md',
      '${'a'.repeat(64)}', 3, 'project-file', 'req-v9');
  INSERT INTO research_sources (id, request_id, session_id, payload)
    VALUES ('research-v9', 'req-v9', 'chat-v9',
      '{"sourceId":"research-v9","version":1,"kind":"research","provider":"tavily","query":"q","title":"T","url":"https://example.org","content":"C","partial":true,"fingerprint":"f","retrievedAt":"2026-01-02T00:00:00.000Z","location":{"kind":"research-result","start":0,"end":1}}');
  INSERT INTO runtime_bindings (owner_key, native_session_id, provider, model, context, last_request_id, updated_at)
    VALUES ('chat:chat-v9', 'ses-native-v9', 'openai', 'gpt', 'ctx-v9', 'req-v9', '2026-01-02T00:01:00.000Z');
  PRAGMA application_id = ${0x44414754};
  PRAGMA user_version = 9;
`

async function tempPath(t, name = 'sessions.sqlite') {
  const dir = await mkdtemp(join(tmpdir(), 'deckagent-schema-v10-'))
  t.after(() => rm(dir, { recursive: true, force: true }))
  return join(dir, name)
}

function schemaRows(path) {
  const db = new DatabaseSync(path)
  try {
    return db
      .prepare("SELECT type, name, sql FROM sqlite_master WHERE name NOT LIKE 'sqlite_%' ORDER BY type, name")
      .all()
      .map(row => ({
        type: String(row.type),
        name: String(row.name),
        sql: String(row.sql).replace(/\s+/g, ' ').trim(),
      }))
  } finally {
    db.close()
  }
}

test('a v9 database migrates to schema v10 with its rows intact, and a fresh database has the same schema', async t => {
  const upgradedPath = await tempPath(t)
  const seed = new DatabaseSync(upgradedPath)
  seed.exec(legacyV9)
  seed.close()

  const database = new ChatDatabase(upgradedPath)
  const store = new SqliteRunStore(database)
  try {
    const version = Number(database.db.prepare('PRAGMA user_version').get().user_version)
    assert.equal(version, 11)
    assert.equal(Number(database.db.prepare('PRAGMA application_id').get().application_id), 0x44414754)
    assert.equal(database.db.prepare('PRAGMA quick_check').get().quick_check, 'ok')
    assert.equal(database.db.prepare('PRAGMA foreign_key_check').get(), undefined)

    const session = database.db.prepare('SELECT * FROM sessions WHERE id = ?').get('chat-v9')
    assert.equal(session.provider, 'openai')
    assert.equal(session.model, 'gpt')
    assert.equal(session.workspace_id, 'default')
    assert.equal(session.runtime_id, null)
    assert.equal(session.reasoning_effort, null)
    assert.equal(session.removed_runtime_id, null)
    assert.equal(session.removed_reasoning_effort, null)
    assert.deepEqual(store.get('req-v9').owner, { kind: 'chat', id: 'chat-v9' })
    assert.equal(store.get('req-v9').status, 'completed')
    assert.equal(store.text('req-v9'), 'Kept text')
    assert.equal(
      database.db.prepare('SELECT COUNT(*) AS count FROM messages WHERE session_id = ?').get('chat-v9').count,
      1,
    )
    assert.equal(database.db.prepare('SELECT COUNT(*) AS count FROM request_events').get().count, 3)
    assert.equal(
      database.db.prepare('SELECT COUNT(*) AS count FROM request_approvals WHERE id = ?').get('approval-v9').count,
      1,
    )
    assert.equal(
      database.db
        .prepare('SELECT COUNT(*) AS count FROM attachments WHERE id = ?')
        .get('att-11111111-1111-4111-8111-111111111111').count,
      1,
    )
    assert.equal(database.db.prepare('SELECT COUNT(*) AS count FROM sources').get().count, 1)
    assert.equal(database.db.prepare('SELECT COUNT(*) AS count FROM source_reads').get().count, 1)
    assert.equal(database.db.prepare('SELECT COUNT(*) AS count FROM research_sources').get().count, 1)
    assert.equal(database.db.prepare('SELECT COUNT(*) AS count FROM request_research').get().count, 1)
    assert.deepEqual(store.binding('chat:chat-v9'), {
      ownerKey: 'chat:chat-v9',
      nativeSessionId: 'ses-native-v9',
      selection: { provider: 'openai', model: 'gpt' },
      context: 'ctx-v9',
      lastRequestId: 'req-v9',
    })

    const sessionColumns = database.db
      .prepare('PRAGMA table_info(sessions)')
      .all()
      .map(row => String(row.name))
    for (const column of ['runtime_id', 'reasoning_effort', 'removed_runtime_id', 'removed_reasoning_effort']) {
      assert.equal(sessionColumns.includes(column), true)
    }
    const requestColumns = database.db
      .prepare('PRAGMA table_info(requests)')
      .all()
      .map(row => String(row.name))
    for (const column of [
      'runtime_id',
      'reasoning_effort',
      'stop_reason',
      'error_detail',
      'model_calls',
      'input_tokens',
      'output_tokens',
      'context_window',
    ]) {
      assert.equal(requestColumns.includes(column), true)
    }
    const bindingColumns = database.db
      .prepare('PRAGMA table_info(runtime_bindings)')
      .all()
      .map(row => String(row.name))
    assert.equal(bindingColumns.includes('runtime_id'), true)
    assert.equal(bindingColumns.includes('reasoning_effort'), true)
  } finally {
    database.close()
  }

  const freshPath = await tempPath(t, 'fresh.sqlite')
  const freshDatabase = new ChatDatabase(freshPath)
  freshDatabase.close()
  assert.equal((await schemaRows(upgradedPath)).length, (await schemaRows(freshPath)).length)
  assert.deepEqual(schemaRows(upgradedPath), schemaRows(freshPath))

  const reopened = new ChatDatabase(upgradedPath)
  try {
    assert.equal(Number(reopened.db.prepare('PRAGMA user_version').get().user_version), 11)
  } finally {
    reopened.close()
  }
})

test('finish paused saves stop metadata and usage and releases the active slot for a new run', async t => {
  const database = new ChatDatabase(await tempPath(t))
  try {
    const store = new SqliteRunStore(database)
    const admitted = store.admit({
      requestId: 'req-1',
      owner,
      input: 'Hello',
      selection: { runtimeId: 'opencode', provider: 'fixture', model: 'model-a', reasoningEffort: 'high' },
    })
    assert.deepEqual(admitted.selection, {
      runtimeId: 'opencode',
      provider: 'fixture',
      model: 'model-a',
      reasoningEffort: 'high',
    })
    assert.equal(store.activeFor(owner), 'req-1')
    assert.equal(
      store.append('req-1', {
        kind: 'activity',
        id: 'model-1',
        label: 'Model response',
        type: 'model',
        status: 'running',
      }).status,
      'running',
    )

    const written = store.finish('req-1', 'paused', undefined, {
      stopReason: 'step-limit',
      usage: { modelCalls: 8, inputTokens: 1200, outputTokens: 400, contextWindow: 200000 },
    })
    assert.equal(written.at(-1).kind, 'status')
    assert.equal(written.at(-1).status, 'paused')
    assert.equal(written.at(-1).stopReason, 'step-limit')
    assert.equal(written.at(-1).errorCode, undefined)
    const settledActivity = written.find(event => event.kind === 'activity')
    assert.ok(settledActivity)
    assert.equal(
      settledActivity.status,
      'stopped',
      'A paused run settles its running activities as stopped, not failed',
    )

    const saved = store.get('req-1')
    assert.equal(saved.status, 'paused')
    assert.equal(saved.stopReason, 'step-limit')
    assert.equal(saved.errorCode, undefined)
    assert.deepEqual(saved.usage, { modelCalls: 8, inputTokens: 1200, outputTokens: 400, contextWindow: 200000 })
    assert.ok(saved.endedAt)
    assert.equal(store.activeFor(owner), undefined)

    const raw = database.db
      .prepare(
        'SELECT stop_reason, error_detail, model_calls, input_tokens, output_tokens, context_window FROM requests WHERE id = ?',
      )
      .get('req-1')
    assert.equal(raw.stop_reason, 'step-limit')
    assert.equal(raw.error_detail, null)
    assert.equal(raw.model_calls, 8)
    assert.equal(raw.input_tokens, 1200)
    assert.equal(raw.output_tokens, 400)
    assert.equal(raw.context_window, 200000)

    const next = store.admit({
      requestId: 'req-2',
      owner,
      input: 'Next',
      selection: { provider: 'fixture', model: 'model-a' },
    })
    assert.equal(next.status, 'active')
    assert.equal(store.activeFor(owner), 'req-2')

    const detail = { httpStatus: 429, errorType: 'rate_limit', stderrTail: 'tail', retryable: true }
    const failed = store.finish('req-2', 'failed', 'PROVIDER_RATE_LIMIT', { errorDetail: detail })
    assert.deepEqual(failed.at(-1).errorDetail, detail)
    assert.deepEqual(store.get('req-2').errorDetail, detail)
    assert.equal(store.get('req-2').errorCode, 'PROVIDER_RATE_LIMIT')
    assert.equal(
      database.db.prepare('SELECT error_detail FROM requests WHERE id = ?').get('req-2').error_detail,
      JSON.stringify(detail),
    )
  } finally {
    database.close()
  }
})

test('interruptActive uses the newest saved event time, or started_at when there is no event', async t => {
  const database = new ChatDatabase(await tempPath(t))
  try {
    const store = new SqliteRunStore(database)
    store.admit({ requestId: 'req-events', owner, input: 'Hello', selection: { provider: 'p', model: 'm' } })
    store.append('req-events', {
      kind: 'activity',
      id: 'model-1',
      label: 'Model response',
      type: 'model',
      status: 'running',
      startedAt: '2020-01-01T00:00:00.000Z',
    })
    store.append('req-events', { kind: 'text', part: 'p1', text: 'Half' })
    database.db
      .prepare('UPDATE request_events SET created_at = ? WHERE request_id = ? AND sequence = ?')
      .run('2020-01-01T00:00:00.000Z', 'req-events', 1)
    database.db
      .prepare('UPDATE request_events SET created_at = ? WHERE request_id = ? AND sequence = ?')
      .run('2020-01-01T00:00:03.000Z', 'req-events', 2)
    database.db
      .prepare('UPDATE request_events SET created_at = ? WHERE request_id = ? AND sequence = ?')
      .run('2020-01-01T00:00:05.000Z', 'req-events', 3)
    database.db.prepare('UPDATE requests SET started_at = ? WHERE id = ?').run('2020-01-01T00:00:00.000Z', 'req-events')

    database.db
      .prepare(
        `INSERT INTO requests (id, owner_kind, owner_id, status, provider, model, history_start, started_at)
         VALUES (?, ?, ?, 'active', ?, ?, 0, ?)`,
      )
      .run('req-empty', owner.kind, 'chat-empty', 'p', 'm', '2019-05-05T12:00:00.000Z')

    const before = new Date().toISOString()
    assert.equal(store.interruptActive(), 2)
    assert.equal(store.interruptActive(), 0)

    assert.equal(store.get('req-events').status, 'interrupted')
    assert.equal(store.get('req-events').errorCode, 'HOST_RESTARTED')
    assert.equal(store.get('req-events').endedAt, '2020-01-01T00:00:05.000Z')
    assert.notEqual(store.get('req-events').endedAt, before)
    const events = store.events('req-events')
    assert.equal(events.at(-1).kind, 'status')
    assert.equal(events.at(-1).status, 'interrupted')
    assert.equal(events.at(-1).timestamp, '2020-01-01T00:00:05.000Z')
    assert.equal(events.filter(event => event.kind === 'activity').at(-1).timestamp, '2020-01-01T00:00:05.000Z')

    assert.equal(store.get('req-empty').status, 'interrupted')
    assert.equal(store.get('req-empty').endedAt, '2019-05-05T12:00:00.000Z')
    assert.equal(store.events('req-empty').at(-1).timestamp, '2019-05-05T12:00:00.000Z')
    assert.equal(
      database.db.prepare("SELECT COUNT(*) AS count FROM requests WHERE status IN ('active','waiting_approval')").get()
        .count,
      0,
    )
  } finally {
    database.close()
  }
})

test('interruptActive cancels a pending approval with the saved event timestamp', async t => {
  const database = new ChatDatabase(await tempPath(t))
  try {
    const store = new SqliteRunStore(database)
    store.admit({ requestId: 'req-approval', owner, input: 'Read', selection: { provider: 'p', model: 'm' } })
    store.approvals.create('req-approval', {
      key: 'a'.repeat(64),
      operation: 'read-file',
      target: 'C:/notes.txt',
      reason: 'Read notes',
    })
    for (const [sequence, createdAt] of [
      [1, '2020-02-02T00:00:00.000Z'],
      [2, '2020-02-02T00:00:01.000Z'],
      [3, '2020-02-02T00:00:04.000Z'],
    ]) {
      database.db
        .prepare('UPDATE request_events SET created_at = ? WHERE request_id = ? AND sequence = ?')
        .run(createdAt, 'req-approval', sequence)
    }
    database.db
      .prepare('UPDATE requests SET started_at = ? WHERE id = ?')
      .run('2020-02-02T00:00:00.000Z', 'req-approval')

    assert.equal(store.interruptActive(), 1)
    const request = store.get('req-approval')
    assert.equal(request.status, 'interrupted')
    assert.equal(request.endedAt, '2020-02-02T00:00:04.000Z')
    const events = store.events('req-approval')
    assert.deepEqual(
      events.slice(-2).map(event => [event.kind, event.timestamp]),
      [
        ['approval', '2020-02-02T00:00:04.000Z'],
        ['status', '2020-02-02T00:00:04.000Z'],
      ],
    )
    assert.equal(events.at(-2).approval.state, 'cancelled')
  } finally {
    database.close()
  }
})

test('activities merges the earliest start, latest end and the latest defined details of one activity id', async t => {
  const database = new ChatDatabase(await tempPath(t))
  try {
    const store = new SqliteRunStore(database)
    store.admit({ requestId: 'req-1', owner, input: 'Hello', selection: { provider: 'p', model: 'm' } })
    store.append('req-1', {
      kind: 'activity',
      id: 'tool-1',
      label: 'read',
      type: 'tool',
      status: 'running',
      startedAt: '2026-01-01T00:00:01.000Z',
      summary: 'start',
      inputPreview: 'in-1',
      outputPreview: 'out-1',
      errorDetail: 'err-1',
    })
    store.append('req-1', {
      kind: 'activity',
      id: 'tool-1',
      label: 'read notes',
      type: 'tool',
      status: 'completed',
      startedAt: '2026-01-01T00:00:02.000Z',
      endedAt: '2026-01-01T00:00:05.000Z',
      summary: 'finish',
      outputPreview: 'out-2',
    })
    assert.deepEqual(store.activities(owner), [
      {
        requestId: 'req-1',
        sequence: 2,
        id: 'tool-1',
        label: 'read notes',
        type: 'tool',
        status: 'completed',
        startedAt: '2026-01-01T00:00:01.000Z',
        endedAt: '2026-01-01T00:00:05.000Z',
        summary: 'finish',
        inputPreview: 'in-1',
        outputPreview: 'out-2',
        errorDetail: 'err-1',
      },
    ])
  } finally {
    database.close()
  }
})

test('append rejects oversized activity previews and invalid usage events without saving them', async t => {
  const database = new ChatDatabase(await tempPath(t))
  try {
    const store = new SqliteRunStore(database)
    store.admit({ requestId: 'req-1', owner, input: 'Hello', selection: { provider: 'p', model: 'm' } })
    const before = store.events('req-1').length
    for (const event of [
      { kind: 'activity', id: 'a', label: 'read', type: 'tool', status: 'running', summary: 's'.repeat(201) },
      { kind: 'activity', id: 'a', label: 'read', type: 'tool', status: 'running', inputPreview: 'i'.repeat(2049) },
      { kind: 'activity', id: 'a', label: 'read', type: 'tool', status: 'running', outputPreview: 'o'.repeat(4097) },
      { kind: 'activity', id: 'a', label: 'read', type: 'tool', status: 'running', errorDetail: 'e'.repeat(4097) },
      { kind: 'usage', usage: { modelCalls: -1 } },
      { kind: 'usage', usage: { modelCalls: 1, inputTokens: -1 } },
      { kind: 'thinking', part: '', text: 'x' },
      { kind: 'notice', code: 'LOADED', detail: { value: 'v'.repeat(4097) } },
    ]) {
      assert.throws(
        () => store.append('req-1', event),
        error => error instanceof DatabaseError && error.code === 'REQUEST_EVENT',
      )
    }
    assert.equal(store.events('req-1').length, before)
    const boundary = store.append('req-1', {
      kind: 'activity',
      id: 'a',
      label: 'read',
      type: 'tool',
      status: 'running',
      inputPreview: 'i'.repeat(2048),
      outputPreview: 'o'.repeat(4096),
    })
    assert.equal(boundary.inputPreview.length, 2048)
    assert.equal(boundary.outputPreview.length, 4096)

    for (const meta of [{ stopReason: 'other' }, { usage: { modelCalls: -1 } }, { errorDetail: { httpStatus: 99 } }]) {
      assert.throws(
        () => store.finish('req-1', 'failed', undefined, meta),
        error => error instanceof DatabaseError && error.code === 'REQUEST_EVENT',
      )
    }
    assert.equal(store.get('req-1').status, 'active')
    assert.equal(store.activeFor(owner), 'req-1')
  } finally {
    database.close()
  }
})

test('runtime bindings, chat selections and last selection persist runtimeId and reasoningEffort', async t => {
  const database = new ChatDatabase(await tempPath(t))
  try {
    const chats = new SqliteChatStore(database)
    const store = new SqliteRunStore(database)
    const selection = { runtimeId: 'opencode', provider: 'openai', model: 'gpt-4o', reasoningEffort: 'medium' }
    const chat = await chats.create('default', selection)
    assert.deepEqual(chat.selection, selection)
    await chats.select(chat.sessionId, selection)
    store.admit({
      requestId: 'req-1',
      owner: { kind: 'chat', id: chat.sessionId },
      input: 'Hello',
      selection,
    })
    assert.deepEqual(store.get('req-1').selection, selection)
    store.finish('req-1', 'completed')
    store.bind({
      ownerKey: `chat:${chat.sessionId}`,
      nativeSessionId: 'ses-1',
      selection,
      context: 'ctx',
      lastRequestId: 'req-1',
    })
    assert.deepEqual(store.binding(`chat:${chat.sessionId}`).selection, selection)
    await chats.clearSelections('openai')
    const cleared = await chats.getInfo(chat.sessionId)
    assert.equal(cleared.selection, undefined)
    assert.deepEqual(cleared.removedSelection, selection)
  } finally {
    database.close()
  }

  const settingsDb = new SettingsDatabase(await tempPath(t, 'web.sqlite'))
  try {
    const settings = new SqliteSettingsStore(settingsDb.db)
    settings.rememberSelection({ provider: 'openai', model: 'gpt-4o' })
    assert.deepEqual(settings.readLastSelection(), { provider: 'openai', model: 'gpt-4o' })
    settings.rememberSelection({
      runtimeId: 'opencode',
      provider: 'openai',
      model: 'gpt-4o',
      reasoningEffort: 'xhigh',
    })
    assert.deepEqual(settings.readLastSelection(), {
      runtimeId: 'opencode',
      provider: 'openai',
      model: 'gpt-4o',
      reasoningEffort: 'xhigh',
    })
  } finally {
    settingsDb.close()
  }
})
