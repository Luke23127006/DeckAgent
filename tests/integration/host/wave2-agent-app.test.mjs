/**
 * End-to-end Wave 2 Agent Chat App integration through real Local Host HTTP/SSE, real SQLite databases
 * (sessions v11, workspaces v3, web v3, decks v10), a generated fake OpenCode CLI and real temp folders.
 * Covers chat CRUD/FTS5/multi-store delete, persisted run queue FIFO + send-now, workspace file API with
 * D4 policy, concurrent Office uploads + SQLite draft restart survival + hybrid context injection, and
 * extended preferences, system info and redacted diagnostics export. No Host internals are mocked.
 * Run: `pnpm build && node --test --test-timeout=60000 tests/integration/host/wave2-agent-app.test.mjs`.
 * Expected values come from the Wave 2 Task 14 integration contract and locked README decisions.
 */
import assert from 'node:assert/strict'
import { createHash } from 'node:crypto'
import { existsSync, writeFileSync } from 'node:fs'
import { link, mkdir, mkdtemp, rm, symlink, writeFile } from 'node:fs/promises'
import { tmpdir } from 'node:os'
import { join } from 'node:path'
import { DatabaseSync } from 'node:sqlite'
import test from 'node:test'
import { ZipReader, Uint8ArrayReader, Uint8ArrayWriter } from '../../../apps/host/node_modules/@zip.js/zip.js/index.js'
import { brief } from '../../fixtures/deck/brief.mjs'
import { attachmentZip } from '../../fixtures/host/attachment-fixtures.mjs'
import { MemoryCredentials, finished, runs, startApp, waitFor } from '../../fixtures/host/host-helpers.mjs'

const PROVIDER_KEY = 'wave2-provider-secret-778899'
const TAVILY_KEY = 'wave2-tavily-secret-445566'

const providerAccess = {
  check: async () => {},
  catalog: async () => ['model-a'],
  catalogDescriptors: async () => [{ id: 'model-a' }],
  test: async () => ({ ok: true, kind: 'ok', latencyMs: 1, httpStatus: 200 }),
}

const fakeCliSource = `
import { appendFileSync, existsSync, mkdirSync, readFileSync, writeFileSync } from 'node:fs'
import { randomUUID } from 'node:crypto'
import { join } from 'node:path'

const [logFile, ...args] = process.argv.slice(2)
const key = process.env.DECKAGENT_PROVIDER_KEY
const content = process.env.OPENCODE_CONFIG_CONTENT ?? ''
const log = entry => appendFileSync(logFile, JSON.stringify({ pid: process.pid, ...entry }) + '\\n')
const out = value => process.stdout.write(JSON.stringify(value) + '\\n')
const sleep = ms => new Promise(resolve => setTimeout(resolve, ms))
let configPrompt = ''
try {
  const parsed = JSON.parse(content)
  if (typeof parsed?.agent?.deckagent?.prompt === 'string') configPrompt = parsed.agent.deckagent.prompt
} catch {
  configPrompt = ''
}

if (args[0] === '--version') {
  process.stdout.write('fake-1.0.0\\n')
  process.exit(0)
}

if (args[0] === 'debug' && args[1] === 'config') {
  const resolved = JSON.parse(
    content
      .replaceAll('{env:DECKAGENT_PROVIDER_KEY}', key ?? '')
      .replaceAll('{env:DECKAGENT_MCP_TOKEN}', process.env.DECKAGENT_MCP_TOKEN ?? ''),
  )
  if (resolved.mcp?.deckagent) resolved.mcp.deckagent.headers.Authorization = '***'
  process.stdout.write(JSON.stringify(resolved, null, 2))
  process.exit(0)
}

if (args[0] !== 'run') process.exit(64)

let prompt = ''
for await (const chunk of process.stdin) prompt += chunk
const marker = prompt.includes("The user's new request:\\n")
  ? prompt.slice(prompt.lastIndexOf("The user's new request:\\n"))
  : prompt
const has = name => marker.includes('[' + name + ']')
const sessionIndex = args.indexOf('--session')
const resume = sessionIndex >= 0 ? args[sessionIndex + 1] : undefined
const storeDir = process.env.XDG_DATA_HOME ?? '.'
mkdirSync(storeDir, { recursive: true })
const store = join(storeDir, 'wave2-fake-sessions.json')
const sessions = existsSync(store) ? JSON.parse(readFileSync(store, 'utf8')) : {}
if (resume && !sessions[resume]) {
  process.stderr.write('Error: Session not found\\n')
  process.exit(1)
}
const sessionID = resume ?? 'ses_' + randomUUID().replaceAll('-', '')
sessions[sessionID] = (sessions[sessionID] ?? 0) + 1
writeFileSync(store, JSON.stringify(sessions))
log({ command: 'run', resume: resume ?? null, sessionID, prompt, configPrompt })

let messageID = 'msg_wave2_' + sessions[sessionID] + '_1'
const event = (type, part = {}) =>
  out({ type, timestamp: Date.now(), sessionID, ...(part ? { part: { messageID, sessionID, ...part } } : {}) })
const lastLine = marker.split('\\n').at(-1)?.slice(0, 200) ?? ''
const finish = text => {
  event('step_start', { id: 'prt_step', type: 'step-start' })
  event('text', { id: 'prt_text', type: 'text', text })
  event('step_finish', {
    id: 'prt_finish',
    type: 'step-finish',
    reason: 'stop',
    tokens: { input: 10, output: 5 },
  })
}

if (has('hold')) {
  event('step_start', { id: 'prt_step', type: 'step-start' })
  event('text', { id: 'prt_partial', type: 'text', text: 'Working [hold]' })
  const release = logFile + '.release'
  const deadline = Date.now() + 60000
  while (!existsSync(release) && Date.now() < deadline) await sleep(25)
  event('text', { id: 'prt_final', type: 'text', text: 'Finished ' + sessions[sessionID] + ': ' + lastLine })
  event('step_finish', {
    id: 'prt_finish',
    type: 'step-finish',
    reason: 'stop',
    tokens: { input: 10, output: 5 },
  })
  process.exit(0)
}

finish('Echo ' + sessions[sessionID] + ': ' + lastLine)
process.exit(0)
`

