/**
 * End-to-end Wave 1 core agent contracts through real Local Host HTTP + SSE: reasoning and usage events,
 * redacted tool activity previews, safe transient retry, step-limit pause + continue on the bound native session,
 * draft provider test/catalog without saving, idle compact with CONVERSATION_SUMMARIZED, and runtime rescan.
 * Environment: real Local Host (`startApp`) with a generated fake OpenCode CLI fixture and a local mock HTTP
 * provider endpoint on 127.0.0.1. No live model, provider or OpenCode network call runs.
 * Run: `pnpm build && node --test --test-timeout=60000 tests/integration/host/wave1-core-agent.test.mjs`.
 * Expected values come from the Wave 1 Task 10 integration requirements and the Host HTTP contract.
 */
import assert from 'node:assert/strict'
import { mkdirSync, writeFileSync } from 'node:fs'
import { mkdtemp, rm } from 'node:fs/promises'
import { createServer } from 'node:http'
import { tmpdir } from 'node:os'
import { join } from 'node:path'
import test from 'node:test'
import { MemoryCredentials, finished, runs, startApp, waitFor } from '../../fixtures/host/host-helpers.mjs'

const KEY = 'sk-wave1-test-key-1234567890'

const fakeCliSource = `
import { appendFileSync, existsSync, mkdirSync, readFileSync, writeFileSync } from 'node:fs'
import { randomUUID } from 'node:crypto'
import { join } from 'node:path'

const [logFile, ...args] = process.argv.slice(2)
const key = process.env.DECKAGENT_PROVIDER_KEY
const content = process.env.OPENCODE_CONFIG_CONTENT ?? ''
const log = entry => appendFileSync(logFile, JSON.stringify({ pid: process.pid, ...entry }) + '\\n')
const out = value => process.stdout.write(JSON.stringify(value) + '\\n')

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
  if (resolved.mcp && resolved.mcp.deckagent) resolved.mcp.deckagent.headers.Authorization = '***'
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
const sessionID = resume ?? 'ses_' + randomUUID().replaceAll('-', '')

log({ command: 'run', resume: resume ?? null, sessionID, prompt })

let messageID = 'msg_wave1_1'
const event = (type, part = {}) =>
  out({ type, timestamp: Date.now(), sessionID, ...(part ? { part: { messageID, sessionID, ...part } } : {}) })

const emitFinal = (reply, inputTokens, outputTokens) => {
  event('step_start', { id: 'prt_step', type: 'step-start' })
  event('text', { id: 'prt_text', type: 'text', text: reply })
  event('step_finish', { id: 'prt_finish', type: 'step-finish', reason: 'stop', tokens: { input: inputTokens, output: outputTokens } })
}

if (has('wave1-retry')) {
  const dataHome = process.env.XDG_DATA_HOME || '.'
  mkdirSync(dataHome, { recursive: true })
  const stateFile = join(dataHome, 'wave1-retry.json')
  const attempts = existsSync(stateFile) ? JSON.parse(readFileSync(stateFile, 'utf8')).attempts : 0
  writeFileSync(stateFile, JSON.stringify({ attempts: attempts + 1 }))
  if (attempts === 0) {
    out({
      type: 'error',
      timestamp: Date.now(),
      sessionID,
      error: { name: 'APIError', data: { message: 'rate limited', statusCode: 429 } },
    })
    process.exit(1)
  }
  emitFinal('Retry succeeded', 10, 5)
  process.exit(0)
}

if (has('wave1-reasoning')) {
  event('step_start', { id: 'prt_step', type: 'step-start' })
  event('reasoning', { id: 'prt_reasoning', type: 'reasoning', text: 'Reasoning step one' })
  event('text', { id: 'prt_text', type: 'text', text: 'Answer with reasoning' })
  event('step_finish', { id: 'prt_finish', type: 'step-finish', reason: 'stop', tokens: { input: 12, output: 7 } })
  process.exit(0)
}

if (has('wave1-tool-secret')) {
  event('step_start', { id: 'prt_step', type: 'step-start' })
  const resolved = JSON.parse(
    content
      .replaceAll('{env:DECKAGENT_PROVIDER_KEY}', key ?? '')
      .replaceAll('{env:DECKAGENT_MCP_TOKEN}', process.env.DECKAGENT_MCP_TOKEN ?? ''),
  )
  const bridge = resolved.mcp.deckagent
  const response = await fetch(bridge.url, {
    method: 'POST',
    headers: { ...bridge.headers, 'content-type': 'application/json', accept: 'application/json, text/event-stream' },
    body: JSON.stringify({
      jsonrpc: '2.0',
      id: 'read-secret',
      method: 'tools/call',
      params: { name: 'read_source', arguments: { path: 'notes.txt' } },
    }),
  })
  await response.json()
  event('text', { id: 'prt_text', type: 'text', text: 'Read completed' })
  event('step_finish', { id: 'prt_finish', type: 'step-finish', reason: 'stop', tokens: { input: 10, output: 5 } })
  process.exit(0)
}

if (has('wave1-step-limit')) {
  for (let index = 0; index < 8; index++) {
    messageID = 'msg_step_' + (index + 1)
    event('step_start', { id: 'prt_start_' + index, type: 'step-start' })
    event('step_finish', {
      id: 'prt_finish_' + index,
      type: 'step-finish',
      reason: 'tool-calls',
      tokens: { input: 10, output: 5 },
    })
  }
  process.exit(0)
}

if (has('wave1-budget')) {
  for (let index = 0; index < 2; index++) {
    messageID = 'msg_budget_' + (index + 1)
    event('step_start', { id: 'prt_start_' + index, type: 'step-start' })
    event('step_finish', {
      id: 'prt_finish_' + index,
      type: 'step-finish',
      reason: 'stop',
      tokens: { input: 10, output: 5 },
    })
  }
  await new Promise(resolve => setTimeout(resolve, 10000))
  process.exit(0)
}

if (has('wave1-retry-attachment')) {
  const dataHome = process.env.XDG_DATA_HOME || '.'
  mkdirSync(dataHome, { recursive: true })
  const stateFile = join(dataHome, 'wave1-retry-attachment.json')
  const attempts = existsSync(stateFile) ? JSON.parse(readFileSync(stateFile, 'utf8')).attempts : 0
  writeFileSync(stateFile, JSON.stringify({ attempts: attempts + 1 }))
  if (attempts === 0) {
    out({
      type: 'error',
      timestamp: Date.now(),
      sessionID,
      error: { name: 'APIError', data: { message: 'invalid request', statusCode: 400 } },
    })
    process.exit(1)
  }
  emitFinal('Attachment retry succeeded', 10, 5)
  process.exit(0)
}

emitFinal('Echo for wave1', 10, 5)
process.exit(0)
`

