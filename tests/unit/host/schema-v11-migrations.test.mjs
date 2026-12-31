/**
 * Tests: `sessions.sqlite` v10 to latest migration (chat metadata, queue columns, drafts, FTS5 backfill, Wave 3
 * approval/session-grant tables, preserved rows and foreign keys) and `workspaces.sqlite` v1/v2 to latest migration
 * (`recent_folders`, linked folders and grants).
 * Environment: real `node:sqlite` databases in temporary directories; no HTTP, CLI or filesystem outside the temp folder.
 * Fault check: skipping the requests rebuild, FTS backfill, transaction rollback or workspace migration makes these
 * assertions fail on version, table columns, preserved rows or search results.
 * Run: node --test tests/unit/host/schema-v11-migrations.test.mjs or `pnpm test:unit`.
 * Expected values source: Wave 2 Task 01 contract plus Wave 3 Task 01 schema extensions (schema v12 and workspaces v4).
 */
import assert from 'node:assert/strict'
import { mkdtemp, rm } from 'node:fs/promises'
import { tmpdir } from 'node:os'
import { join } from 'node:path'
import { DatabaseSync } from 'node:sqlite'
import test from 'node:test'
import { ChatDatabase } from '../../../apps/host/lib/types/db/index.js'
import { SqliteWorkspaceStore } from '../../../apps/host/lib/types/modules/workspaces/index.js'

