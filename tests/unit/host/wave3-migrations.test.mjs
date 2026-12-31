/**
 * Tests: Wave 3 SQLite migrations (`sessions.sqlite` v11 to v12, `workspaces.sqlite` v3 to v4,
 * `web.sqlite` v3 to v4), fresh schemas, and persisted event/research-source validation parity.
 * Environment: real `node:sqlite` databases in temporary directories; compiled Host modules; no HTTP or network.
 * Fault check: skipping a migration step, dropping the approval rebuild, omitting a table, or loosening
 * event/source validation makes the schema, preserved-row, constraint, or rejection assertions fail.
 * Run: `pnpm build && node --test tests/unit/host/wave3-migrations.test.mjs` or `pnpm test:unit`.
 * Expected values source: Wave 3 Task 01 contract and the explicit fixture rows below.
 */
import assert from 'node:assert/strict'
import { mkdtemp, rm } from 'node:fs/promises'
import { tmpdir } from 'node:os'
import { join } from 'node:path'
import { DatabaseSync } from 'node:sqlite'
import test from 'node:test'
import { ChatDatabase, SettingsDatabase } from '../../../apps/host/lib/types/db/index.js'
import { parseResearchSource, validateEvent } from '../../../apps/host/lib/types/db/request-validation.js'
import { SqliteWorkspaceStore } from '../../../apps/host/lib/types/modules/workspaces/index.js'

const legacyChatsV11 = `
  CREATE TABLE sessions (
    id TEXT PRIMARY KEY, created_at TEXT NOT NULL, updated_at TEXT NOT NULL,
    provider TEXT, model TEXT, workspace_id TEXT, removed_provider TEXT, removed_model TEXT,
    runtime_id TEXT, reasoning_effort TEXT, removed_runtime_id TEXT, removed_reasoning_effort TEXT,
    title TEXT, title_source TEXT CHECK (title_source IS NULL OR title_source IN ('auto','manual')),
    pinned_at TEXT, archived_at TEXT,
    CHECK ((provider IS NULL AND model IS NULL) OR (provider IS NOT NULL AND model IS NOT NULL))
  ) STRICT;
  CREATE TABLE messages (
    session_id TEXT NOT NULL REFERENCES sessions(id), sequence INTEGER NOT NULL CHECK (sequence > 0),
    payload TEXT NOT NULL, PRIMARY KEY (session_id, sequence)
  ) STRICT;
  CREATE INDEX sessions_workspace ON sessions(workspace_id);
  CREATE TABLE requests (
    id TEXT PRIMARY KEY, owner_kind TEXT NOT NULL, owner_id TEXT NOT NULL,
    status TEXT NOT NULL CHECK (status IN ('queued','active','waiting_approval','paused','completed','failed','stopped','interrupted')),
    provider TEXT NOT NULL, model TEXT NOT NULL, history_start INTEGER NOT NULL CHECK (history_start >= 0),
    started_at TEXT NOT NULL, ended_at TEXT, error_code TEXT,
    runtime_id TEXT, reasoning_effort TEXT, stop_reason TEXT, error_detail TEXT,
    model_calls INTEGER, input_tokens INTEGER, output_tokens INTEGER, context_window INTEGER,
    queue_order INTEGER, queued_payload TEXT
  ) STRICT;
  CREATE INDEX requests_owner ON requests(owner_kind, owner_id);
  CREATE UNIQUE INDEX requests_one_active ON requests(owner_kind, owner_id) WHERE status IN ('active','waiting_approval');
  CREATE INDEX requests_queued_owner ON requests(owner_kind, owner_id, queue_order) WHERE status = 'queued';
  CREATE TABLE request_events (
    request_id TEXT NOT NULL REFERENCES requests(id), sequence INTEGER NOT NULL CHECK (sequence > 0),
    created_at TEXT NOT NULL, payload TEXT NOT NULL, PRIMARY KEY (request_id, sequence)
  ) STRICT;
  CREATE TABLE runtime_bindings (
    owner_key TEXT PRIMARY KEY, native_session_id TEXT NOT NULL,
    provider TEXT NOT NULL, model TEXT NOT NULL, context TEXT NOT NULL, last_request_id TEXT NOT NULL,
    updated_at TEXT NOT NULL, runtime_id TEXT, reasoning_effort TEXT
  ) STRICT;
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
  CREATE TABLE drafts (
    session_id TEXT PRIMARY KEY REFERENCES sessions(id),
    text TEXT NOT NULL DEFAULT '',
    attachment_ids TEXT NOT NULL DEFAULT '[]',
    marked_regions TEXT,
    context_refs TEXT,
    public_research INTEGER NOT NULL DEFAULT 0 CHECK (public_research IN (0,1)),
    revision INTEGER NOT NULL DEFAULT 0 CHECK (revision >= 0),
    updated_at TEXT NOT NULL
  ) STRICT;
  CREATE VIRTUAL TABLE sessions_fts USING fts5(session_id UNINDEXED, title, tokenize='unicode61');
  CREATE VIRTUAL TABLE messages_fts USING fts5(session_id UNINDEXED, sequence UNINDEXED, content, tokenize='unicode61');
  INSERT INTO sessions (id, created_at, updated_at, workspace_id, title, title_source, pinned_at, archived_at)
    VALUES ('chat-v11', '2026-01-01T00:00:00.000Z', '2026-01-02T00:00:00.000Z', 'default', 'Legacy', 'manual', NULL, NULL);
  INSERT INTO messages (session_id, sequence, payload) VALUES ('chat-v11', 1, '{"role":"user","content":"Hello"}');
  INSERT INTO requests (id, owner_kind, owner_id, status, provider, model, history_start, started_at)
    VALUES ('req-v11', 'chat', 'chat-v11', 'completed', 'openai', 'gpt-4o', 0, '2026-01-02T00:00:00.000Z');
  INSERT INTO request_approvals (id, request_id, step_key, operation, target, reason, state)
    VALUES ('approval-v11', 'req-v11', '${'a'.repeat(64)}', 'read-file', 'C:/notes.md', 'Read notes', 'allowed');
  INSERT INTO request_research (request_id, selected, attempts) VALUES ('req-v11', 1, 1);
  INSERT INTO research_sources (id, request_id, session_id, payload)
    VALUES ('research-v11', 'req-v11', 'chat-v11',
      '{"sourceId":"research-v11","version":1,"kind":"research","provider":"tavily","query":"q","title":"T","url":"https://example.org","content":"C","partial":true,"fingerprint":"f","retrievedAt":"2026-01-02T00:00:00.000Z","location":{"kind":"research-result","start":0,"end":1}}');
  INSERT INTO drafts (session_id, text, updated_at) VALUES ('chat-v11', 'Saved draft', '2026-01-03T00:00:00.000Z');
  PRAGMA application_id = ${0x44414754};
  PRAGMA user_version = 11;
`