const providerAccess = {
  check: async () => {},
  catalog: async () => ['model-a'],
  catalogDescriptors: async () => [{ id: 'model-a' }],
  test: async () => ({ ok: true, kind: 'ok', latencyMs: 1, httpStatus: 200 }),
}

async function startWave(t, extra = {}) {
  const dir = await mkdtemp(join(tmpdir(), 'deckagent-wave1-core-'))
  const fakeCli = join(dir, 'wave1-fake-opencode.mjs')
  writeFileSync(fakeCli, fakeCliSource)
  const log = join(dir, 'fake-opencode.log')
  const app = await startApp(dir, {
    ...extra,
    openCode: {
      executable: process.execPath,
      launcherArgs: [fakeCli, log],
      timeoutMs: 30000,
      ...extra.openCode,
    },
    options: extra.options ?? { providerAccess },
  })
  t.after(async () => {
    await app.app.close()
    await rm(dir, { recursive: true, force: true })
  })
  return { ...app, dir }
}

async function configureProvider(f, selection = {}) {
  const settings = await f.call('settings')
  const saved = await f.call('providers/fixture', 'PUT', {
    displayName: 'Fixture',
    protocol: 'chat-completions',
    baseUrl: 'http://127.0.0.1:9/v1',
    key: KEY,
    models: ['model-a'],
    new: true,
    expectedVersion: settings.data.providersVersion,
  })
  assert.equal(saved.status, 200, JSON.stringify(saved.data))
  const chat = await f.call('sessions', 'POST', {
    selection: { provider: 'fixture', model: 'model-a', ...selection },
  })
  assert.equal(chat.status, 201, JSON.stringify(chat.data))
  return chat.data.sessionId
}

