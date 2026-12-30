import assert from 'node:assert/strict'
import test from 'node:test'
import { startRequestHost as startHost } from '../../fixtures/host/http-host.mjs'
import { HostClient } from '../../fixtures/http-driver/index.mjs'

// B02: the in-request question/reply contract was removed (ADR-0004: a question ends its request, the reply is a new
// request), so its waiting-snapshot case is gone. The browser follows saved request events instead of snapshots.

test('history exposes tool identity for Activity without exposing internal fields or arguments', async t => {
  const host = await startHost({
    readHistory: async () => [
      {
        role: 'tool',
        content: 'Saved output',
        toolCallId: 'call-one',
        name: 'read_file',
        isError: false,
        arguments: { internal: 'private-fixture-marker' },
        providerState: { private: 'private-fixture-marker' },
      },
      { role: 'assistant', content: 'Half', interrupted: true },
    ],
  })
  t.after(() => host.close())
  const history = await new HostClient(host.origin, host.token).history('chat')
  assert.deepEqual(history, [
    { role: 'tool', content: 'Saved output', toolCallId: 'call-one', name: 'read_file', isError: false },
    { role: 'assistant', content: 'Half', interrupted: true },
  ])
  assert.equal(JSON.stringify(history).includes('private-fixture-marker'), false)
})

test('browser connection submits a request, follows saved events and restores history', async t => {
  const messages = new Map()
  const events = []
  const store = {
    admit({ requestId, sessionId, input, selection }) {
      messages.set(sessionId, [{ role: 'user', content: input }])
      events.push({ kind: 'status', status: 'active', requestId, sequence: 1, timestamp: 't' })
      this.request = {
        requestId,
        sessionId,
        status: 'active',
        selection,
        historyStart: 0,
        startedAt: 't',
        lastSequence: 1,
      }
      return this.request
    },
    append(requestId, event) {
      const saved = { ...event, requestId, sequence: events.length + 1, timestamp: 't' }
      events.push(saved)
      return saved
    },
    finish(requestId, status) {
      messages.get(this.request.sessionId).push({ role: 'assistant', content: 'Browser connected' })
      this.request = { ...this.request, status }
      const saved = { kind: 'status', status, requestId, sequence: events.length + 1, timestamp: 't' }
      events.push(saved)
      return [saved]
    },
    get() {
      return this.request && { ...this.request, lastSequence: events.length }
    },
    events: (_id, after = 0) => events.filter(event => event.sequence > after),
    text: () =>
      events
        .filter(event => event.kind === 'text')
        .map(event => event.text)
        .join(''),
    activeFor() {
      return this.request?.status === 'active' ? this.request.requestId : undefined
    },
  }
  const runtime = {
    async prepare() {
      return {
        selection: { provider: 'test', model: 'fixture' },
        async start(run) {
          await run.emit({ kind: 'text', part: 'p', text: 'Browser connected' })
          return { status: 'completed' }
        },
      }
    },
  }
  const host = await startHost({ requests: { store, runtime }, readHistory: async id => messages.get(id) ?? [] })
  t.after(() => host.close())
  const client = new HostClient(host.origin, host.token)
  const accepted = await client.send({ sessionId: 'browser-test', input: 'Hello' })
  const received = []
  for await (const value of client.watch(accepted.requestId)) received.push(value)
  assert.deepEqual(
    received.map(event => event.kind),
    ['status', 'text', 'status'],
  )
  assert.equal(received.at(-1).status, 'completed')
  assert.deepEqual(await client.history('browser-test'), [
    { role: 'user', content: 'Hello' },
    { role: 'assistant', content: 'Browser connected' },
  ])
  const snapshot = await client.snapshot(accepted.requestId)
  assert.deepEqual([snapshot.status, snapshot.text], ['completed', 'Browser connected'])
  await assert.rejects(new HostClient(host.origin, 'wrong').history('browser-test'), /AUTH_REQUIRED/)
})
