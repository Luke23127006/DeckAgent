/**
 * Tests: Windows batch DPAPI seam and in-process cache of `ProtectedFileCredentialStore`: readMany decrypts missing
 * references in one batch, cached reads skip decryption, removal/clearCache invalidate the cache, and corrupted or
 * missing entries are omitted without failing the batch.
 * Environment: compiled Host storage module, temporary credential folders and injected protect/unprotect batch fakes.
 * No PowerShell, DPAPI or external network runs.
 * Fault check: calling unprotect per item, failing to cache hits, keeping removed secrets cached, or throwing on one
 * corrupt entry makes the assertions below fail.
 * Run: `node --test tests/unit/host/credential-store-batch.test.mjs` or `pnpm test:unit`.
 * Expected values source: Wave 3 Task 02 batch DPAPI specification.
 */
import assert from 'node:assert/strict'
import fs from 'node:fs'
import { mkdir, mkdtemp, rm, unlink, writeFile } from 'node:fs/promises'
import { syncBuiltinESMExports } from 'node:module'
import { tmpdir } from 'node:os'
import { join } from 'node:path'
import test from 'node:test'
import { CredentialError, ProtectedFileCredentialStore } from '../../../apps/host/lib/types/storage/index.js'
import { windowsDataProtectionBatch } from '../../../apps/host/lib/types/storage/credential-store.js'

async function fixture(t, options = {}) {
  const dir = await mkdtemp(join(tmpdir(), 'deckagent-credential-batch-'))
  const folder = join(dir, 'credentials')
  await mkdir(folder, { recursive: true })
  t.after(() => rm(dir, { recursive: true, force: true }))
  const calls = { batch: [], single: [] }
  const protect = async bytes => Buffer.from(bytes)
  const unprotect = async bytes => {
    calls.single.push(Buffer.from(bytes))
    return Buffer.from(bytes)
  }
  const unprotectBatch = async payloads => {
    calls.batch.push(payloads.map(payload => Buffer.from(payload)))
    return payloads.map(payload => Buffer.from(payload))
  }
  const store = new ProtectedFileCredentialStore(folder, {
    protect,
    unprotect,
    ...(options.useBatch === false ? {} : { unprotectBatch }),
  })
  return { folder, store, calls }
}

async function writeCredential(folder, name, secret) {
  await writeFile(join(folder, `${name}.key`), Buffer.from(secret, 'utf8').toString('base64'), { flag: 'wx' })
}

test('readMany decrypts three references in one batch call and caches the results for read', async t => {
  const { folder, store, calls } = await fixture(t)
  const refs = ['cred-a', 'cred-b', 'cred-c']
  await writeCredential(folder, refs[0], 'alpha-secret')
  await writeCredential(folder, refs[1], 'beta-secret')
  await writeCredential(folder, refs[2], 'gamma-secret')

  const result = await store.readMany(refs)

  assert.equal(calls.batch.length, 1)
  assert.equal(calls.batch[0].length, 3)
  assert.equal(calls.single.length, 0)
  assert.deepEqual(
    [...result.entries()],
    [
      [refs[0], 'alpha-secret'],
      [refs[1], 'beta-secret'],
      [refs[2], 'gamma-secret'],
    ],
  )

  const second = await store.read(refs[1])
  assert.equal(second, 'beta-secret')
  assert.equal(calls.batch.length, 1)
  assert.equal(calls.single.length, 0)

  await unlink(join(folder, `${refs[1]}.key`))
  assert.equal(await store.read(refs[1]), 'beta-secret')
})

test('remove invalidates the cache so a removed reference becomes unavailable', async t => {
  const { folder, store, calls } = await fixture(t)
  const refs = ['cred-a', 'cred-b', 'cred-c']
  await writeCredential(folder, refs[0], 'alpha-secret')
  await writeCredential(folder, refs[1], 'beta-secret')
  await writeCredential(folder, refs[2], 'gamma-secret')
  await store.readMany(refs)
  assert.equal(calls.batch.length, 1)

  await store.remove(refs[1])

  await assert.rejects(
    store.read(refs[1]),
    error => error instanceof CredentialError && error.code === 'CREDENTIAL_UNAVAILABLE',
  )
  assert.equal(calls.batch.length, 1)
  assert.equal(calls.single.length, 0)
})

test('readMany omits missing, corrupt and undecryptable references without throwing', async t => {
  const { folder, store, calls } = await fixture(t)
  await writeCredential(folder, 'cred-a', 'alpha-secret')
  await writeCredential(folder, 'cred-c', 'gamma-secret')
  await writeFile(join(folder, 'cred-bad.key'), 'not-valid-base64!!!')

  const result = await store.readMany(['cred-a', 'cred-bad', 'cred-missing', 'cred-c'])

  assert.deepEqual(
    [...result.entries()],
    [
      ['cred-a', 'alpha-secret'],
      ['cred-c', 'gamma-secret'],
    ],
  )
  assert.equal(calls.batch.length, 1)
  assert.equal(calls.batch[0].length, 2)
})

test('readMany omits an entry whose batch decrypt returns undefined and keeps the other secrets', async t => {
  const dir = await mkdtemp(join(tmpdir(), 'deckagent-credential-partial-'))
  const folder = join(dir, 'credentials')
  await mkdir(folder, { recursive: true })
  t.after(() => rm(dir, { recursive: true, force: true }))
  await writeCredential(folder, 'cred-a', 'alpha-secret')
  await writeCredential(folder, 'cred-c', 'gamma-secret')
  let batchCalls = 0
  const store = new ProtectedFileCredentialStore(folder, {
    protect: async bytes => Buffer.from(bytes),
    unprotect: async bytes => Buffer.from(bytes),
    unprotectBatch: async payloads => {
      batchCalls += 1
      return payloads.map((payload, index) => (index === 0 ? undefined : Buffer.from(payload)))
    },
  })

  const result = await store.readMany(['cred-a', 'cred-c'])

  assert.equal(batchCalls, 1)
  assert.deepEqual([...result.entries()], [['cred-c', 'gamma-secret']])
})