const legacyWorkspacesV3 = `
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
    topic TEXT NOT NULL, key TEXT NOT NULL, version INTEGER NOT NULL CHECK (version >= 0), PRIMARY KEY (topic, key)
  ) STRICT;
  INSERT INTO change_versions (topic, key, version) VALUES ('workspaces', 'host', 4);
  CREATE TABLE recent_folders (
    folder_key TEXT PRIMARY KEY, folder TEXT NOT NULL, name TEXT NOT NULL, last_used_at TEXT NOT NULL
  ) STRICT;
  INSERT INTO workspaces (id, name, folder, folder_key, dev, ino, is_default, created_at, removed_at) VALUES
    ('default', 'Default workspace', NULL, NULL, NULL, NULL, 1, '2026-01-01T00:00:00.000Z', NULL),
    ('workspace-alpha', 'Alpha', 'C:/Projects/Alpha', '${'d'.repeat(64)}', '11', '22', 0, '2026-01-02T00:00:00.000Z', NULL);
  INSERT INTO registry_state (key, value) VALUES ('selected', 'workspace-alpha');
  INSERT INTO recent_folders (folder_key, folder, name, last_used_at)
    VALUES ('recent-1', 'C:/Projects/Alpha', 'Alpha', '2026-01-03T00:00:00.000Z');
  PRAGMA application_id = ${0x44415753};
  PRAGMA user_version = 3;
`

