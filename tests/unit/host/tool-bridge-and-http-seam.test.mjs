/**
 * Tests: shared loopback MCP tool bridge body limit, schema passthrough and per-call aborts, plus the narrow
 * OAuth public callback seam in the Host HTTP edge.
 * Environment: compiled Host modules and loopback HTTP servers in Node.js. No external network is used.
 * Fault check: raising the bridge body cap, stripping nested schema properties, skipping per-call abort wiring,
 * or exempting every route from Bearer/query rules makes the assertions below fail.
 * Run: `node --test tests/unit/host/tool-bridge-and-http-seam.test.mjs` or `pnpm test:unit`.
 * Expected values source: Wave 3 Task 02 tool bridge and HTTP callback seam specification.
 */
import assert from 'node:assert/strict'
import { createRequire } from 'node:module'
import { request as httpRequest } from 'node:http'
import test from 'node:test'
import { openToolBridge } from '../../../apps/host/lib/types/runtimes/opencode/index.js'
import { startHost } from '../../../apps/host/lib/types/http/start-host.js'
import { waitFor } from '../../fixtures/host/wait-for.mjs'

const require = createRequire(new URL('../../../apps/host/package.json', import.meta.url))
const { Router } = require('express')

function bridgeHeaders(token) {
  return {
    authorization: `Bearer ${token}`,
    'content-type': 'application/json',
    accept: 'application/json, text/event-stream',
  }
}

function rpc(bridge, method, params) {
  return fetch(bridge.url, {
    method: 'POST',
    headers: bridgeHeaders(bridge.token),
    body: JSON.stringify({ jsonrpc: '2.0', id: 1, method, params }),
  })
}

function rawRequest(origin, method, path, headers) {
  return new Promise((resolve, reject) => {
    const url = new URL(origin)
    const request = httpRequest({ hostname: url.hostname, port: url.port, method, path, headers }, response => {
      let body = ''
      response.setEncoding('utf8')
      response.on('data', chunk => {
        body += chunk
      })
      response.on('end', () => resolve({ status: response.statusCode, headers: response.headers, body }))
    })
    request.on('error', reject)
    request.end()
  })
}

test('tool bridge accepts a 2 MiB JSON-RPC tools/call body and forwards the arguments', async t => {
  const calls = []
  const tools = {
    context: 'fixture',
    manifest: '{}',
    schemas: [
      {
        name: 'echo_size',
        description: 'Read a payload size',
        inputSchema: {
          type: 'object',
          properties: { payload: { type: 'string' } },
          required: ['payload'],
          additionalProperties: false,
        },
      },
    ],
    async call(name, args) {
      calls.push({ name, args })
      return { isError: false, content: [{ type: 'text', text: `${name}:${args.payload.length}` }] }
    },
  }
  const abort = new AbortController()
  const bridge = await openToolBridge({ tools, signal: abort.signal })
  t.after(() => bridge.close())

  const payload = 'x'.repeat(2 * 1024 * 1024)
  const response = await rpc(bridge, 'tools/call', { name: 'echo_size', arguments: { payload } })

  assert.equal(response.status, 200)
  const body = await response.json()
  assert.equal(body.result.content[0].text, `echo_size:${2 * 1024 * 1024}`)
  assert.equal(calls.length, 1)
  assert.equal(calls[0].name, 'echo_size')
  assert.equal(calls[0].args.payload.length, 2 * 1024 * 1024)
})

test('tool bridge rejects a body larger than 4 MiB with 413 without calling the tool', async t => {
  const calls = []
  const tools = {
    context: 'fixture',
    manifest: '{}',
    schemas: [
      {
        name: 'echo',
        description: 'Echo',
        inputSchema: {
          type: 'object',
          properties: { payload: { type: 'string' } },
          required: ['payload'],
          additionalProperties: false,
        },
      },
    ],
    async call() {
      calls.push(1)
      return { isError: false, content: [{ type: 'text', text: 'unexpected' }] }
    },
  }
  const abort = new AbortController()
  const bridge = await openToolBridge({ tools, signal: abort.signal })
  t.after(() => bridge.close())

  const payload = 'x'.repeat(4 * 1024 * 1024 + 1024)
  const response = await fetch(bridge.url, {
    method: 'POST',
    headers: bridgeHeaders(bridge.token),
    body: JSON.stringify({
      jsonrpc: '2.0',
      id: 1,
      method: 'tools/call',
      params: { name: 'echo', arguments: { payload } },
    }),
  })

  assert.equal(response.status, 413)
  assert.equal(calls.length, 0)
})

test('tool bridge tools/list preserves nested object, array, enum and number JSON Schema', async t => {
  const inputSchema = {
    type: 'object',
    properties: {
      query: { type: 'string', description: 'Search query' },
      filters: {
        type: 'object',
        properties: {
          tags: { type: 'array', items: { type: 'string' } },
          mode: { type: 'string', enum: ['any', 'all'] },
          limit: { type: 'number', minimum: 1, maximum: 50 },
        },
        required: ['tags'],
        additionalProperties: false,
      },
    },
    required: ['query'],
    additionalProperties: false,
  }
  const tools = {
    context: 'fixture',
    manifest: '{}',
    schemas: [{ name: 'search', description: 'Search', inputSchema }],
    async call() {
      return { isError: false, content: [{ type: 'text', text: 'ok' }] }
    },
  }
  const abort = new AbortController()
  const bridge = await openToolBridge({ tools, signal: abort.signal })
  t.after(() => bridge.close())

  const response = await rpc(bridge, 'tools/list', {})

  assert.equal(response.status, 200)
  const body = await response.json()
  assert.deepEqual(body.result.tools[0].inputSchema, inputSchema)
})