test('reasoning frames emit thinking, text and usage events while requests keep reasoningEffort and final usage', {
  timeout: 60000,
}, async t => {
  const f = await startWave(t)
  const sessionId = await configureProvider(f, { reasoningEffort: 'high' })
  const accepted = await f.client.send({ sessionId, input: 'Explain [wave1-reasoning]' })
  assert.equal(accepted.status, 'active')
  const events = await finished(f.client, accepted.requestId)

  assert.deepEqual(
    events.filter(event => event.kind === 'thinking').map(event => event.text),
    ['Reasoning step one'],
  )
  assert.deepEqual(
    events.filter(event => event.kind === 'text').map(event => event.text),
    ['Answer with reasoning'],
  )
  const usage = events.filter(event => event.kind === 'usage')
  assert.equal(usage.length, 1)
  assert.equal(usage[0].usage.modelCalls, 1)
  assert.equal(usage[0].usage.inputTokens, 12)
  assert.equal(usage[0].usage.outputTokens, 7)
  assert.deepEqual([events.at(-1).kind, events.at(-1).status], ['status', 'completed'])

  const requests = (await f.call(`sessions/${sessionId}/requests`)).data
  assert.equal(requests.length, 1)
  assert.deepEqual(requests[0].selection, {
    provider: 'fixture',
    model: 'model-a',
    reasoningEffort: 'high',
  })
  assert.equal(requests[0].status, 'completed')
  assert.deepEqual(requests[0].usage, { modelCalls: 1, inputTokens: 12, outputTokens: 7 })
})

test('Host tool call previews expose timestamps and replace the provider API key with [REDACTED]', {
  timeout: 60000,
}, async t => {
  const f = await startWave(t)
  const project = join(f.dir, 'project')
  mkdirSync(project)
  writeFileSync(join(project, 'notes.txt'), `Project notes with key ${KEY}`)
  const added = await f.call('workspaces', 'POST', { folder: project, expectedVersion: 0 })
  assert.equal(added.status, 200, JSON.stringify(added.data))
  const sessionId = await configureProvider(f)

  const accepted = await f.client.send({ sessionId, input: 'Read the notes [wave1-tool-secret]' })
  const events = await finished(f.client, accepted.requestId)
  assert.equal(events.at(-1).status, 'completed')
  const completed = events
    .filter(event => event.kind === 'activity' && event.type === 'tool' && event.status === 'completed')
    .at(-1)
  assert.ok(completed)
  assert.equal(completed.summary, 'notes.txt')
  assert.equal(completed.inputPreview, '{"path":"notes.txt"}')
  assert.ok(completed.startedAt)
  assert.ok(completed.endedAt)
  assert.ok(Date.parse(completed.endedAt) >= Date.parse(completed.startedAt))
  assert.match(completed.outputPreview, /\[REDACTED\]/)
  assert.equal(completed.outputPreview.includes(KEY), false)

  const activities = (await f.call(`sessions/${sessionId}/activities`)).data
  const stored = activities.find(activity => activity.id === completed.id)
  assert.ok(stored)
  assert.equal(stored.type, 'tool')
  assert.equal(stored.summary, 'notes.txt')
  assert.equal(stored.inputPreview, '{"path":"notes.txt"}')
  assert.ok(stored.startedAt)
  assert.ok(stored.endedAt)
  assert.match(stored.outputPreview, /\[REDACTED\]/)
  assert.equal(JSON.stringify(activities).includes(KEY), false)
})