const legacyWebV3 = `
  CREATE TABLE providers (id TEXT PRIMARY KEY, payload TEXT NOT NULL) STRICT;
  CREATE TABLE change_versions (
    topic TEXT NOT NULL, key TEXT NOT NULL, version INTEGER NOT NULL CHECK (version >= 0), PRIMARY KEY (topic, key)
  ) STRICT;
  INSERT INTO change_versions (topic, key, version) VALUES ('providers', 'host', 2);
  INSERT INTO change_versions (topic, key, version) VALUES ('preferences', 'host', 2);
  CREATE TABLE preferences (key TEXT PRIMARY KEY, value TEXT NOT NULL) STRICT;
  INSERT INTO providers (id, payload) VALUES ('openai', '{"id":"openai","displayName":"OpenAI"}');
  INSERT INTO preferences (key, value) VALUES ('theme', 'dark');
  PRAGMA application_id = 1145132866;
  PRAGMA user_version = 3;
`

async function tempDir(t, prefix) {
  const dir = await mkdtemp(join(tmpdir(), prefix))
  t.after(() => rm(dir, { recursive: true, force: true }))
  return dir
}

function columnNames(db, table) {
  return db
    .prepare(`PRAGMA table_info(${table})`)
    .all()
    .map(row => String(row.name))
}

function tableNames(db) {
  return db
    .prepare("SELECT name FROM sqlite_master WHERE type = 'table' AND name NOT LIKE 'sqlite_%' ORDER BY name")
    .all()
    .map(row => String(row.name))
}

test('fresh databases create sessions v12, workspaces v4, and web v4 with Wave 3 tables', async t => {
  const dir = await tempDir(t, 'deckagent-wave3-fresh-')

  const chat = new ChatDatabase(join(dir, 'sessions.sqlite'))
  try {
    assert.equal(Number(chat.db.prepare('PRAGMA user_version').get().user_version), 12)
    assert.equal(Number(chat.db.prepare('PRAGMA application_id').get().application_id), 0x44414754)
    assert.equal(chat.db.prepare('PRAGMA quick_check').get().quick_check, 'ok')
    assert.deepEqual(chat.db.prepare('PRAGMA foreign_key_check').all(), [])
    assert.deepEqual(columnNames(chat.db, 'sessions').slice(-1), ['permission_mode'])
    assert.deepEqual(columnNames(chat.db, 'drafts').slice(-2), ['mode', 'mcp_server_ids'])
    assert.deepEqual(columnNames(chat.db, 'request_approvals'), [
      'id',
      'request_id',
      'step_key',
      'operation',
      'target',
      'reason',
      'state',
      'metadata',
      'decision_scope',
      'guidance',
    ])
    assert.deepEqual(columnNames(chat.db, 'session_grants'), [
      'id',
      'session_id',
      'operation',
      'scope_key',
      'created_at',
    ])
    const approvalSql = String(
      chat.db.prepare("SELECT sql FROM sqlite_master WHERE type = 'table' AND name = 'request_approvals'").get().sql,
    )
    assert.match(approvalSql, /'mcp-tool-call'/)
    assert.match(approvalSql, /'web-fetch'/)
    assert.match(approvalSql, /'allow-workspace'/)
    assert.match(approvalSql, /'link-folder'/)
  } finally {
    chat.close()
  }

  const workspaces = new SqliteWorkspaceStore({
    path: join(dir, 'workspaces.sqlite'),
    home: dir,
    dataRoot: dir,
  })
  workspaces.close()
  const rawWorkspaces = new DatabaseSync(join(dir, 'workspaces.sqlite'))
  try {
    assert.equal(Number(rawWorkspaces.prepare('PRAGMA user_version').get().user_version), 4)
    assert.equal(rawWorkspaces.prepare('PRAGMA quick_check').get().quick_check, 'ok')
    assert.equal(tableNames(rawWorkspaces).includes('workspace_linked_folders'), true)
    assert.equal(tableNames(rawWorkspaces).includes('workspace_grants'), true)
    assert.deepEqual(columnNames(rawWorkspaces, 'workspace_linked_folders'), [
      'id',
      'workspace_id',
      'folder',
      'folder_key',
      'dev',
      'ino',
      'added_at',
    ])
    assert.deepEqual(columnNames(rawWorkspaces, 'workspace_grants'), [
      'id',
      'workspace_id',
      'operation',
      'scope_key',
      'created_at',
    ])
  } finally {
    rawWorkspaces.close()
  }

  const web = new SettingsDatabase(join(dir, 'web.sqlite'))
  try {
    assert.equal(Number(web.db.prepare('PRAGMA user_version').get().user_version), 4)
    assert.equal(web.db.prepare('PRAGMA quick_check').get().quick_check, 'ok')
    assert.equal(tableNames(web.db).includes('mcp_servers'), true)
    assert.equal(tableNames(web.db).includes('mcp_oauth_clients'), true)
    assert.deepEqual(
      { ...web.db.prepare("SELECT topic, key, version FROM change_versions WHERE topic = 'mcp'").get() },
      { topic: 'mcp', key: 'host', version: 0 },
    )
  } finally {
    web.close()
  }
})