test('tool bridge aborts the per-call signal passed to tools.call when the run signal aborts', async t => {
  let markStarted
  const started = new Promise(resolve => {
    markStarted = resolve
  })
  let observedSignal
  const tools = {
    context: 'fixture',
    manifest: '{}',
    schemas: [
      {
        name: 'wait',
        description: 'Wait for abort',
        inputSchema: { type: 'object', properties: {}, required: [], additionalProperties: false },
      },
    ],
    async call(_name, _args, signal) {
      observedSignal = signal
      markStarted()
      await new Promise(resolve => {
        if (signal.aborted) {
          resolve()
          return
        }
        signal.addEventListener('abort', resolve, { once: true })
      })
      return { isError: true, content: [{ type: 'text', text: 'aborted' }] }
    },
  }
  const abort = new AbortController()
  const bridge = await openToolBridge({ tools, signal: abort.signal })
  t.after(() => bridge.close())

  const responsePromise = rpc(bridge, 'tools/call', { name: 'wait', arguments: {} }).catch(() => undefined)
  await started
  assert.equal(observedSignal.aborted, false)

  abort.abort()
  await waitFor(() => observedSignal.aborted === true)
  assert.equal(observedSignal.aborted, true)
  await responsePromise
})

test('public callback path accepts cross-site GET with query and no Bearer while keeping security headers', async t => {
  const router = Router({ caseSensitive: true, strict: true })
  router.get('/api/mcp/oauth/callback', (req, res) => {
    res.json({ code: req.query.code ?? null, state: req.query.state ?? null })
  })
  const host = await startHost({ routes: [router], publicCallbackPaths: ['/api/mcp/oauth/callback'] })
  t.after(() => host.close())

  const response = await fetch(`${host.origin}/api/mcp/oauth/callback?code=abc&state=xyz`, {
    headers: { 'sec-fetch-site': 'cross-site' },
  })

  assert.equal(response.status, 200)
  assert.deepEqual(await response.json(), { code: 'abc', state: 'xyz' })
  assert.equal(response.headers.get('cache-control'), 'no-store')
  assert.equal(response.headers.get('x-content-type-options'), 'nosniff')
  assert.equal(response.headers.get('referrer-policy'), 'no-referrer')
  assert.match(response.headers.get('content-security-policy') ?? '', /default-src 'none'/)
})

test('public callback path rejects a mismatched Host header with 403 ORIGIN_DENIED', async t => {
  const router = Router({ caseSensitive: true, strict: true })
  router.get('/api/mcp/oauth/callback', (_req, res) => res.json({ ok: true }))
  const host = await startHost({ routes: [router], publicCallbackPaths: ['/api/mcp/oauth/callback'] })
  t.after(() => host.close())

  const response = await rawRequest(host.origin, 'GET', '/api/mcp/oauth/callback?code=abc', {
    host: 'evil.test',
  })

  assert.equal(response.status, 403)
  assert.equal(JSON.parse(response.body).error.code, 'ORIGIN_DENIED')
})

test('public callback exemption does not relax Query or Bearer rules on other routes or methods', async t => {
  const router = Router({ caseSensitive: true, strict: true })
  router.get('/api/settings', (_req, res) => res.json({ ok: true }))
  router.get('/api/mcp/oauth/callback', (_req, res) => res.json({ ok: true }))
  const host = await startHost({ routes: [router], publicCallbackPaths: ['/api/mcp/oauth/callback'] })
  t.after(() => host.close())

  const auth = { authorization: `Bearer ${host.token}` }
  const settingsQuery = await fetch(`${host.origin}/api/settings?foo=bar`, { headers: auth })
  assert.equal(settingsQuery.status, 400)
  assert.equal((await settingsQuery.json()).error.code, 'INVALID_REQUEST')

  const callbackPost = await fetch(`${host.origin}/api/mcp/oauth/callback?code=abc`, { method: 'POST', headers: auth })
  assert.equal(callbackPost.status, 400)
  assert.equal((await callbackPost.json()).error.code, 'INVALID_REQUEST')

  const callbackPostNoAuth = await fetch(`${host.origin}/api/mcp/oauth/callback?code=abc`, { method: 'POST' })
  assert.equal(callbackPostNoAuth.status, 400)
  assert.equal((await callbackPostNoAuth.json()).error.code, 'INVALID_REQUEST')

  const callbackPostNoBearer = await fetch(`${host.origin}/api/mcp/oauth/callback`, { method: 'POST' })
  assert.equal(callbackPostNoBearer.status, 401)
  assert.equal((await callbackPostNoBearer.json()).error.code, 'AUTH_REQUIRED')
})