const legacyV10 = `
  CREATE TABLE sessions (
          id TEXT PRIMARY KEY, created_at TEXT NOT NULL, updated_at TEXT NOT NULL,
          provider TEXT, model TEXT, workspace_id TEXT, removed_provider TEXT, removed_model TEXT, runtime_id TEXT, reasoning_effort TEXT, removed_runtime_id TEXT, removed_reasoning_effort TEXT,
          CHECK ((provider IS NULL AND model IS NULL) OR (provider IS NOT NULL AND model IS NOT NULL))
        ) STRICT;
  CREATE TABLE messages (
          session_id TEXT NOT NULL REFERENCES sessions(id), sequence INTEGER NOT NULL CHECK (sequence > 0),
          payload TEXT NOT NULL, PRIMARY KEY (session_id, sequence)
        ) STRICT;
  CREATE INDEX sessions_workspace ON sessions(workspace_id);
  CREATE TABLE requests (
    id TEXT PRIMARY KEY, owner_kind TEXT NOT NULL, owner_id TEXT NOT NULL,
    status TEXT NOT NULL CHECK (status IN ('active','waiting_approval','paused','completed','failed','stopped','interrupted')),
    provider TEXT NOT NULL, model TEXT NOT NULL, history_start INTEGER NOT NULL CHECK (history_start >= 0),
    started_at TEXT NOT NULL, ended_at TEXT, error_code TEXT,
    runtime_id TEXT, reasoning_effort TEXT, stop_reason TEXT, error_detail TEXT,
    model_calls INTEGER, input_tokens INTEGER, output_tokens INTEGER, context_window INTEGER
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
  , runtime_id TEXT, reasoning_effort TEXT) STRICT;
  CREATE TABLE attachments (
    id TEXT PRIMARY KEY, session_id TEXT NOT NULL REFERENCES sessions(id), name TEXT NOT NULL,
    state TEXT NOT NULL CHECK (state IN ('preparing','ready','rejected')),
    byte_size INTEGER NOT NULL DEFAULT 0 CHECK (byte_size >= 0), fingerprint TEXT,
    detected_type TEXT, rejection_code TEXT,
    request_id TEXT REFERENCES requests(id), message_sequence INTEGER, preparation TEXT, parsed_fingerprint TEXT,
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

  INSERT INTO sessions (id, created_at, updated_at, provider, model, workspace_id, removed_provider, removed_model, runtime_id, reasoning_effort, removed_runtime_id, removed_reasoning_effort)
    VALUES ('chat-v10', '2026-01-01T00:00:00.000Z', '2026-01-02T00:00:00.000Z', 'openai', 'gpt-4o', 'default', NULL, NULL, 'opencode', 'high', NULL, NULL);
  INSERT INTO sessions (id, created_at, updated_at, provider, model, workspace_id, removed_provider, removed_model, runtime_id, reasoning_effort, removed_runtime_id, removed_reasoning_effort)
    VALUES ('chat-v10-other', '2026-01-03T00:00:00.000Z', '2026-01-04T00:00:00.000Z', NULL, NULL, 'workspace-1', NULL, NULL, NULL, NULL, NULL, NULL);

  INSERT INTO messages (session_id, sequence, payload) VALUES
    ('chat-v10', 1, '{"role":"user","content":"Quarterly revenue report"}'),
    ('chat-v10', 2, '{"role":"assistant","content":"Revenue rose sharply"}'),
    ('chat-v10', 3, '{"role":"tool","content":"revenue tool output","toolCallId":"call-1","name":"read_source","isError":false}'),
    ('chat-v10-other', 1, '{"role":"user","content":"Other chat opening"}');

  INSERT INTO requests (id, owner_kind, owner_id, status, provider, model, history_start, started_at, ended_at, error_code, runtime_id, reasoning_effort, stop_reason, error_detail, model_calls, input_tokens, output_tokens, context_window) VALUES
    ('req-completed', 'chat', 'chat-v10', 'completed', 'openai', 'gpt-4o', 0, '2026-01-02T00:00:00.000Z', '2026-01-02T00:01:00.000Z', NULL, 'opencode', 'high', 'step-limit', '{"httpStatus":429,"retryable":true}', 8, 1200, 400, 200000),
    ('req-active', 'chat', 'chat-v10', 'active', 'openai', 'gpt-4o', 2, '2026-01-05T00:00:00.000Z', NULL, NULL, 'opencode', 'medium', NULL, NULL, NULL, NULL, NULL, NULL);
  INSERT INTO request_events (request_id, sequence, created_at, payload) VALUES
    ('req-completed', 1, '2026-01-02T00:00:00.000Z', '{"kind":"status","status":"active"}'),
    ('req-completed', 2, '2026-01-02T00:00:30.000Z', '{"kind":"text","part":"p1","text":"Kept text"}'),
    ('req-completed', 3, '2026-01-02T00:01:00.000Z', '{"kind":"status","status":"completed"}'),
    ('req-active', 1, '2026-01-05T00:00:00.000Z', '{"kind":"status","status":"active"}');

  INSERT INTO attachments (id, session_id, name, state, byte_size, fingerprint, detected_type, rejection_code, request_id, message_sequence, preparation, parsed_fingerprint)
    VALUES ('att-11111111-1111-4111-8111-111111111111', 'chat-v10', 'notes.md', 'ready', 12,
      '${'a'.repeat(64)}', 'text/markdown', NULL, 'req-completed', 1,
      '{"parserVersion":"w1-parser-v1","capabilities":["utf8-lines"],"completeness":"complete","omitted":[]}', '${'b'.repeat(64)}');
  INSERT INTO sources (id, version, session_id, attachment_id, fingerprint, label)
    VALUES ('src-11111111-1111-4111-8111-111111111111', 1, 'chat-v10',
      'att-11111111-1111-4111-8111-111111111111', '${'a'.repeat(64)}', 'notes.md');
  INSERT INTO request_approvals (id, request_id, step_key, operation, target, reason, state)
    VALUES ('approval-v10', 'req-completed', '${'c'.repeat(64)}', 'read-file', 'C:/notes.md', 'Read notes', 'allowed');
  INSERT INTO source_reads (source_id, version, session_id, origin, label, fingerprint, line_count, kind, request_id)
    VALUES ('src-11111111-1111-4111-8111-111111111111', 1, 'chat-v10', 'notes.md', 'notes.md',
      '${'a'.repeat(64)}', 3, 'project-file', 'req-completed');
  INSERT INTO request_research (request_id, selected, attempts) VALUES ('req-completed', 1, 1);
  INSERT INTO research_sources (id, request_id, session_id, payload)
    VALUES ('research-v10', 'req-completed', 'chat-v10',
      '{"sourceId":"research-v10","version":1,"kind":"research","provider":"tavily","query":"q","title":"T","url":"https://example.org","content":"C","partial":true,"fingerprint":"f","retrievedAt":"2026-01-02T00:00:00.000Z","location":{"kind":"research-result","start":0,"end":1}}');
  INSERT INTO runtime_bindings (owner_key, native_session_id, provider, model, context, last_request_id, updated_at, runtime_id, reasoning_effort)
    VALUES ('chat:chat-v10', 'ses-native-v10', 'openai', 'gpt-4o', 'ctx-v10', 'req-completed', '2026-01-02T00:01:00.000Z', 'opencode', 'high');

  PRAGMA application_id = ${0x44414754};
  PRAGMA user_version = 10;
`