test('a populated v11 sessions database migrates to v12 keeping rows, constraints, and indexes', async t => {
  const dir = await tempDir(t, 'deckagent-wave3-chats-')
  const path = join(dir, 'sessions.sqlite')
  const seed = new DatabaseSync(path)
  seed.exec(legacyChatsV11)
  seed.close()

  const database = new ChatDatabase(path)
  try {
    assert.equal(Number(database.db.prepare('PRAGMA user_version').get().user_version), 12)
    assert.equal(database.db.prepare('PRAGMA quick_check').get().quick_check, 'ok')
    assert.deepEqual(database.db.prepare('PRAGMA foreign_key_check').all(), [])
    assert.equal(database.db.prepare('SELECT COUNT(*) AS count FROM sessions').get().count, 1)
    assert.equal(database.db.prepare('SELECT COUNT(*) AS count FROM messages').get().count, 1)
    assert.equal(database.db.prepare('SELECT COUNT(*) AS count FROM request_approvals').get().count, 1)
    assert.equal(database.db.prepare('SELECT COUNT(*) AS count FROM research_sources').get().count, 1)
    assert.equal(database.db.prepare('SELECT COUNT(*) AS count FROM drafts').get().count, 1)

    const session = database.db
      .prepare('SELECT title, title_source, permission_mode FROM sessions WHERE id = ?')
      .get('chat-v11')
    assert.deepEqual({ ...session }, { title: 'Legacy', title_source: 'manual', permission_mode: 'ask' })
    assert.throws(() =>
      database.db.prepare("UPDATE sessions SET permission_mode = 'always' WHERE id = 'chat-v11'").run(),
    )

    const approval = database.db
      .prepare(
        'SELECT operation, target, reason, state, metadata, decision_scope, guidance FROM request_approvals WHERE id = ?',
      )
      .get('approval-v11')
    assert.deepEqual(
      { ...approval },
      {
        operation: 'read-file',
        target: 'C:/notes.md',
        reason: 'Read notes',
        state: 'allowed',
        metadata: null,
        decision_scope: null,
        guidance: null,
      },
    )
    database.db
      .prepare(
        `INSERT INTO request_approvals (id, request_id, step_key, operation, target, reason, state, metadata, decision_scope, guidance)
         VALUES (?, ?, ?, ?, ?, ?, 'allowed', ?, ?, ?)`,
      )
      .run(
        'approval-mcp',
        'req-v11',
        'b'.repeat(64),
        'mcp-tool-call',
        'notion/search',
        'Call MCP',
        '{"serverId":"notion","toolName":"search","readOnlyHint":true}',
        'allow-chat',
        'Use local files',
      )
    database.db
      .prepare(
        `INSERT INTO request_approvals (id, request_id, step_key, operation, target, reason, state)
         VALUES (?, ?, ?, 'web-fetch', ?, ?, 'cancelled')`,
      )
      .run('approval-fetch', 'req-v11', 'c'.repeat(64), 'https://example.com', 'Fetch page')
    assert.throws(() =>
      database.db
        .prepare(
          `INSERT INTO request_approvals (id, request_id, step_key, operation, target, reason, state)
           VALUES ('approval-bad', 'req-v11', ?, 'shell-command', 'x', 'x', 'allowed')`,
        )
        .run('d'.repeat(64)),
    )
    assert.throws(() =>
      database.db
        .prepare(
          `INSERT INTO request_approvals (id, request_id, step_key, operation, target, reason, state, decision_scope)
           VALUES ('approval-bad-scope', 'req-v11', ?, 'read-file', 'x', 'x', 'allowed', 'refuse')`,
        )
        .run('e'.repeat(64)),
    )

    database.db
      .prepare(
        `INSERT INTO request_approvals (id, request_id, step_key, operation, target, reason, state)
         VALUES ('approval-pending-1', 'req-v11', ?, 'read-file', 'C:/a.md', 'Read', 'pending')`,
      )
      .run('f'.repeat(64))
    assert.throws(() =>
      database.db
        .prepare(
          `INSERT INTO request_approvals (id, request_id, step_key, operation, target, reason, state)
           VALUES ('approval-pending-2', 'req-v11', ?, 'read-file', 'C:/b.md', 'Read', 'pending')`,
        )
        .run('1'.repeat(64)),
    )

    database.db
      .prepare(
        `INSERT INTO session_grants (id, session_id, operation, scope_key, created_at)
         VALUES ('grant-1', 'chat-v11', 'mcp-tool-call', 'mcp:notion:search', '2026-12-01T00:00:00.000Z')`,
      )
      .run()
    assert.throws(() =>
      database.db
        .prepare(
          `INSERT INTO session_grants (id, session_id, operation, scope_key, created_at)
           VALUES ('grant-2', 'chat-v11', 'mcp-tool-call', 'mcp:notion:search', '2026-12-01T00:00:00.000Z')`,
        )
        .run(),
    )
    assert.throws(() =>
      database.db
        .prepare(
          `INSERT INTO session_grants (id, session_id, operation, scope_key, created_at)
           VALUES ('grant-3', 'chat-missing', 'read-file', 'read-file:C:/', '2026-12-01T00:00:00.000Z')`,
        )
        .run(),
    )

    const draft = database.db
      .prepare('SELECT text, mode, mcp_server_ids FROM drafts WHERE session_id = ?')
      .get('chat-v11')
    assert.deepEqual({ ...draft }, { text: 'Saved draft', mode: null, mcp_server_ids: null })
    database.db
      .prepare(
        `INSERT INTO drafts (session_id, text, mode, mcp_server_ids, updated_at)
         VALUES ('chat-v11', 'Plan draft', 'plan', '["notion"]', '2026-12-02T00:00:00.000Z')
         ON CONFLICT(session_id) DO UPDATE SET text = excluded.text, mode = excluded.mode, mcp_server_ids = excluded.mcp_server_ids, updated_at = excluded.updated_at`,
      )
      .run()
    assert.deepEqual(
      { ...database.db.prepare("SELECT mode, mcp_server_ids FROM drafts WHERE session_id = 'chat-v11'").get() },
      { mode: 'plan', mcp_server_ids: '["notion"]' },
    )
    assert.throws(() => database.db.prepare("UPDATE drafts SET mode = 'unknown' WHERE session_id = 'chat-v11'").run())

    const indexes = Object.fromEntries(
      database.db
        .prepare("SELECT name, sql FROM sqlite_master WHERE type = 'index' AND tbl_name = 'request_approvals'")
        .all()
        .map(row => [String(row.name), String(row.sql)]),
    )
    assert.equal(
      indexes.approvals_one_pending,
      "CREATE UNIQUE INDEX approvals_one_pending ON request_approvals(request_id) WHERE state = 'pending'",
    )
    assert.equal(
      indexes.approvals_refused,
      'CREATE INDEX approvals_refused ON request_approvals(request_id, step_key, state)',
    )
  } finally {
    database.close()
  }

  const reopened = new ChatDatabase(path)
  try {
    assert.equal(Number(reopened.db.prepare('PRAGMA user_version').get().user_version), 12)
    assert.deepEqual(reopened.db.prepare('PRAGMA foreign_key_check').all(), [])
    assert.equal(reopened.db.prepare('SELECT COUNT(*) AS count FROM request_approvals').get().count, 4)
  } finally {
    reopened.close()
  }
})