test('clearCache drops cached secrets and readMany falls back to per-item unprotect without a batch seam', async t => {
  const { folder, store, calls } = await fixture(t, { useBatch: false })
  await writeCredential(folder, 'cred-a', 'alpha-secret')
  await writeCredential(folder, 'cred-b', 'beta-secret')

  const result = await store.readMany(['cred-a', 'cred-b'])
  assert.deepEqual(
    [...result.entries()],
    [
      ['cred-a', 'alpha-secret'],
      ['cred-b', 'beta-secret'],
    ],
  )
  assert.equal(calls.single.length, 2)
  assert.equal(calls.batch.length, 0)

  store.clearCache()
  await unlink(join(folder, 'cred-a.key'))
  assert.equal(await store.read('cred-b'), 'beta-secret')
  assert.equal(calls.single.length, 3)
  await assert.rejects(
    store.read('cred-a'),
    error => error instanceof CredentialError && error.code === 'CREDENTIAL_UNAVAILABLE',
  )
})

test('remove during an in-flight read does not repopulate the cache with the deleted secret', async t => {
  const dir = await mkdtemp(join(tmpdir(), 'deckagent-credential-race-remove-'))
  const folder = join(dir, 'credentials')
  await mkdir(folder, { recursive: true })
  t.after(() => rm(dir, { recursive: true, force: true }))
  await writeCredential(folder, 'cred-race', 'race-secret')
  let entered
  const started = new Promise(resolve => {
    entered = resolve
  })
  let release
  const gate = new Promise(resolve => {
    release = resolve
  })
  let singleCalls = 0
  const store = new ProtectedFileCredentialStore(folder, {
    protect: async bytes => Buffer.from(bytes),
    unprotect: async bytes => {
      singleCalls += 1
      entered()
      await gate
      return Buffer.from(bytes)
    },
  })

  const pending = store.read('cred-race')
  await started
  await store.remove('cred-race')
  release()
  assert.equal(await pending, 'race-secret')
  await assert.rejects(
    store.read('cred-race'),
    error => error instanceof CredentialError && error.code === 'CREDENTIAL_UNAVAILABLE',
  )
  assert.equal(singleCalls, 1)
})

test('clearCache during an in-flight readMany does not cache the decrypted batch results', async t => {
  const dir = await mkdtemp(join(tmpdir(), 'deckagent-credential-race-clear-'))
  const folder = join(dir, 'credentials')
  await mkdir(folder, { recursive: true })
  t.after(() => rm(dir, { recursive: true, force: true }))
  await writeCredential(folder, 'cred-batch', 'batch-secret')
  let entered
  const started = new Promise(resolve => {
    entered = resolve
  })
  let release
  const gate = new Promise(resolve => {
    release = resolve
  })
  let batchCalls = 0
  let singleCalls = 0
  const store = new ProtectedFileCredentialStore(folder, {
    protect: async bytes => Buffer.from(bytes),
    unprotect: async bytes => {
      singleCalls += 1
      return Buffer.from(bytes)
    },
    unprotectBatch: async payloads => {
      batchCalls += 1
      entered()
      await gate
      return payloads.map(payload => Buffer.from(payload))
    },
  })

  const pending = store.readMany(['cred-batch'])
  await started
  store.clearCache()
  release()
  const result = await pending
  assert.deepEqual([...result.entries()], [['cred-batch', 'batch-secret']])
  assert.equal(await store.read('cred-batch'), 'batch-secret')
  assert.equal(batchCalls, 1)
  assert.equal(singleCalls, 1)
})

test('a read started during the remove deletion window does not leave a stale secret cached', async t => {
  const dir = await mkdtemp(join(tmpdir(), 'deckagent-credential-race-window-'))
  const folder = join(dir, 'credentials')
  await mkdir(folder, { recursive: true })
  t.after(() => rm(dir, { recursive: true, force: true }))
  await writeCredential(folder, 'cred-window', 'window-secret')
  let readEntered
  const readStarted = new Promise(resolve => {
    readEntered = resolve
  })
  let releaseRead
  const readGate = new Promise(resolve => {
    releaseRead = resolve
  })
  const store = new ProtectedFileCredentialStore(folder, {
    protect: async bytes => Buffer.from(bytes),
    unprotect: async bytes => {
      readEntered()
      await readGate
      return Buffer.from(bytes)
    },
  })
  let removeStarted
  const removeEntered = new Promise(resolve => {
    removeStarted = resolve
  })
  let releaseRemove
  const removeGate = new Promise(resolve => {
    releaseRemove = resolve
  })
  const originalRm = fs.promises.rm
  fs.promises.rm = async (...args) => {
    removeStarted()
    await removeGate
    return originalRm.apply(fs.promises, args)
  }
  syncBuiltinESMExports()
  t.after(() => {
    fs.promises.rm = originalRm
    syncBuiltinESMExports()
  })

  const removal = store.remove('cred-window')
  await removeEntered
  const reading = store.read('cred-window')
  await readStarted
  releaseRemove()
  await removal
  releaseRead()
  assert.equal(await reading, 'window-secret')
  await assert.rejects(
    store.read('cred-window'),
    error => error instanceof CredentialError && error.code === 'CREDENTIAL_UNAVAILABLE',
  )
})

test('windowsDataProtectionBatch returns an empty array without starting PowerShell for no payloads', async () => {
  assert.deepEqual(await windowsDataProtectionBatch([]), [])
})