const legacyWorkspacesV2 = `
  CREATE TABLE workspaces (
          id TEXT PRIMARY KEY, name TEXT NOT NULL, folder TEXT, folder_key TEXT, dev TEXT, ino TEXT,
          is_default INTEGER NOT NULL DEFAULT 0 CHECK (is_default IN (0, 1)),
          created_at TEXT NOT NULL, removed_at TEXT,
          CHECK ((folder IS NULL) = (folder_key IS NULL) AND (folder IS NULL) = (dev IS NULL) AND (folder IS NULL) = (ino IS NULL)),
          CHECK (is_default = 0 OR (folder IS NULL AND removed_at IS NULL))
        ) STRICT;
  CREATE INDEX workspace_identity ON workspaces(dev, ino) WHERE removed_at IS NULL;
  CREATE TABLE registry_state (key TEXT PRIMARY KEY, value TEXT NOT NULL) STRICT;
  CREATE TABLE change_versions (
    topic TEXT NOT NULL,
    key TEXT NOT NULL,
    version INTEGER NOT NULL CHECK (version >= 0),
    PRIMARY KEY (topic, key)
  ) STRICT;
  INSERT INTO change_versions (topic, key, version) VALUES ('workspaces', 'host', 4);
  INSERT INTO workspaces (id, name, folder, folder_key, dev, ino, is_default, created_at, removed_at) VALUES
    ('default', 'Default workspace', NULL, NULL, NULL, NULL, 1, '2026-01-01T00:00:00.000Z', NULL),
    ('workspace-alpha', 'Alpha', 'C:/Projects/Alpha', '${'d'.repeat(64)}', '11', '22', 0, '2026-01-02T00:00:00.000Z', NULL);
  INSERT INTO registry_state (key, value) VALUES ('selected', 'workspace-alpha');
  PRAGMA application_id = ${0x44415753};
  PRAGMA user_version = 2;
`

const legacyWorkspacesV1 = `
  CREATE TABLE workspaces (
          id TEXT PRIMARY KEY, name TEXT NOT NULL, folder TEXT, folder_key TEXT, dev TEXT, ino TEXT,
          is_default INTEGER NOT NULL DEFAULT 0 CHECK (is_default IN (0, 1)),
          created_at TEXT NOT NULL, removed_at TEXT,
          CHECK ((folder IS NULL) = (folder_key IS NULL) AND (folder IS NULL) = (dev IS NULL) AND (folder IS NULL) = (ino IS NULL)),
          CHECK (is_default = 0 OR (folder IS NULL AND removed_at IS NULL))
        ) STRICT;
  CREATE INDEX workspace_identity ON workspaces(dev, ino) WHERE removed_at IS NULL;
  CREATE TABLE registry_state (key TEXT PRIMARY KEY, value TEXT NOT NULL) STRICT;
  INSERT INTO workspaces (id, name, folder, folder_key, dev, ino, is_default, created_at, removed_at) VALUES
    ('default', 'Default workspace', NULL, NULL, NULL, NULL, 1, '2026-01-01T00:00:00.000Z', NULL);
  INSERT INTO registry_state (key, value) VALUES ('selected', 'default');
  PRAGMA application_id = ${0x44415753};
  PRAGMA user_version = 1;
`