test('a transient 429 before any user-visible output emits PROVIDER_RETRYING and completes on attempt 2', {
  timeout: 60000,
}, async t => {
  const f = await startWave(t)
  const sessionId = await configureProvider(f)
  const accepted = await f.client.send({ sessionId, input: 'Retry please [wave1-retry]' })
  const events = await finished(f.client, accepted.requestId)

  const notices = events.filter(event => event.kind === 'notice' && event.code === 'PROVIDER_RETRYING')
  assert.equal(notices.length, 1)
  assert.equal(notices[0].detail.attempt, 1)
  assert.equal(notices[0].detail.maxRetries, 2)
  assert.equal(typeof notices[0].detail.delayMs, 'number')
  assert.deepEqual(
    events.filter(event => event.kind === 'text').map(event => event.text),
    ['Retry succeeded'],
  )
  assert.deepEqual([events.at(-1).kind, events.at(-1).status], ['status', 'completed'])
  assert.equal(runs(f.log).length, 2)
})

test('step limit pauses with step-limit and continue resumes the bound native session', {
  timeout: 60000,
}, async t => {
  const f = await startWave(t)
  const sessionId = await configureProvider(f)
  const first = await f.client.send({ sessionId, input: 'Long task [wave1-step-limit]' })
  const firstEvents = await finished(f.client, first.requestId)
  assert.deepEqual(
    [firstEvents.at(-1).kind, firstEvents.at(-1).status, firstEvents.at(-1).stopReason],
    ['status', 'paused', 'step-limit'],
  )
  const paused = await f.call(`requests/${first.requestId}`)
  assert.equal(paused.status, 200, JSON.stringify(paused.data))
  assert.deepEqual([paused.data.status, paused.data.stopReason], ['paused', 'step-limit'])

  const continued = await f.call(`requests/${first.requestId}/continue`, 'POST')
  assert.equal(continued.status, 202, JSON.stringify(continued.data))
  assert.equal(typeof continued.data.requestId, 'string')
  assert.notEqual(continued.data.requestId, first.requestId)
  const continuedEvents = await finished(f.client, continued.data.requestId)
  assert.deepEqual([continuedEvents.at(-1).kind, continuedEvents.at(-1).status], ['status', 'completed'])

  const entries = runs(f.log)
  assert.equal(entries.length, 2)
  assert.equal(entries[0].resume, null)
  assert.ok(entries[0].sessionID.startsWith('ses_'))
  assert.equal(entries[1].resume, entries[0].sessionID)
  assert.match(entries[1].prompt, /Continue from where you paused/)
})

test('budget-exceeded pause keeps the native session and continue resumes it', {
  timeout: 60000,
}, async t => {
  const f = await startWave(t, { options: { providerAccess, budget: { modelCalls: 1 } } })
  const sessionId = await configureProvider(f)
  const first = await f.client.send({ sessionId, input: 'Long task [wave1-budget]' })
  const firstEvents = await finished(f.client, first.requestId)
  assert.deepEqual(
    [firstEvents.at(-1).kind, firstEvents.at(-1).status, firstEvents.at(-1).stopReason],
    ['status', 'paused', 'budget-exceeded'],
  )
  const paused = await f.call(`requests/${first.requestId}`)
  assert.equal(paused.status, 200, JSON.stringify(paused.data))
  assert.deepEqual([paused.data.status, paused.data.stopReason], ['paused', 'budget-exceeded'])

  const continued = await f.call(`requests/${first.requestId}/continue`, 'POST')
  assert.equal(continued.status, 202, JSON.stringify(continued.data))
  assert.notEqual(continued.data.requestId, first.requestId)
  const continuedEvents = await finished(f.client, continued.data.requestId)
  assert.deepEqual([continuedEvents.at(-1).kind, continuedEvents.at(-1).status], ['status', 'completed'])

  const entries = runs(f.log)
  assert.equal(entries.length, 2)
  assert.equal(entries[0].resume, null)
  assert.ok(entries[0].sessionID.startsWith('ses_'))
  assert.equal(entries[1].resume, entries[0].sessionID)
})