test('a failing v11 to v12 migration rolls back every schema change and keeps the database at v11', async t => {
  const dir = await tempDir(t, 'deckagent-wave3-chats-fail-')
  const path = join(dir, 'sessions.sqlite')
  const seed = new DatabaseSync(path)
  seed.exec(legacyChatsV11)
  seed.exec('CREATE TABLE request_approvals_v12 (unexpected TEXT) STRICT;')
  seed.close()

  assert.throws(
    () => new ChatDatabase(path),
    error => error instanceof Error,
  )

  const check = new DatabaseSync(path)
  try {
    assert.equal(Number(check.prepare('PRAGMA user_version').get().user_version), 11)
    assert.equal(columnNames(check, 'sessions').includes('permission_mode'), false)
    assert.equal(
      check.prepare("SELECT COUNT(*) AS count FROM sqlite_master WHERE name = 'session_grants'").get().count,
      0,
    )
    assert.equal(columnNames(check, 'drafts').includes('mode'), false)
    assert.equal(columnNames(check, 'request_approvals').includes('metadata'), false)
    assert.equal(check.prepare('SELECT COUNT(*) AS count FROM request_approvals').get().count, 1)
    assert.deepEqual(check.prepare('PRAGMA foreign_key_check').all(), [])
  } finally {
    check.close()
  }
})