async function tempDir(t, prefix) {
  const dir = await mkdtemp(join(tmpdir(), prefix))
  t.after(() => rm(dir, { recursive: true, force: true }))
  return dir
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

function columnNames(db, table) {
  return db
    .prepare(`PRAGMA table_info(${table})`)
    .all()
    .map(row => String(row.name))
}

test('a populated v10 chat database migrates to schema v12 and keeps every row and foreign key', async t => {
  const dir = await tempDir(t, 'deckagent-schema-v11-')
  const upgradedPath = join(dir, 'sessions.sqlite')
  const seed = new DatabaseSync(upgradedPath)
  seed.exec(legacyV10)
  seed.close()

  const database = new ChatDatabase(upgradedPath)
  try {
    assert.equal(Number(database.db.prepare('PRAGMA user_version').get().user_version), 12)
    assert.equal(Number(database.db.prepare('PRAGMA application_id').get().application_id), 0x44414754)
    assert.equal(database.db.prepare('PRAGMA quick_check').get().quick_check, 'ok')
    assert.equal(database.db.prepare('PRAGMA foreign_keys').get().foreign_keys, 1)
    assert.deepEqual(database.db.prepare('PRAGMA foreign_key_check').all(), [])

    assert.deepEqual(columnNames(database.db, 'sessions'), [
      'id',
      'created_at',
      'updated_at',
      'provider',
      'model',
      'workspace_id',
      'removed_provider',
      'removed_model',
      'runtime_id',
      'reasoning_effort',
      'removed_runtime_id',
      'removed_reasoning_effort',
      'title',
      'title_source',
      'pinned_at',
      'archived_at',
      'permission_mode',
    ])
    const requestColumns = columnNames(database.db, 'requests')
    for (const column of [
      'runtime_id',
      'reasoning_effort',
      'stop_reason',
      'error_detail',
      'model_calls',
      'input_tokens',
      'output_tokens',
      'context_window',
      'queue_order',
      'queued_payload',
    ]) {
      assert.equal(requestColumns.includes(column), true)
    }
    assert.deepEqual(columnNames(database.db, 'drafts'), [
      'session_id',
      'text',
      'attachment_ids',
      'marked_regions',
      'context_refs',
      'public_research',
      'revision',
      'updated_at',
      'mode',
      'mcp_server_ids',
    ])
    assert.match(
      String(database.db.prepare("SELECT sql FROM sqlite_master WHERE type = 'table' AND name = 'drafts'").get().sql),
      /STRICT/i,
    )

    const ft = database.db
      .prepare(
        "SELECT name, sql FROM sqlite_master WHERE type = 'table' AND name IN ('sessions_fts', 'messages_fts') ORDER BY name",
      )
      .all()
    assert.deepEqual(
      ft.map(row => String(row.name)),
      ['messages_fts', 'sessions_fts'],
    )
    assert.match(String(ft[0].sql), /fts5/i)
    assert.match(String(ft[0].sql), /unicode61/i)
    assert.match(String(ft[1].sql), /fts5/i)
    assert.match(String(ft[1].sql), /unicode61/i)

    assert.equal(database.db.prepare('SELECT COUNT(*) AS count FROM sessions').get().count, 2)
    assert.equal(database.db.prepare('SELECT COUNT(*) AS count FROM messages').get().count, 4)
    assert.equal(database.db.prepare('SELECT COUNT(*) AS count FROM requests').get().count, 2)
    assert.equal(database.db.prepare('SELECT COUNT(*) AS count FROM request_events').get().count, 4)
    assert.equal(database.db.prepare('SELECT COUNT(*) AS count FROM request_approvals').get().count, 1)
    assert.equal(database.db.prepare('SELECT COUNT(*) AS count FROM attachments').get().count, 1)
    assert.equal(database.db.prepare('SELECT COUNT(*) AS count FROM sources').get().count, 1)
    assert.equal(database.db.prepare('SELECT COUNT(*) AS count FROM source_reads').get().count, 1)
    assert.equal(database.db.prepare('SELECT COUNT(*) AS count FROM request_research').get().count, 1)
    assert.equal(database.db.prepare('SELECT COUNT(*) AS count FROM research_sources').get().count, 1)
    assert.equal(database.db.prepare('SELECT COUNT(*) AS count FROM runtime_bindings').get().count, 1)

    const session = database.db
      .prepare(
        'SELECT provider, model, workspace_id, runtime_id, reasoning_effort, title, title_source, pinned_at, archived_at FROM sessions WHERE id = ?',
      )
      .get('chat-v10')
    assert.deepEqual(
      { ...session },
      {
        provider: 'openai',
        model: 'gpt-4o',
        workspace_id: 'default',
        runtime_id: 'opencode',
        reasoning_effort: 'high',
        title: null,
        title_source: null,
        pinned_at: null,
        archived_at: null,
      },
    )
    database.db
      .prepare("UPDATE sessions SET title = ?, title_source = 'manual' WHERE id = ?")
      .run('Renamed chat', 'chat-v10-other')
    assert.equal(
      database.db.prepare('SELECT title_source FROM sessions WHERE id = ?').get('chat-v10-other').title_source,
      'manual',
    )
    assert.throws(() =>
      database.db.prepare("UPDATE sessions SET title_source = 'auto-other' WHERE id = ?").run('chat-v10-other'),
    )
    assert.deepEqual(
      {
        ...database.db
          .prepare('SELECT request_id, sequence, payload FROM request_events WHERE request_id = ? AND sequence = 2')
          .get('req-completed'),
      },
      {
        request_id: 'req-completed',
        sequence: 2,
        payload: '{"kind":"text","part":"p1","text":"Kept text"}',
      },
    )
    assert.deepEqual(
      { ...database.db.prepare('SELECT request_id, selected, attempts FROM request_research').get() },
      { request_id: 'req-completed', selected: 1, attempts: 1 },
    )
    assert.equal(
      database.db.prepare('SELECT payload FROM research_sources WHERE id = ?').get('research-v10').payload,
      '{"sourceId":"research-v10","version":1,"kind":"research","provider":"tavily","query":"q","title":"T","url":"https://example.org","content":"C","partial":true,"fingerprint":"f","retrievedAt":"2026-01-02T00:00:00.000Z","location":{"kind":"research-result","start":0,"end":1}}',
    )

    const request = database.db
      .prepare(
        'SELECT status, runtime_id, reasoning_effort, stop_reason, error_detail, model_calls, input_tokens, output_tokens, context_window, queue_order, queued_payload FROM requests WHERE id = ?',
      )
      .get('req-completed')
    assert.deepEqual(
      { ...request },
      {
        status: 'completed',
        runtime_id: 'opencode',
        reasoning_effort: 'high',
        stop_reason: 'step-limit',
        error_detail: '{"httpStatus":429,"retryable":true}',
        model_calls: 8,
        input_tokens: 1200,
        output_tokens: 400,
        context_window: 200000,
        queue_order: null,
        queued_payload: null,
      },
    )
    const active = database.db.prepare('SELECT status FROM requests WHERE id = ?').get('req-active')
    assert.equal(active.status, 'active')

    const attachment = database.db
      .prepare(
        'SELECT state, byte_size, detected_type, request_id, message_sequence, preparation, parsed_fingerprint FROM attachments WHERE id = ?',
      )
      .get('att-11111111-1111-4111-8111-111111111111')
    assert.equal(attachment.state, 'ready')
    assert.equal(attachment.byte_size, 12)
    assert.equal(attachment.request_id, 'req-completed')
    assert.equal(attachment.message_sequence, 1)
    assert.match(String(attachment.preparation), /w1-parser-v1/)
    assert.equal(attachment.parsed_fingerprint, 'b'.repeat(64))

    const binding = database.db
      .prepare(
        'SELECT native_session_id, runtime_id, reasoning_effort, context, last_request_id FROM runtime_bindings WHERE owner_key = ?',
      )
      .get('chat:chat-v10')
    assert.deepEqual(
      { ...binding },
      {
        native_session_id: 'ses-native-v10',
        runtime_id: 'opencode',
        reasoning_effort: 'high',
        context: 'ctx-v10',
        last_request_id: 'req-completed',
      },
    )
    assert.equal(
      database.db.prepare('SELECT version FROM change_versions WHERE topic = ? AND key = ?').get('chats', 'host')
        .version,
      7,
    )

    assert.equal(database.db.prepare('SELECT COUNT(*) AS count FROM sessions_fts').get().count, 2)
    assert.equal(database.db.prepare('SELECT COUNT(*) AS count FROM messages_fts').get().count, 3)
    assert.deepEqual(
      database.db
        .prepare(
          "SELECT session_id, sequence FROM messages_fts WHERE messages_fts MATCH 'revenue' ORDER BY session_id, sequence",
        )
        .all()
        .map(row => [String(row.session_id), Number(row.sequence)]),
      [
        ['chat-v10', 1],
        ['chat-v10', 2],
      ],
    )
    assert.deepEqual(
      database.db
        .prepare("SELECT session_id FROM messages_fts WHERE messages_fts MATCH 'sharply'")
        .all()
        .map(row => String(row.session_id)),
      ['chat-v10'],
    )
    assert.equal(
      database.db.prepare("SELECT COUNT(*) AS count FROM messages_fts WHERE messages_fts MATCH 'tool'").get().count,
      0,
    )
    assert.deepEqual(
      database.db
        .prepare("SELECT session_id FROM sessions_fts WHERE sessions_fts MATCH 'Quarterly'")
        .all()
        .map(row => String(row.session_id)),
      ['chat-v10'],
    )

    database.db
      .prepare("INSERT INTO drafts (session_id, updated_at) VALUES ('chat-v10', '2026-01-06T00:00:00.000Z')")
      .run()
    assert.deepEqual(
      { ...database.db.prepare("SELECT * FROM drafts WHERE session_id = 'chat-v10'").get() },
      {
        session_id: 'chat-v10',
        text: '',
        attachment_ids: '[]',
        marked_regions: null,
        context_refs: null,
        public_research: 0,
        revision: 0,
        updated_at: '2026-01-06T00:00:00.000Z',
        mode: null,
        mcp_server_ids: null,
      },
    )
    database.db
      .prepare(
        `INSERT INTO drafts (session_id, text, attachment_ids, marked_regions, context_refs, public_research, revision, updated_at)
         VALUES (?, ?, ?, ?, ?, 1, 2, ?)`,
      )
      .run(
        'chat-v10-other',
        'Draft body',
        '[]',
        null,
        '[{"kind":"workspace-file","path":"notes.md"}]',
        '2026-01-06T00:00:01.000Z',
      )
    assert.throws(() =>
      database.db
        .prepare("INSERT INTO drafts (session_id, public_research, updated_at) VALUES ('chat-missing', 0, 'x')")
        .run(),
    )
    assert.throws(() =>
      database.db.prepare("UPDATE drafts SET public_research = 2 WHERE session_id = 'chat-v10'").run(),
    )
    assert.throws(() => database.db.prepare("UPDATE drafts SET revision = -1 WHERE session_id = 'chat-v10'").run())

    database.db
      .prepare(
        `INSERT INTO requests (id, owner_kind, owner_id, status, provider, model, history_start, started_at, queue_order, queued_payload)
         VALUES ('req-queued', 'chat', 'chat-v10', 'queued', 'openai', 'gpt-4o', 2, '2026-01-05T00:00:01.000Z', 1, '{"input":"Later"}')`,
      )
      .run()
    database.db
      .prepare(
        `INSERT INTO requests (id, owner_kind, owner_id, status, provider, model, history_start, started_at, queue_order)
         VALUES ('req-queued-2', 'chat', 'chat-v10', 'queued', 'openai', 'gpt-4o', 2, '2026-01-05T00:00:02.000Z', -1)`,
      )
      .run()
    assert.deepEqual(
      database.db
        .prepare(
          "SELECT id FROM requests WHERE owner_kind = 'chat' AND owner_id = 'chat-v10' AND status IN ('active','waiting_approval')",
        )
        .all()
        .map(row => String(row.id)),
      ['req-active'],
    )
    assert.throws(() =>
      database.db
        .prepare(
          `INSERT INTO requests (id, owner_kind, owner_id, status, provider, model, history_start, started_at)
             VALUES ('req-second-active', 'chat', 'chat-v10', 'active', 'openai', 'gpt-4o', 2, '2026-01-05T00:00:03.000Z')`,
        )
        .run(),
    )
    assert.throws(() =>
      database.db
        .prepare(
          `INSERT INTO requests (id, owner_kind, owner_id, status, provider, model, history_start, started_at)
             VALUES ('req-second-waiting', 'chat', 'chat-v10', 'waiting_approval', 'openai', 'gpt-4o', 2, '2026-01-05T00:00:03.000Z')`,
        )
        .run(),
    )
    assert.throws(() =>
      database.db
        .prepare(
          `INSERT INTO requests (id, owner_kind, owner_id, status, provider, model, history_start, started_at)
             VALUES ('req-invalid-status', 'chat', 'chat-v10', 'unknown', 'openai', 'gpt-4o', 2, '2026-01-05T00:00:03.000Z')`,
        )
        .run(),
    )

    const indexes = Object.fromEntries(
      database.db
        .prepare("SELECT name, sql FROM sqlite_master WHERE type = 'index' AND tbl_name = 'requests'")
        .all()
        .map(row => [String(row.name), String(row.sql)]),
    )
    assert.equal('requests_one_active' in indexes, true)
    assert.equal('requests_queued_owner' in indexes, true)
    assert.equal(
      indexes.requests_one_active,
      "CREATE UNIQUE INDEX requests_one_active ON requests(owner_kind, owner_id) WHERE status IN ('active','waiting_approval')",
    )
    assert.equal(
      indexes.requests_queued_owner,
      "CREATE INDEX requests_queued_owner ON requests(owner_kind, owner_id, queue_order) WHERE status = 'queued'",
    )

    assert.throws(() =>
      database.db
        .prepare(
          `INSERT INTO attachments (id, session_id, name, state, byte_size, message_sequence)
             VALUES ('att-22222222-2222-4222-8222-222222222222', 'chat-missing', 'x.txt', 'ready', 1, NULL)`,
        )
        .run(),
    )
  } finally {
    database.close()
  }

  const reopened = new ChatDatabase(upgradedPath)
  try {
    assert.equal(Number(reopened.db.prepare('PRAGMA user_version').get().user_version), 12)
    assert.deepEqual(reopened.db.prepare('PRAGMA foreign_key_check').all(), [])
    assert.equal(reopened.db.prepare('SELECT COUNT(*) AS count FROM drafts').get().count, 2)
    assert.equal(reopened.db.prepare('SELECT COUNT(*) AS count FROM requests').get().count, 4)
    assert.equal(reopened.db.prepare('SELECT COUNT(*) AS count FROM sessions_fts').get().count, 2)
  } finally {
    reopened.close()
  }

  const freshPath = join(dir, 'fresh.sqlite')
  const fresh = new ChatDatabase(freshPath)
  fresh.close()
  assert.deepEqual(schemaRows(upgradedPath), schemaRows(freshPath))
})

test('a failing v10 to v11 migration rolls back every schema change and keeps the database at v10', async t => {
  const dir = await tempDir(t, 'deckagent-schema-v11-fail-')
  const path = join(dir, 'sessions.sqlite')
  const seed = new DatabaseSync(path)
  seed.exec(legacyV10)
  seed.exec('CREATE TABLE drafts (unexpected TEXT) STRICT;')
  seed.close()

  assert.throws(
    () => new ChatDatabase(path),
    error => error instanceof Error,
  )

  const check = new DatabaseSync(path)
  try {
    assert.equal(Number(check.prepare('PRAGMA user_version').get().user_version), 10)
    assert.equal(columnNames(check, 'sessions').includes('title'), false)
    assert.equal(columnNames(check, 'requests').includes('queue_order'), false)
    assert.equal(
      check.prepare("SELECT COUNT(*) AS count FROM sqlite_master WHERE name IN ('sessions_fts','messages_fts')").get()
        .count,
      0,
    )
    assert.equal(check.prepare('SELECT COUNT(*) AS count FROM requests').get().count, 2)
    assert.deepEqual(check.prepare('PRAGMA foreign_key_check').all(), [])
  } finally {
    check.close()
  }
})

test('a v2 workspaces database migrates to v4 with recent_folders and keeps existing data', async t => {
  const dir = await tempDir(t, 'deckagent-workspace-v3-')
  const path = join(dir, 'workspaces.sqlite')
  const seed = new DatabaseSync(path)
  seed.exec(legacyWorkspacesV2)
  seed.close()

  const open = () => new SqliteWorkspaceStore({ path, home: dir, dataRoot: dir })
  open().close()

  const raw = new DatabaseSync(path)
  try {
    assert.equal(Number(raw.prepare('PRAGMA user_version').get().user_version), 4)
    assert.equal(Number(raw.prepare('PRAGMA application_id').get().application_id), 0x44415753)
    assert.equal(raw.prepare('PRAGMA quick_check').get().quick_check, 'ok')
    assert.deepEqual(columnNames(raw, 'recent_folders'), ['folder_key', 'folder', 'name', 'last_used_at'])
    assert.deepEqual(
      raw
        .prepare('SELECT id, name, folder, is_default, removed_at FROM workspaces ORDER BY id')
        .all()
        .map(row => ({ ...row })),
      [
        {
          id: 'default',
          name: 'Default workspace',
          folder: null,
          is_default: 1,
          removed_at: null,
        },
        {
          id: 'workspace-alpha',
          name: 'Alpha',
          folder: 'C:/Projects/Alpha',
          is_default: 0,
          removed_at: null,
        },
      ],
    )
    assert.equal(raw.prepare("SELECT value FROM registry_state WHERE key = 'selected'").get().value, 'workspace-alpha')
    assert.equal(
      raw.prepare("SELECT version FROM change_versions WHERE topic = 'workspaces' AND key = 'host'").get().version,
      4,
    )
    assert.equal(raw.prepare('SELECT COUNT(*) AS count FROM recent_folders').get().count, 0)
    raw
      .prepare(
        "INSERT INTO recent_folders (folder_key, folder, name, last_used_at) VALUES ('key-1', 'C:/Projects/Alpha', 'Alpha', '2026-01-03T00:00:00.000Z')",
      )
      .run()
    assert.throws(() =>
      raw
        .prepare("INSERT INTO recent_folders (folder_key, folder, name) VALUES ('key-2', 'C:/Projects/Beta', 'Beta')")
        .run(),
    )
  } finally {
    raw.close()
  }

  open().close()
  const reopened = new DatabaseSync(path)
  try {
    assert.equal(Number(reopened.prepare('PRAGMA user_version').get().user_version), 4)
    assert.equal(reopened.prepare('SELECT COUNT(*) AS count FROM recent_folders').get().count, 1)
  } finally {
    reopened.close()
  }

  const freshPath = join(dir, 'fresh.sqlite')
  const fresh = new SqliteWorkspaceStore({ path: freshPath, home: dir, dataRoot: dir })
  fresh.close()
  assert.deepEqual(schemaRows(path), schemaRows(freshPath))
})

test('a v1 workspaces database migrates to v4 with change_versions and recent_folders', async t => {
  const dir = await tempDir(t, 'deckagent-workspace-v1-to-v3-')
  const path = join(dir, 'workspaces.sqlite')
  const seed = new DatabaseSync(path)
  seed.exec(legacyWorkspacesV1)
  seed.close()

  new SqliteWorkspaceStore({ path, home: dir, dataRoot: dir }).close()
  const raw = new DatabaseSync(path)
  try {
    assert.equal(Number(raw.prepare('PRAGMA user_version').get().user_version), 4)
    assert.deepEqual(columnNames(raw, 'recent_folders'), ['folder_key', 'folder', 'name', 'last_used_at'])
    assert.deepEqual(columnNames(raw, 'change_versions'), ['topic', 'key', 'version'])
    assert.equal(raw.prepare("SELECT value FROM registry_state WHERE key = 'selected'").get().value, 'default')
  } finally {
    raw.close()
  }
})