test('retrying a failed turn reuses its ready attachment without touching the draft', {
  timeout: 60000,
}, async t => {
  const f = await startWave(t)
  const sessionId = await configureProvider(f)
  const draft = (await f.call(`sessions/${sessionId}/draft`)).data
  const form = new FormData()
  form.append('expectedRevision', String(draft.revision))
  form.append('file', new Blob(['retry attachment evidence']), 'retry.txt')
  const uploadResponse = await fetch(`${f.app.origin}/api/sessions/${sessionId}/attachments`, {
    method: 'POST',
    headers: { authorization: `Bearer ${f.app.token}` },
    body: form,
  })
  assert.equal(uploadResponse.status, 202)
  const uploaded = await uploadResponse.json()
  const attachmentId = uploaded.attachment.attachmentId
  await waitFor(async () => (await f.call(`sessions/${sessionId}/attachments/${attachmentId}`)).data.state === 'ready')
  let currentDraft = (await f.call(`sessions/${sessionId}/draft`)).data
  currentDraft = (
    await f.call(`sessions/${sessionId}/draft`, 'PUT', {
      text: 'Retry attachment [wave1-retry-attachment]',
      expectedRevision: currentDraft.revision,
    })
  ).data
  assert.deepEqual(currentDraft.attachmentIds, [attachmentId])

  const failed = await f.call('requests', 'POST', {
    sessionId,
    input: 'Retry attachment [wave1-retry-attachment]',
    attachmentIds: [attachmentId],
    draftRevision: currentDraft.revision,
  })
  assert.equal(failed.status, 202, JSON.stringify(failed.data))
  const failedEvents = await finished(f.client, failed.data.requestId)
  assert.equal(failedEvents.at(-1).kind, 'status')
  assert.equal(failedEvents.at(-1).status, 'failed')
  assert.equal(failedEvents.at(-1).errorCode, 'PROVIDER_BAD_REQUEST')
  assert.deepEqual((await f.call(`sessions/${sessionId}/draft`)).data.attachmentIds, [])

  const retried = await f.call('requests', 'POST', {
    sessionId,
    input: 'Retry attachment [wave1-retry-attachment]',
    attachmentIds: [attachmentId],
    retryOfRequestId: failed.data.requestId,
  })
  assert.equal(retried.status, 202, JSON.stringify(retried.data))
  const retryEvents = await finished(f.client, retried.data.requestId)
  assert.deepEqual([retryEvents.at(-1).kind, retryEvents.at(-1).status], ['status', 'completed'])
  assert.deepEqual((await f.call(`sessions/${sessionId}/draft`)).data.attachmentIds, [])
  const history = await f.client.history(sessionId)
  const userMessages = history.filter(
    message => message.role === 'user' && message.content.includes('Retry attachment'),
  )
  assert.equal(userMessages.length, 2)
  assert.equal(userMessages[1].attachments?.[0]?.attachmentId, attachmentId)
})