test('v3 workspaces and web databases migrate to v4 keeping data and adding Wave 3 tables', async t => {
  const dir = await tempDir(t, 'deckagent-wave3-upgrade-')

  const workspacePath = join(dir, 'workspaces.sqlite')
  const workspaceSeed = new DatabaseSync(workspacePath)
  workspaceSeed.exec(legacyWorkspacesV3)
  workspaceSeed.close()
  new SqliteWorkspaceStore({ path: workspacePath, home: dir, dataRoot: dir }).close()
  const workspaceDb = new DatabaseSync(workspacePath)
  try {
    assert.equal(Number(workspaceDb.prepare('PRAGMA user_version').get().user_version), 4)
    assert.equal(workspaceDb.prepare('PRAGMA quick_check').get().quick_check, 'ok')
    assert.equal(workspaceDb.prepare('SELECT COUNT(*) AS count FROM workspaces').get().count, 2)
    assert.equal(workspaceDb.prepare('SELECT COUNT(*) AS count FROM recent_folders').get().count, 1)
    assert.equal(
      workspaceDb.prepare("SELECT value FROM registry_state WHERE key = 'selected'").get().value,
      'workspace-alpha',
    )
    workspaceDb
      .prepare(
        `INSERT INTO workspace_linked_folders (id, workspace_id, folder, folder_key, dev, ino, added_at)
         VALUES ('linked-1', 'workspace-alpha', 'C:/Linked', ?, '33', '44', '2026-12-01T00:00:00.000Z')`,
      )
      .run('e'.repeat(64))
    assert.throws(() =>
      workspaceDb
        .prepare(
          `INSERT INTO workspace_linked_folders (id, workspace_id, folder, folder_key, dev, ino, added_at)
           VALUES ('linked-2', 'workspace-alpha', 'C:/Linked', ?, '33', '44', '2026-12-01T00:00:00.000Z')`,
        )
        .run('e'.repeat(64)),
    )
    workspaceDb
      .prepare(
        `INSERT INTO workspace_grants (id, workspace_id, operation, scope_key, created_at)
         VALUES ('grant-1', 'workspace-alpha', 'web-fetch', 'web-fetch:example.com', '2026-12-01T00:00:00.000Z')`,
      )
      .run()
    assert.throws(() =>
      workspaceDb
        .prepare(
          `INSERT INTO workspace_grants (id, workspace_id, operation, scope_key, created_at)
           VALUES ('grant-2', 'workspace-alpha', 'shell-command', 'x', '2026-12-01T00:00:00.000Z')`,
        )
        .run(),
    )
    assert.deepEqual(workspaceDb.prepare('PRAGMA foreign_key_check').all(), [])
  } finally {
    workspaceDb.close()
  }

  const webPath = join(dir, 'web.sqlite')
  const webSeed = new DatabaseSync(webPath)
  webSeed.exec(legacyWebV3)
  webSeed.close()
  const web = new SettingsDatabase(webPath)
  try {
    assert.equal(Number(web.db.prepare('PRAGMA user_version').get().user_version), 4)
    assert.equal(web.db.prepare('PRAGMA quick_check').get().quick_check, 'ok')
    assert.equal(
      web.db.prepare("SELECT payload FROM providers WHERE id = 'openai'").get().payload,
      '{"id":"openai","displayName":"OpenAI"}',
    )
    assert.equal(web.db.prepare("SELECT value FROM preferences WHERE key = 'theme'").get().value, 'dark')
    assert.deepEqual(
      { ...web.db.prepare("SELECT topic, key, version FROM change_versions WHERE topic = 'mcp'").get() },
      { topic: 'mcp', key: 'host', version: 0 },
    )
    web.db.prepare('INSERT INTO mcp_servers (id, payload) VALUES (\'notion\', \'{"id":"notion"}\')').run()
    web.db
      .prepare('INSERT INTO mcp_oauth_clients (cache_key, payload) VALUES (\'client-1\', \'{"clientId":"abc"}\')')
      .run()
    assert.equal(web.db.prepare('SELECT COUNT(*) AS count FROM mcp_servers').get().count, 1)
    assert.equal(web.db.prepare('SELECT COUNT(*) AS count FROM mcp_oauth_clients').get().count, 1)
  } finally {
    web.close()
  }
})