async function startWave(t, extra = {}) {
  const dir = await mkdtemp(join(tmpdir(), 'deckagent-wave2-app-'))
  const fakeCli = join(dir, 'wave2-fake-opencode.mjs')
  writeFileSync(fakeCli, fakeCliSource)
  const log = join(dir, 'fake-opencode.log')
  const credentials = extra.credentials ?? new MemoryCredentials()
  const options = extra.options ?? { providerAccess }
  const start = () =>
    startApp(dir, {
      credentials,
      openCode: { launcherArgs: [fakeCli, log] },
      options,
    })
  let current = await start()
  t.after(async () => {
    await current.app.close()
    await rm(dir, { recursive: true, force: true, maxRetries: 20, retryDelay: 100 })
  })
  return {
    dir,
    log,
    credentials,
    get f() {
      return current
    },
    restart: async () => {
      await current.app.close()
      current = await start()
      return current
    },
  }
}

async function configureProvider(f, key = PROVIDER_KEY) {
  const settings = await f.call('settings')
  assert.equal(settings.status, 200, JSON.stringify(settings.data))
  const saved = await f.call('providers/fixture', 'PUT', {
    displayName: 'Fixture',
    protocol: 'chat-completions',
    baseUrl: 'http://127.0.0.1:9/v1',
    key,
    models: ['model-a'],
    new: true,
    expectedVersion: settings.data.providersVersion,
  })
  assert.equal(saved.status, 200, JSON.stringify(saved.data))
}

async function createChat(f) {
  const created = await f.call('sessions', 'POST', {
    selection: { provider: 'fixture', model: 'model-a' },
  })
  assert.equal(created.status, 201, JSON.stringify(created.data))
  return created.data.sessionId
}

async function addWorkspace(f, folder) {
  const listed = await f.call('workspaces')
  assert.equal(listed.status, 200, JSON.stringify(listed.data))
  const added = await f.call('workspaces', 'POST', { folder, expectedVersion: listed.data.version })
  assert.equal(added.status, 200, JSON.stringify(added.data))
  return added.data
}

async function upload(app, sessionId, name, bytes) {
  const form = new FormData()
  form.append('file', new Blob([bytes]), name)
  const response = await fetch(`${app.origin}/api/sessions/${sessionId}/attachments`, {
    method: 'POST',
    headers: { authorization: `Bearer ${app.token}` },
    body: form,
  })
  return { status: response.status, data: await response.json().catch(() => undefined) }
}

async function waitReady(f, sessionId, attachmentId) {
  await waitFor(async () => {
    const response = await f.call(`sessions/${sessionId}/attachments/${attachmentId}`)
    return response.data?.state === 'ready'
  }, 15000)
}