test('draft provider test and catalog use the local endpoint without saving the provider or key', {
  timeout: 60000,
}, async t => {
  const credentials = new MemoryCredentials()
  const f = await startWave(t, { credentials, options: {} })
  const draftKey = 'sk-draft-wave1-key-1234567890'
  const seen = []
  const server = createServer((req, res) => {
    seen.push({ method: req.method, url: req.url, authorization: req.headers.authorization })
    if (req.method === 'GET' && req.url === '/v1/models') {
      res.writeHead(200, { 'content-type': 'application/json' }).end(
        JSON.stringify({
          data: [
            {
              id: 'model-a',
              displayName: 'Model A',
              context_length: 200000,
              supports_vision: true,
              supports_reasoning: true,
            },
            { id: 'model-b' },
          ],
        }),
      )
      return
    }
    if (req.method === 'POST' && req.url === '/v1/chat/completions') {
      let body = ''
      req.on('data', chunk => {
        body += chunk
      })
      req.on('end', () => {
        res
          .writeHead(200, { 'content-type': 'application/json' })
          .end(JSON.stringify({ id: 'response', choices: [{ message: { content: 'OK' } }], body }))
      })
      return
    }
    res.writeHead(404).end()
  })
  await new Promise(resolve => server.listen(0, '127.0.0.1', resolve))
  t.after(
    () =>
      new Promise(resolve => {
        server.closeAllConnections()
        server.close(resolve)
      }),
  )
  const baseUrl = `http://127.0.0.1:${server.address().port}/v1`

  const tested = await f.call('providers/test', 'POST', {
    protocol: 'chat-completions',
    baseUrl,
    key: draftKey,
    model: 'model-a',
  })
  assert.equal(tested.status, 200, JSON.stringify(tested.data))
  assert.equal(tested.data.ok, true)
  assert.equal(tested.data.kind, 'ok')
  assert.equal(typeof tested.data.latencyMs, 'number')
  assert.equal(tested.data.resolvedModel, 'model-a')

  const catalog = await f.call('providers/catalog', 'POST', {
    protocol: 'chat-completions',
    baseUrl,
    key: draftKey,
  })
  assert.equal(catalog.status, 200, JSON.stringify(catalog.data))
  assert.deepEqual(
    catalog.data.models.map(model => model.id),
    ['model-a', 'model-b'],
  )
  const model = catalog.data.models.find(item => item.id === 'model-a')
  assert.equal(model.capabilities.contextWindow, 200000)
  assert.equal(model.capabilities.supportsVision, true)
  assert.equal(model.capabilities.supportsReasoning, true)
  assert.equal(
    seen.some(request => request.authorization === `Bearer ${draftKey}`),
    true,
  )

  const settings = (await f.call('settings')).data
  assert.deepEqual(settings.providers, [])
  assert.equal(credentials.values.size, 0)
})

test('compact on an idle chat returns compacted with a request that records CONVERSATION_SUMMARIZED', {
  timeout: 60000,
}, async t => {
  const f = await startWave(t)
  const sessionId = await configureProvider(f)
  const first = await f.client.send({ sessionId, input: 'hello' })
  await finished(f.client, first.requestId)

  const compacted = await f.call(`sessions/${sessionId}/compact`, 'POST')
  assert.equal(compacted.status, 200, JSON.stringify(compacted.data))
  assert.equal(compacted.data.compacted, true)
  assert.equal(typeof compacted.data.requestId, 'string')
  const events = await finished(f.client, compacted.data.requestId)
  assert.equal(
    events.some(event => event.kind === 'notice' && event.code === 'CONVERSATION_SUMMARIZED'),
    true,
  )
  assert.deepEqual([events.at(-1).kind, events.at(-1).status], ['status', 'completed'])
  const requests = (await f.call(`sessions/${sessionId}/requests`)).data
  assert.equal(
    requests.some(request => request.requestId === compacted.data.requestId),
    true,
  )
})

test('runtime check rescans the fake CLI and returns current availability', { timeout: 60000 }, async t => {
  const f = await startWave(t)
  const check = await f.call('settings/runtime/check', 'POST')
  assert.equal(check.status, 200, JSON.stringify(check.data))
  assert.equal(check.data.runtime.available, true)
  assert.deepEqual(check.data.runtime.detail, { executablePath: process.execPath, version: 'fake-1.0.0' })
  assert.equal(check.data.runtimes.length, 3)
  assert.equal(check.data.runtimes.find(runtime => runtime.id === 'opencode').available, true)
})