test('validateEvent accepts Wave 3 approval events and rejects unknown shapes and oversized guidance', () => {
  const baseApproval = {
    approvalId: 'approval-1',
    requestId: 'request-1',
    operation: 'mcp-tool-call',
    target: 'notion/search',
    reason: 'Call an MCP tool',
    state: 'pending',
  }
  const valid = [
    { kind: 'approval', approval: baseApproval },
    {
      kind: 'approval',
      approval: {
        ...baseApproval,
        state: 'allowed',
        metadata: { serverId: 'notion', toolName: 'search', readOnlyHint: true },
        decisionScope: 'allow-workspace',
      },
    },
    {
      kind: 'approval',
      approval: {
        ...baseApproval,
        operation: 'web-fetch',
        target: 'https://example.com/page',
        state: 'refused',
        metadata: { url: 'https://example.com/page', host: 'example.com', readOnlyHint: true },
        guidance: 'g'.repeat(500),
      },
    },
    { kind: 'approval', approval: { ...baseApproval, operation: 'read-file', state: 'cancelled' } },
  ]
  for (const event of valid) assert.doesNotThrow(() => validateEvent(event))

  for (const event of [
    { kind: 'approval', approval: { ...baseApproval, operation: 'shell-command' } },
    { kind: 'approval', approval: { ...baseApproval, extra: true } },
    { kind: 'approval', approval: { ...baseApproval, decisionScope: 'refuse' } },
    { kind: 'approval', approval: { ...baseApproval, guidance: 'g'.repeat(501) } },
    { kind: 'approval', approval: { ...baseApproval, metadata: { serverId: 'notion', extra: true } } },
    { kind: 'approval', approval: { ...baseApproval, metadata: { readOnlyHint: 'yes' } } },
  ]) {
    assert.throws(
      () => validateEvent(event),
      error => error.code === 'REQUEST_EVENT',
    )
  }
})

test('parseResearchSource accepts every Wave 3 provider and rejects unknown providers and extra keys', () => {
  for (const provider of ['tavily', 'brave', 'exa', 'searxng', 'web-fetch']) {
    const source = {
      sourceId: 'research-1',
      version: 1,
      kind: 'research',
      provider,
      query: 'q',
      title: 'T',
      url: 'https://example.org',
      content: 'C',
      partial: true,
      fingerprint: 'f',
      retrievedAt: '2026-12-01T00:00:00.000Z',
      location: { kind: 'research-result', start: 0, end: 1 },
    }
    assert.equal(parseResearchSource(JSON.stringify(source)).provider, provider)
  }

  const base = {
    sourceId: 'research-1',
    version: 1,
    kind: 'research',
    provider: 'brave',
    query: 'q',
    title: 'T',
    url: 'https://example.org',
    content: 'C',
    partial: true,
    fingerprint: 'f',
    retrievedAt: '2026-12-01T00:00:00.000Z',
    location: { kind: 'research-result', start: 0, end: 1 },
  }
  for (const source of [
    { ...base, provider: 'google' },
    { ...base, extra: true },
    { ...base, version: 2 },
    { ...base, partial: false },
  ]) {
    assert.throws(
      () => parseResearchSource(JSON.stringify(source)),
      error => error.code === 'SESSION_CORRUPT',
    )
  }
  assert.throws(
    () => parseResearchSource('{broken'),
    error => error.code === 'SESSION_CORRUPT',
  )
})