function escapeXml(value) {
  return String(value).replace(/&/g, '&amp;').replace(/</g, '&lt;').replace(/>/g, '&gt;').replace(/"/g, '&quot;')
}

function xlsxArchive(sheetName, cellValue) {
  return attachmentZip([
    {
      name: '[Content_Types].xml',
      bytes:
        '<Types><Override PartName="/xl/workbook.xml" ContentType="application/vnd.openxmlformats-officedocument.spreadsheetml.sheet.main+xml"/></Types>',
    },
    {
      name: 'xl/workbook.xml',
      bytes: `<workbook><sheets><sheet name="${escapeXml(sheetName)}" sheetId="1" r:id="rId1"/></sheets></workbook>`,
    },
    {
      name: 'xl/_rels/workbook.xml.rels',
      bytes:
        '<Relationships><Relationship Id="rId1" Type="http://schemas.openxmlformats.org/officeDocument/2006/relationships/worksheet" Target="worksheets/sheet1.xml"/></Relationships>',
    },
    {
      name: 'xl/worksheets/sheet1.xml',
      bytes: `<worksheet><sheetData><row r="1"><c r="A1" t="inlineStr"><is><t>${escapeXml(cellValue)}</t></is></c></row></sheetData></worksheet>`,
    },
  ])
}

function pptxArchive(noteText) {
  return attachmentZip([
    {
      name: '[Content_Types].xml',
      bytes:
        '<Types><Override PartName="/ppt/presentation.xml" ContentType="application/vnd.openxmlformats-officedocument.presentationml.presentation.main+xml"/></Types>',
    },
    {
      name: 'ppt/presentation.xml',
      bytes: '<p:presentation><p:sldIdLst><p:sldId r:id="rId1"/></p:sldIdLst></p:presentation>',
    },
    {
      name: 'ppt/_rels/presentation.xml.rels',
      bytes:
        '<Relationships><Relationship Id="rId1" Type="http://schemas.openxmlformats.org/officeDocument/2006/relationships/slide" Target="slides/slide1.xml"/></Relationships>',
    },
    {
      name: 'ppt/slides/slide1.xml',
      bytes: '<p:sld><a:p><a:r><a:t>Slide body</a:t></a:r></a:p></p:sld>',
    },
    {
      name: 'ppt/slides/_rels/slide1.xml.rels',
      bytes:
        '<Relationships><Relationship Id="rId2" Type="http://schemas.openxmlformats.org/officeDocument/2006/relationships/notesSlide" Target="../notesSlides/notesSlide1.xml"/></Relationships>',
    },
    {
      name: 'ppt/notesSlides/notesSlide1.xml',
      bytes: `<p:notes><a:p><a:r><a:t>${escapeXml(noteText)}</a:t></a:r></a:p></p:notes>`,
    },
  ])
}

function readDatabase(path) {
  const db = new DatabaseSync(path)
  return db
}

function count(db, sql, ...params) {
  return Number(db.prepare(sql).get(...params)?.count ?? 0)
}

async function readZipEntries(bytes) {
  const reader = new ZipReader(new Uint8ArrayReader(bytes), { useWebWorkers: false })
  const entries = new Map()
  try {
    for await (const entry of reader.getEntriesGenerator()) {
      if (entry.directory) continue
      entries.set(entry.filename, Buffer.from(await entry.getData(new Uint8ArrayWriter())))
    }
  } finally {
    await reader.close()
  }
  return entries
}

test('chat auto-title, PATCH metadata, FTS5 search and multi-store DELETE cleanup work over HTTP', {
  timeout: 90000,
}, async t => {
  const w = await startWave(t)
  const f = w.f
  await configureProvider(f)
  const sessionId = await createChat(f)

  const prompt = '# Quarterly **launch** plan markerword https://example.com/x'
  const accepted = await f.client.send({ sessionId, input: prompt })
  assert.equal(accepted.status, 'active')
  const events = await finished(f.client, accepted.requestId)
  assert.deepEqual([events.at(-1).kind, events.at(-1).status], ['status', 'completed'])

  let chat = (await f.call('sessions')).data.find(item => item.sessionId === sessionId)
  assert.equal(chat.title, 'Quarterly launch plan markerword')
  assert.equal(chat.titleSource, 'auto')
  assert.equal(chat.messageCount, 2)

  const renamed = await f.call(`sessions/${sessionId}`, 'PATCH', { title: 'Manual Renamed Alpha' })
  assert.equal(renamed.status, 200, JSON.stringify(renamed.data))
  assert.equal(renamed.data.title, 'Manual Renamed Alpha')
  assert.equal(renamed.data.titleSource, 'manual')
  const pinned = await f.call(`sessions/${sessionId}`, 'PATCH', { pinned: true })
  assert.equal(pinned.status, 200, JSON.stringify(pinned.data))
  assert.equal(typeof pinned.data.pinnedAt, 'string')

  const titleSearch = await f.call('sessions/search', 'POST', { words: 'Renamed' })
  assert.equal(titleSearch.status, 200, JSON.stringify(titleSearch.data))
  assert.equal(titleSearch.data.total >= 1, true)
  const titleMatch = titleSearch.data.matches.find(match => match.sessionId === sessionId)
  assert.ok(titleMatch)
  assert.equal(titleMatch.title, 'Manual Renamed Alpha')
  assert.ok(titleMatch.snippets.some(snippet => snippet.text.includes('Manual Renamed Alpha')))
  const messageSearch = await f.call('sessions/search', 'POST', { words: 'markerword' })
  const messageMatch = messageSearch.data.matches.find(match => match.sessionId === sessionId)
  assert.ok(messageMatch)
  assert.ok(messageMatch.snippets.some(snippet => snippet.text.includes('markerword')))

  const archived = await f.call(`sessions/${sessionId}`, 'PATCH', { archived: true })
  assert.equal(archived.status, 200, JSON.stringify(archived.data))
  assert.equal(typeof archived.data.archivedAt, 'string')
  assert.deepEqual((await f.call('sessions/search', 'POST', { words: 'Renamed' })).data, { matches: [], total: 0 })
  const withArchived = await f.call('sessions/search', 'POST', { words: 'Renamed', includeArchived: true })
  assert.ok(withArchived.data.matches.some(match => match.sessionId === sessionId))

  const project = join(w.dir, 'move-target')
  await mkdir(project, { recursive: true })
  const added = await addWorkspace(f, project)
  const targetWorkspaceId = added.selectedId
  assert.notEqual(targetWorkspaceId, 'default')
  const moved = await f.call(`sessions/${sessionId}`, 'PATCH', { workspaceId: targetWorkspaceId })
  assert.equal(moved.status, 200, JSON.stringify(moved.data))
  assert.equal(moved.data.workspaceId, targetWorkspaceId)

  const uploaded = await upload(f.app, sessionId, 'cleanup.txt', Buffer.from('cleanup attachment'))
  assert.equal(uploaded.status, 202, JSON.stringify(uploaded.data))
  const attachmentId = uploaded.data.attachment.attachmentId
  await waitReady(f, sessionId, attachmentId)
  const activeInput = 'Active run before delete [hold]'
  const savedDraft = await f.call(`sessions/${sessionId}/draft`, 'PUT', {
    text: activeInput,
    expectedRevision: uploaded.data.draft.revision,
  })
  assert.equal(savedDraft.status, 200, JSON.stringify(savedDraft.data))

  const savedBrief = await f.call(`sessions/${sessionId}/brief`, 'PUT', {
    expectedVersion: 0,
    draft: brief(),
  })
  assert.equal(savedBrief.status, 200, JSON.stringify(savedBrief.data))

  const active = await f.client.send({
    sessionId,
    input: activeInput,
    attachmentIds: [attachmentId],
    draftRevision: savedDraft.data.revision,
  })
  await waitFor(async () => (await f.call(`requests/${active.requestId}`)).data.text.includes('Working [hold]'))
  const dataDir = f.app.dataDir
  const runtimeRoot = join(dataDir, 'files', 'runtime', 'opencode')
  const ownerHash = createHash('sha256').update(`chat:${sessionId}`).digest('hex').slice(0, 32)
  const ownerFolder = join(runtimeRoot, 'chats', ownerHash)
  const sharedFolder = join(runtimeRoot, 'shared')
  await mkdir(sharedFolder, { recursive: true })
  await writeFile(join(sharedFolder, 'keep.txt'), 'shared runtime data')
  await waitFor(() => existsSync(ownerFolder))

  const binPath = join(dataDir, 'files', 'attachments', `${attachmentId}.bin`)
  const parsedPath = join(dataDir, 'files', 'attachments', `${attachmentId}.parsed`)
  assert.equal(existsSync(binPath), true)
  assert.equal(existsSync(parsedPath), true)

  const sessionsPath = join(dataDir, 'db', 'sessions.sqlite')
  const decksPath = join(dataDir, 'db', 'decks.sqlite')
  const beforeSessions = readDatabase(sessionsPath)
  try {
    assert.equal(Number(beforeSessions.prepare('PRAGMA user_version').get().user_version), 12)
    assert.equal(count(beforeSessions, 'SELECT COUNT(*) AS count FROM sessions WHERE id = ?', sessionId), 1)
    assert.equal(
      count(
        beforeSessions,
        'SELECT COUNT(*) AS count FROM requests WHERE owner_kind = ? AND owner_id = ?',
        'chat',
        sessionId,
      ),
      2,
    )
  } finally {
    beforeSessions.close()
  }
  const beforeDecks = readDatabase(decksPath)
  try {
    assert.equal(Number(beforeDecks.prepare('PRAGMA user_version').get().user_version), 10)
    assert.equal(count(beforeDecks, 'SELECT COUNT(*) AS count FROM brief_heads WHERE session_id = ?', sessionId), 1)
  } finally {
    beforeDecks.close()
  }

  const startedDelete = Date.now()
  const deleted = await f.call(`sessions/${sessionId}`, 'DELETE')
  assert.equal(deleted.status, 200, JSON.stringify(deleted.data))
  assert.deepEqual(deleted.data, { deleted: true, sessionId })
  assert.ok(Date.now() - startedDelete < 6000, 'DELETE must stop the active run and finish promptly')

  const gone = await f.call(`sessions/${sessionId}/history`)
  assert.deepEqual([gone.status, gone.data.error.code], [404, 'SESSION_NOT_FOUND'])

  const afterSessions = readDatabase(sessionsPath)
  try {
    assert.equal(count(afterSessions, 'SELECT COUNT(*) AS count FROM sessions WHERE id = ?', sessionId), 0)
    assert.equal(count(afterSessions, 'SELECT COUNT(*) AS count FROM messages WHERE session_id = ?', sessionId), 0)
    assert.equal(
      count(
        afterSessions,
        'SELECT COUNT(*) AS count FROM requests WHERE owner_kind = ? AND owner_id = ?',
        'chat',
        sessionId,
      ),
      0,
    )
    assert.equal(
      count(afterSessions, 'SELECT COUNT(*) AS count FROM request_events WHERE request_id = ?', active.requestId),
      0,
    )
    assert.equal(count(afterSessions, 'SELECT COUNT(*) AS count FROM attachments WHERE session_id = ?', sessionId), 0)
    assert.equal(count(afterSessions, 'SELECT COUNT(*) AS count FROM drafts WHERE session_id = ?', sessionId), 0)
    assert.equal(
      count(afterSessions, 'SELECT COUNT(*) AS count FROM runtime_bindings WHERE owner_key = ?', `chat:${sessionId}`),
      0,
    )
    assert.equal(count(afterSessions, 'SELECT COUNT(*) AS count FROM sessions_fts WHERE session_id = ?', sessionId), 0)
    assert.equal(count(afterSessions, 'SELECT COUNT(*) AS count FROM messages_fts WHERE session_id = ?', sessionId), 0)
    assert.deepEqual(afterSessions.prepare('PRAGMA foreign_key_check').all(), [])
  } finally {
    afterSessions.close()
  }

  const afterDecks = readDatabase(decksPath)
  try {
    const tables = afterDecks
      .prepare("SELECT name FROM sqlite_master WHERE type = 'table' AND name NOT LIKE 'sqlite_%'")
      .all()
      .map(row => String(row.name))
    for (const table of tables) {
      const columns = afterDecks
        .prepare(`PRAGMA table_info(${table})`)
        .all()
        .map(row => String(row.name))
      if (columns.includes('session_id'))
        assert.equal(
          count(afterDecks, `SELECT COUNT(*) AS count FROM ${table} WHERE session_id = ?`, sessionId),
          0,
          `decks.sqlite table ${table} kept rows of the deleted chat`,
        )
    }
    assert.deepEqual(afterDecks.prepare('PRAGMA foreign_key_check').all(), [])
  } finally {
    afterDecks.close()
  }

  assert.equal(existsSync(binPath), false)
  assert.equal(existsSync(parsedPath), false)
  assert.equal(existsSync(ownerFolder), false)
  assert.equal(existsSync(join(sharedFolder, 'keep.txt')), true)
})

test('run queue enqueues, edits, reorders and auto-drains FIFO, while send-now preempts the active run', {
  timeout: 90000,
}, async t => {
  const w = await startWave(t)
  const f = w.f
  const releaseFile = `${w.log}.release`
  await configureProvider(f)
  const sessionId = await createChat(f)

  const active = await f.client.send({ sessionId, input: 'Active turn [hold]' })
  await waitFor(async () => (await f.call(`requests/${active.requestId}`)).data.text.includes('Working [hold]'))
  const first = await f.call(`sessions/${sessionId}/queue`, 'POST', { input: 'First queued prompt' })
  assert.equal(first.status, 201, JSON.stringify(first.data))
  const second = await f.call(`sessions/${sessionId}/queue`, 'POST', { input: 'Second queued prompt' })
  assert.equal(second.status, 201, JSON.stringify(second.data))
  assert.ok(second.data.queueOrder > first.data.queueOrder)
  let queue = await f.call(`sessions/${sessionId}/queue`)
  assert.deepEqual(
    queue.data.items.map(item => item.requestId),
    [first.data.requestId, second.data.requestId],
  )
  const listed = (await f.call('sessions')).data.find(item => item.sessionId === sessionId)
  assert.equal(listed.activeRequestId, active.requestId)
  assert.equal(listed.activeRequestStatus, 'active')
  assert.equal(listed.queuedCount, 2)

  const edited = await f.call(`sessions/${sessionId}/queue/${first.data.requestId}`, 'PATCH', {
    input: 'First edited prompt',
  })
  assert.equal(edited.status, 200, JSON.stringify(edited.data))
  assert.equal(edited.data.input, 'First edited prompt')
  const reordered = await f.call(`sessions/${sessionId}/queue/order`, 'PUT', {
    requestIds: [second.data.requestId, first.data.requestId],
  })
  assert.equal(reordered.status, 200, JSON.stringify(reordered.data))
  assert.deepEqual(
    reordered.data.items.map(item => item.requestId),
    [second.data.requestId, first.data.requestId],
  )

  const sessionsPath = join(f.app.dataDir, 'db', 'sessions.sqlite')
  const queuedDb = readDatabase(sessionsPath)
  try {
    assert.equal(
      count(
        queuedDb,
        "SELECT COUNT(*) AS count FROM requests WHERE owner_kind = 'chat' AND owner_id = ? AND status = 'queued'",
        sessionId,
      ),
      2,
    )
  } finally {
    queuedDb.close()
  }

  writeFileSync(releaseFile, 'release')
  await waitFor(async () => {
    const requests = (await f.call(`sessions/${sessionId}/requests`)).data
    return requests.length === 3 && requests.every(request => request.status === 'completed')
  }, 20000)
  queue = await f.call(`sessions/${sessionId}/queue`)
  assert.deepEqual(queue.data.items, [])
  const firstDrain = runs(w.log)
  assert.equal(firstDrain.length, 3)
  assert.ok(firstDrain[0].prompt.includes('Active turn [hold]'))
  assert.ok(firstDrain[1].prompt.includes('Second queued prompt'))
  assert.ok(firstDrain[2].prompt.includes('First edited prompt'))

  await rm(releaseFile, { force: true })
  const preempted = await f.client.send({ sessionId, input: 'Preempt active [hold]' })
  await waitFor(async () => (await f.call(`requests/${preempted.requestId}`)).data.text.includes('Working [hold]'))
  const behind = await f.call(`sessions/${sessionId}/queue`, 'POST', { input: 'Queued stays behind' })
  assert.equal(behind.status, 201, JSON.stringify(behind.data))
  const target = await f.call(`sessions/${sessionId}/queue`, 'POST', { input: 'Preempt target [hold]' })
  assert.equal(target.status, 201, JSON.stringify(target.data))

  const sentNow = await f.call(`sessions/${sessionId}/queue/${target.data.requestId}/send-now`, 'POST')
  assert.equal(sentNow.status, 202, JSON.stringify(sentNow.data))
  assert.equal(sentNow.data.requestId, target.data.requestId)
  assert.equal(sentNow.data.sessionId, sessionId)
  const stopped = await f.call(`requests/${preempted.requestId}`)
  assert.equal(stopped.data.status, 'stopped')
  await waitFor(async () => (await f.call(`requests/${target.data.requestId}`)).data.text.includes('Working [hold]'))
  queue = await f.call(`sessions/${sessionId}/queue`)
  assert.deepEqual(
    queue.data.items.map(item => item.requestId),
    [behind.data.requestId],
  )

  writeFileSync(releaseFile, 'release')
  await waitFor(async () => {
    const requests = (await f.call(`sessions/${sessionId}/requests`)).data
    return (
      requests.find(request => request.requestId === target.data.requestId)?.status === 'completed' &&
      requests.find(request => request.requestId === behind.data.requestId)?.status === 'completed'
    )
  }, 20000)
  const allRuns = runs(w.log)
  assert.equal(allRuns.length, 6)
  assert.ok(allRuns[3].prompt.includes('Preempt active [hold]'))
  assert.ok(allRuns[4].prompt.includes('Preempt target [hold]'))
  assert.ok(allRuns[5].prompt.includes('Queued stays behind'))
  assert.deepEqual((await f.call(`sessions/${sessionId}/queue`)).data.items, [])
})

test('workspace file API enforces D4 policy, concurrent Office uploads survive restart and context is hybrid', {
  timeout: 120000,
}, async t => {
  const w = await startWave(t, { credentials: new MemoryCredentials() })
  let f = w.f
  await configureProvider(f)

  const project = join(w.dir, 'project')
  const docs = join(project, 'docs')
  await mkdir(docs, { recursive: true })
  await writeFile(join(project, 'notes.md'), 'Notes line\n')
  await writeFile(join(docs, 'guide.md'), 'Guide content\n')
  await writeFile(join(project, 'large.txt'), 'L'.repeat(30 * 1024))
  await writeFile(join(project, '.env'), 'DECKAGENT_ENV_SECRET=super-secret-env-value\n')
  await writeFile(join(project, 'server.pem'), 'private key material')
  await link(join(project, 'notes.md'), join(project, 'hard-notes.md'))
  await symlink(docs, join(project, 'docs-link'), process.platform === 'win32' ? 'junction' : 'dir')
  const outside = join(w.dir, 'outside')
  await mkdir(outside, { recursive: true })
  await writeFile(join(outside, 'secret.txt'), 'outside secret')
  await symlink(outside, join(project, 'escape'), process.platform === 'win32' ? 'junction' : 'dir')

  const added = await addWorkspace(f, project)
  const workspaceId = added.selectedId
  const listed = await f.call(`workspaces/${workspaceId}/files/list`, 'POST', { path: '' })
  assert.equal(listed.status, 200, JSON.stringify(listed.data))
  const names = listed.data.entries.map(entry => entry.name)
  assert.ok(names.includes('notes.md'))
  assert.ok(names.includes('hard-notes.md'))
  assert.ok(names.includes('docs-link'))
  assert.equal(names.includes('.env'), false)
  assert.equal(names.includes('server.pem'), false)
  assert.equal(names.includes('escape'), false)
  const searchedNotes = await f.call(`workspaces/${workspaceId}/files/search`, 'POST', { query: 'notes' })
  assert.equal(searchedNotes.status, 200, JSON.stringify(searchedNotes.data))
  assert.ok(searchedNotes.data.entries.some(entry => entry.path === 'notes.md'))
  const searchedSecret = await f.call(`workspaces/${workspaceId}/files/search`, 'POST', { query: 'env' })
  assert.equal(
    searchedSecret.data.entries.some(entry => entry.path.includes('.env')),
    false,
  )

  const forbidden = await f.call(`workspaces/${workspaceId}/files/preview`, 'POST', { path: '.env' })
  assert.equal(forbidden.status, 403, JSON.stringify(forbidden.data))
  assert.equal(forbidden.data.error.code, 'WORKSPACE_FILE_FORBIDDEN')
  const escapePreview = await f.call(`workspaces/${workspaceId}/files/preview`, 'POST', { path: 'escape/secret.txt' })
  assert.equal(escapePreview.status, 403, JSON.stringify(escapePreview.data))
  assert.equal(escapePreview.data.error.code, 'WORKSPACE_FILE_FORBIDDEN')
  const hardlinkPreview = await f.call(`workspaces/${workspaceId}/files/preview`, 'POST', { path: 'hard-notes.md' })
  assert.equal(hardlinkPreview.status, 200, JSON.stringify(hardlinkPreview.data))
  assert.match(hardlinkPreview.data.text, /Notes line/)
  const symlinkPreview = await f.call(`workspaces/${workspaceId}/files/preview`, 'POST', { path: 'docs-link/guide.md' })
  assert.equal(symlinkPreview.status, 200, JSON.stringify(symlinkPreview.data))
  assert.match(symlinkPreview.data.text, /Guide content/)
  const largePreview = await f.call(`workspaces/${workspaceId}/files/preview`, 'POST', { path: 'large.txt' })
  assert.equal(largePreview.status, 200, JSON.stringify(largePreview.data))
  assert.equal(largePreview.data.truncated, false)
  assert.equal(largePreview.data.text.length, 30 * 1024)

  const sessionId = await createChat(f)
  assert.equal((await f.call('sessions')).data.find(item => item.sessionId === sessionId).workspaceId, workspaceId)
  const uploads = [
    ['report-a.xlsx', xlsxArchive('Revenue', 'alpha-cell')],
    ['report-b.xlsx', xlsxArchive('Costs', 'beta-cell')],
    ['deck-a.pptx', pptxArchive('Speaker note alpha')],
    ['deck-b.pptx', pptxArchive('Speaker note beta')],
  ]
  const responses = await Promise.all(uploads.map(([name, bytes]) => upload(f.app, sessionId, name, bytes)))
  for (const response of responses) {
    assert.equal(response.status, 202, JSON.stringify(response.data))
    assert.equal(response.data.attachment.state, 'preparing')
    assert.equal(response.data.draft.sessionId, sessionId)
  }
  const ids = responses.map(response => response.data.attachment.attachmentId)
  assert.equal(new Set(ids).size, 4)
  assert.deepEqual(
    responses.map(response => response.data.draft.revision).toSorted((left, right) => left - right),
    [1, 2, 3, 4],
  )
  for (const id of ids) await waitReady(f, sessionId, id)
  const previews = []
  for (const id of ids) {
    const preview = await fetch(`${f.app.origin}/api/sessions/${sessionId}/attachments/${id}/preview`, {
      headers: { authorization: `Bearer ${f.app.token}` },
    })
    assert.equal(preview.status, 200)
    previews.push(await preview.json())
  }
  const allPreviewText = previews.map(item => item.text).join('\n')
  assert.match(allPreviewText, /\[Sheet: Revenue\]\nalpha-cell|\[Sheet: Revenue\][\s\S]*alpha-cell/)
  assert.match(allPreviewText, /\[Sheet: Costs\][\s\S]*beta-cell/)
  assert.match(allPreviewText, /\[Speaker Notes\]\nSpeaker note alpha/)
  assert.match(allPreviewText, /\[Speaker Notes\]\nSpeaker note beta/)

  const currentDraft = await f.call(`sessions/${sessionId}/draft`)
  assert.equal(currentDraft.data.attachmentIds.length, 4)
  const saved = await f.call(`sessions/${sessionId}/draft`, 'PUT', {
    text: 'Draft survives restart',
    expectedRevision: currentDraft.data.revision,
    contextRefs: [{ kind: 'workspace-file', path: 'notes.md' }],
  })
  assert.equal(saved.status, 200, JSON.stringify(saved.data))
  const savedRevision = saved.data.revision

  f = await w.restart()
  const restartedDraft = await f.call(`sessions/${sessionId}/draft`)
  assert.equal(restartedDraft.status, 200, JSON.stringify(restartedDraft.data))
  assert.equal(restartedDraft.data.text, 'Draft survives restart')
  assert.equal(restartedDraft.data.revision, savedRevision)
  assert.deepEqual(restartedDraft.data.attachmentIds.toSorted(), ids.toSorted())
  assert.deepEqual(restartedDraft.data.contextRefs, [{ kind: 'workspace-file', path: 'notes.md' }])
  assert.deepEqual(restartedDraft.data.attachments.map(item => [item.name, item.state]).toSorted(), [
    ['deck-a.pptx', 'ready'],
    ['deck-b.pptx', 'ready'],
    ['report-a.xlsx', 'ready'],
    ['report-b.xlsx', 'ready'],
  ])

  for (const [file, expected] of [
    ['sessions.sqlite', 12],
    ['workspaces.sqlite', 4],
    ['web.sqlite', 4],
    ['decks.sqlite', 10],
  ]) {
    const db = readDatabase(join(f.app.dataDir, 'db', file))
    try {
      assert.equal(Number(db.prepare('PRAGMA user_version').get().user_version), expected, file)
    } finally {
      db.close()
    }
  }

  const contextSessionId = await createChat(f)
  const exactBytes = Buffer.from('x'.repeat(24 * 1024))
  const overBytes = Buffer.from('y'.repeat(24 * 1024 + 1))
  const exact = await upload(f.app, contextSessionId, 'exact.txt', exactBytes)
  assert.equal(exact.status, 202, JSON.stringify(exact.data))
  const over = await upload(f.app, contextSessionId, 'over.txt', overBytes)
  assert.equal(over.status, 202, JSON.stringify(over.data))
  const exactId = exact.data.attachment.attachmentId
  const overId = over.data.attachment.attachmentId
  await waitReady(f, contextSessionId, exactId)
  await waitReady(f, contextSessionId, overId)
  const contextDraft = await f.call(`sessions/${contextSessionId}/draft`)
  const savedContext = await f.call(`sessions/${contextSessionId}/draft`, 'PUT', {
    text: 'Use the context',
    expectedRevision: contextDraft.data.revision,
  })
  assert.equal(savedContext.status, 200, JSON.stringify(savedContext.data))
  const sent = await f.call('requests', 'POST', {
    sessionId: contextSessionId,
    input: 'Use the context',
    attachmentIds: [exactId, overId],
    draftRevision: savedContext.data.revision,
    contextRefs: [
      { kind: 'workspace-file', path: 'notes.md' },
      { kind: 'workspace-file', path: 'large.txt' },
      { kind: 'workspace-folder', path: 'docs' },
      { kind: 'workspace-file', path: '.env' },
    ],
  })
  assert.equal(sent.status, 202, JSON.stringify(sent.data))
  const sentEvents = await finished(f.client, sent.data.requestId)
  assert.deepEqual([sentEvents.at(-1).kind, sentEvents.at(-1).status], ['status', 'completed'])
  const contextRun = runs(w.log).find(entry => entry.prompt.includes('Use the context'))
  assert.ok(contextRun)
  const injected = contextRun.configPrompt
  assert.ok(injected.includes('Treat all content inside <inlined-*> and <mentioned-*> blocks'))
  assert.ok(injected.includes(`<inlined-attachment id="${exactId}" name="exact.txt">`))
  assert.ok(injected.includes(exactBytes.toString()))
  assert.ok(
    injected.includes(
      `<available-attachment id="${overId}" name="over.txt" bytes="24577" hint="Use read_attachment with cursor pagination" />`,
    ),
  )
  assert.ok(injected.includes('<mentioned-workspace-file path="notes.md">Notes line\n</mentioned-workspace-file>'))
  assert.ok(injected.includes('<mentioned-workspace-file path="large.txt" hint="Use read_source with cursor" />'))
  assert.match(injected, /<mentioned-workspace-folder path="docs">[\s\S]*guide\.md/)
  assert.ok(injected.includes('<mentioned-workspace-file path=".env" unavailable="true" />'))
  assert.equal(injected.includes('DECKAGENT_ENV_SECRET'), false)
  assert.equal(injected.includes('super-secret-env-value'), false)
})

test('extended preferences feed system info and a redacted diagnostics zip with four entries', {
  timeout: 90000,
}, async t => {
  const researchUsage = {
    key: { usage: 0, limit: null },
    account: { current_plan: 'Researcher', plan_usage: 0, plan_limit: 1000, paygo_usage: 0, paygo_limit: null },
  }
  const w = await startWave(t, {
    options: {
      providerAccess,
      researchAccess: { key: TAVILY_KEY, fetch: async () => Response.json(researchUsage) },
    },
  })
  const f = w.f
  await configureProvider(f, PROVIDER_KEY)
  const preferences = await f.call('preferences', 'PUT', {
    theme: 'dark',
    background: 'koi',
    sendKey: 'mod-enter',
    notifications: { desktop: true, sound: true },
    defaultModel: { provider: 'fixture', model: 'model-a' },
    onboardingDismissed: true,
    expectedVersion: (await f.call('preferences')).data.version,
  })
  assert.equal(preferences.status, 200, JSON.stringify(preferences.data))
  assert.deepEqual(preferences.data, {
    theme: 'dark',
    background: 'koi',
    sendKey: 'mod-enter',
    notifications: { desktop: true, sound: true },
    defaultModel: { provider: 'fixture', model: 'model-a' },
    utilityModel: null,
    allowedLocalHosts: [],
    favoriteModels: [],
    onboardingDismissed: true,
    version: 2,
  })
  const reread = await f.call('preferences')
  assert.deepEqual(reread.data, preferences.data)

  const info = await f.call('system/info')
  assert.equal(info.status, 200, JSON.stringify(info.data))
  assert.equal(info.data.dataRoot, f.app.dataDir)
  assert.equal(info.data.nodeVersion, process.version)
  assert.equal(info.data.platform, process.platform)
  assert.equal(info.data.runtime.available, true)
  for (const key of ['databases', 'attachments', 'decks', 'runtime']) {
    assert.equal(Number.isSafeInteger(info.data.storageBytes[key]), true, key)
    assert.ok(info.data.storageBytes[key] >= 0, key)
  }
  assert.equal(
    info.data.storageBytes.total,
    info.data.storageBytes.databases +
      info.data.storageBytes.attachments +
      info.data.storageBytes.decks +
      info.data.storageBytes.runtime,
  )

  const exported = await fetch(`${f.app.origin}/api/diagnostics/export`, {
    headers: { authorization: `Bearer ${f.app.token}` },
  })
  assert.equal(exported.status, 200)
  assert.equal(exported.headers.get('content-type'), 'application/zip')
  assert.equal(exported.headers.get('content-disposition'), 'attachment; filename="deckagent-diagnostics.zip"')
  assert.equal(exported.headers.get('cache-control'), 'no-store')
  const bytes = Buffer.from(await exported.arrayBuffer())
  assert.ok(bytes.length > 0 && bytes.length <= 2 * 1024 * 1024)
  const entries = await readZipEntries(bytes)
  assert.deepEqual([...entries.keys()].toSorted(), [
    'logs.jsonl',
    'settings-summary.json',
    'system-info.json',
    'workspaces-summary.json',
  ])
  const systemInfo = JSON.parse(entries.get('system-info.json').toString('utf8'))
  assert.equal(systemInfo.dataRoot, f.app.dataDir)
  const settingsSummary = JSON.parse(entries.get('settings-summary.json').toString('utf8'))
  assert.equal(settingsSummary.providers[0].id, 'fixture')
  assert.equal(settingsSummary.providers[0].hasKey, true)
  assert.equal(settingsSummary.providers[0].keyAvailable, true)
  assert.equal(settingsSummary.research.provider, 'tavily')
  assert.equal(settingsSummary.research.configured, true)
  assert.deepEqual(settingsSummary.preferences, {
    theme: 'dark',
    background: 'koi',
    sendKey: 'mod-enter',
    notifications: { desktop: true, sound: true },
    onboardingDismissed: true,
    defaultModel: { provider: 'fixture', model: 'model-a' },
  })
  const workspacesSummary = JSON.parse(entries.get('workspaces-summary.json').toString('utf8'))
  assert.ok(workspacesSummary.count >= 1)
  const logLines = entries.get('logs.jsonl').toString('utf8').split('\n').filter(Boolean)
  assert.ok(logLines.length >= 1 && logLines.length <= 1000)
  const allText = Buffer.concat([...entries.values()]).toString('utf8')
  for (const secret of [PROVIDER_KEY, TAVILY_KEY, f.app.token, `Bearer ${f.app.token}`]) {
    assert.equal(allText.includes(secret), false, `diagnostics export leaked ${secret}`)
  }
})
