/**
 * Tests: Windows native folder picker contract, manual folder cleanup, recent workspace folders,
 * Explorer reveal, workspace delete chat actions, active-request detail and workspace HTTP routes.
 * Environment: Node test runner with temporary folders and a real SQLite workspace store; the native
 * OS dialog and Explorer are replaced through the injected process/launcher seams.
 * Fault check: removing the single-flight lock, timeout kill, recent-folder prune, active-chat detail
 * or chat-action routing makes these assertions fail.
 * Run: node --test tests/unit/host/workspace-picker-and-lifecycle.test.mjs
 * Expected values source: Wave 2 Task 04 contract (Decisions D2/D4 and workspace delete modes).
 */
import assert from 'node:assert/strict'
import { mkdir, mkdtemp, readdir, readFile, realpath, rename, rm, writeFile } from 'node:fs/promises'
import { tmpdir } from 'node:os'
import { join } from 'node:path'
import test from 'node:test'
import { startHost } from '../../../apps/host/lib/types/http/start-host.js'
import { FolderPolicy } from '../../../apps/host/lib/types/modules/workspaces/folder-policy.js'
import {
  WorkspaceError,
  SqliteWorkspaceStore,
  WorkspaceService,
  createWindowsFolderPicker,
  createWorkspaceRoutes,
  mapWorkspaceError,
} from '../../../apps/host/lib/types/modules/workspaces/index.js'

async function setup(t) {
  const dir = await mkdtemp(join(tmpdir(), 'deckagent-workspace-picker-'))
  const home = join(dir, 'home')
  const dataRoot = join(dir, 'data')
  const projects = join(dir, 'projects')
  await mkdir(home)
  await mkdir(dataRoot)
  await mkdir(projects)
  const store = new SqliteWorkspaceStore({
    path: join(dataRoot, 'db', 'workspaces.sqlite'),
    home,
    dataRoot,
  })
  t.after(async () => {
    store.close()
    await rm(dir, { recursive: true, force: true })
  })
  return { dir, home, dataRoot, projects, store }
}

function fakeChats(overrides = {}) {
  const calls = []
  return {
    calls,
    activeRequestSessionId: async () => undefined,
    hasActiveRequest: async () => false,
    moveToDefault: async workspaceId => {
      calls.push(['moveToDefault', workspaceId])
    },
    moveToWorkspace: async (fromWorkspaceId, toWorkspaceId) => {
      calls.push(['moveToWorkspace', fromWorkspaceId, toWorkspaceId])
    },
    deleteWorkspaceChats: async workspaceId => {
      calls.push(['deleteWorkspaceChats', workspaceId])
    },
    ...overrides,
  }
}

const quietPicker = { pick: async () => ({ cancelled: true }), close() {} }

function serviceWith(store, chats, options = {}) {
  return new WorkspaceService(store, chats, {
    picker: quietPicker,
    revealPath: async () => {},
    ...options,
  })
}

async function makeFolder(projects, name, files = { 'notes.md': '# Notes' }) {
  const path = join(projects, name)
  await mkdir(path, { recursive: true })
  for (const [file, content] of Object.entries(files)) await writeFile(join(path, file), content)
  return path
}

test('FolderPolicy strips matching outer quotes and expands a leading tilde before canonical resolution', async t => {
  const { home, dataRoot, projects } = await setup(t)
  const policy = new FolderPolicy({ home, dataRoot })
  const quoted = await makeFolder(projects, 'Quoted Project')
  const canonical = await realpath(quoted)
  await mkdir(join(home, 'Proj'))
  const homeProject = await realpath(join(home, 'Proj'))

  assert.equal((await policy.inspect(`  "${quoted}"  `)).path, canonical)
  assert.equal((await policy.inspect(`'${quoted}'`)).path, canonical)
  assert.equal((await policy.inspect('~/Proj')).path, homeProject)
  assert.equal((await policy.inspect('~\\Proj')).path, homeProject)
  await assert.rejects(policy.inspect('""'), { code: 'WORKSPACE_FOLDER_REQUIRED' })
  await assert.rejects(policy.inspect(`"${quoted}`), { code: 'WORKSPACE_FOLDER_INVALID' })
})

test('Windows picker returns the selected folder, cancels cleanly, locks concurrently, times out and closes', async () => {
  const requests = []
  let killed = 0
  const picker = createWindowsFolderPicker({
    platform: 'win32',
    runProcess: request => {
      requests.push(request)
      return {
        result: Promise.resolve({ stdout: 'C:\\Users\\Duy\\Proj\r\n', exitCode: 0 }),
        kill() {
          killed += 1
        },
      }
    },
  })
  const initial = 'C:\\Users\\A "quoted" folder'
  assert.deepEqual(await picker.pick(initial), { cancelled: false, folder: 'C:\\Users\\Duy\\Proj' })
  assert.equal(requests[0].executable, 'powershell.exe')
  assert.deepEqual(requests[0].args, ['-NoProfile', '-NonInteractive', '-STA', '-Command', '-'])
  assert.match(requests[0].script, /IFileOpenDialog/)
  assert.match(requests[0].script, /FolderBrowserDialog/)
  assert.match(requests[0].script, /ShowNewFolderButton/)
  assert.equal(requests[0].initialDir, initial)
  assert.equal(JSON.stringify(requests[0].args).includes(initial), false)
  assert.equal(requests[0].script.includes(initial), false)
  assert.equal(killed, 0)

  const cancelledPicker = createWindowsFolderPicker({
    platform: 'win32',
    runProcess: () => Promise.resolve({ stdout: '', exitCode: 0 }),
  })
  assert.deepEqual(await cancelledPicker.pick(), { cancelled: true })

  let release
  const gate = new Promise(resolve => {
    release = resolve
  })
  let concurrentKills = 0
  const locked = createWindowsFolderPicker({
    platform: 'win32',
    runProcess: () => ({
      result: gate.then(() => ({ stdout: 'C:\\picked', exitCode: 0 })),
      kill() {
        concurrentKills += 1
      },
    }),
  })
  const first = locked.pick()
  await assert.rejects(locked.pick(), error => {
    assert.ok(error instanceof WorkspaceError)
    assert.equal(error.code, 'PICKER_BUSY')
    assert.deepEqual(mapWorkspaceError(error), { status: 409, code: 'PICKER_BUSY' })
    return true
  })
  release()
  assert.deepEqual(await first, { cancelled: false, folder: 'C:\\picked' })
  assert.equal(concurrentKills, 0)

  let timeoutKills = 0
  const hanging = createWindowsFolderPicker({
    platform: 'win32',
    timeoutMs: 20,
    runProcess: () => ({
      result: new Promise(() => {}),
      kill() {
        timeoutKills += 1
      },
    }),
  })
  assert.deepEqual(await hanging.pick(), { cancelled: true })
  assert.equal(timeoutKills, 1)

  let closeKills = 0
  const closing = createWindowsFolderPicker({
    platform: 'win32',
    runProcess: () => ({
      result: new Promise(() => {}),
      kill() {
        closeKills += 1
      },
    }),
  })
  const pending = closing.pick()
  closing.close()
  assert.deepEqual(await pending, { cancelled: true })
  assert.equal(closeKills, 1)
  await assert.rejects(closing.pick(), { code: 'PICKER_UNAVAILABLE' })

  const abortController = new AbortController()
  let abortKills = 0
  const abortable = createWindowsFolderPicker({
    platform: 'win32',
    runProcess: () => ({
      result: new Promise(() => {}),
      kill() {
        abortKills += 1
      },
    }),
  })
  const aborted = abortable.pick(undefined, abortController.signal)
  abortController.abort()
  assert.deepEqual(await aborted, { cancelled: true })
  assert.equal(abortKills, 1)

  const linux = createWindowsFolderPicker({ platform: 'linux' })
  await assert.rejects(linux.pick(), error => {
    assert.equal(error.code, 'PICKER_UNAVAILABLE')
    assert.equal(mapWorkspaceError(error).status, 503)
    return true
  })
  const failing = createWindowsFolderPicker({
    platform: 'win32',
    runProcess: () => {
      throw new Error('spawn failed')
    },
  })
  await assert.rejects(failing.pick(), { code: 'PICKER_UNAVAILABLE' })
})

test('recent folders keep the newest eight, record adds and picks, and exclude active workspace folders', async t => {
  const { projects, store } = await setup(t)
  const folders = []
  for (let index = 0; index < 10; index++) {
    folders.push(await makeFolder(projects, `Proj ${index}`))
  }
  for (const folder of folders) store.recordRecentFolder(folder)

  const recent = store.listRecentFolders()
  assert.equal(recent.length, 8)
  assert.deepEqual(
    recent.map(item => item.name),
    ['Proj 9', 'Proj 8', 'Proj 7', 'Proj 6', 'Proj 5', 'Proj 4', 'Proj 3', 'Proj 2'],
  )
  for (let index = 1; index < recent.length; index++) assert.ok(recent[index - 1].lastUsedAt > recent[index].lastUsedAt)

  const chats = fakeChats()
  const service = serviceWith(store, chats)
  const added = await service.add(folders[9], 0)
  assert.equal(
    added.recentFolders.some(item => item.name === 'Proj 9'),
    false,
  )
  assert.equal(
    added.recentFolders.some(item => item.name === 'Proj 8'),
    true,
  )
  assert.equal(store.exists(added.selectedId), true)
  assert.equal(store.exists('missing-workspace'), false)

  const pickedFolder = await makeFolder(projects, 'Picked')
  const quoted = `"${pickedFolder}"`
  const pickingService = serviceWith(store, chats, {
    picker: { pick: async () => ({ cancelled: false, folder: quoted }), close() {} },
  })
  assert.deepEqual(await pickingService.pickFolder(), {
    cancelled: false,
    folder: await realpath(pickedFolder),
  })
  const listed = await service.list()
  assert.equal(listed.recentFolders[0].name, 'Picked')
  assert.equal(listed.recentFolders[0].folder, await realpath(pickedFolder))

  const beforeCancel = store.listRecentFolders().map(item => item.folder)
  const cancellingService = serviceWith(store, chats, {
    picker: { pick: async () => ({ cancelled: true }), close() {} },
  })
  assert.deepEqual(await cancellingService.pickFolder(), { cancelled: true })
  assert.deepEqual(
    store.listRecentFolders().map(item => item.folder),
    beforeCancel,
  )
})

test('reveal uses only the stored canonical folder and refuses missing, default or unavailable folders', async t => {
  const { projects, store } = await setup(t)
  const chats = fakeChats()
  const calls = []
  const service = serviceWith(store, chats, {
    revealPath: async folder => {
      calls.push(folder)
    },
  })
  const project = await makeFolder(projects, 'Reveal Me')
  const added = await service.add(project, 0)
  const id = added.selectedId
  const canonical = await realpath(project)

  assert.deepEqual(await service.revealFolder(id), { revealed: true })
  assert.deepEqual(calls, [canonical])

  await assert.rejects(service.revealFolder('default'), error => {
    assert.equal(error.code, 'REVEAL_UNAVAILABLE')
    assert.equal(mapWorkspaceError(error).status, 409)
    return true
  })
  await assert.rejects(service.revealFolder('missing-workspace'), { code: 'WORKSPACE_NOT_FOUND' })
  assert.deepEqual(calls, [canonical])

  await rename(project, join(projects, 'Moved Away'))
  await assert.rejects(service.revealFolder(id), { code: 'REVEAL_UNAVAILABLE' })
  assert.deepEqual(calls, [canonical])
})

test('remove routes chats by chatAction, rejects invalid targets and never touches workspace disk files', async t => {
  const { projects, store } = await setup(t)

  {
    const chats = fakeChats()
    const service = serviceWith(store, chats)
    const source = await makeFolder(projects, 'Source Default', { 'keep.txt': 'keep this' })
    const added = await service.add(source, 0)
    const removed = await service.remove(added.selectedId, added.version, 'move-default')
    assert.equal(
      removed.workspaces.some(item => item.id === added.selectedId),
      false,
    )
    assert.deepEqual(chats.calls, [['moveToDefault', added.selectedId]])
    assert.equal(await readFile(join(source, 'keep.txt'), 'utf8'), 'keep this')
  }

  {
    const chats = fakeChats()
    const service = serviceWith(store, chats)
    const target = await makeFolder(projects, 'Target')
    const source = await makeFolder(projects, 'Source Workspace', { 'keep.txt': 'keep target' })
    const targetAdded = await service.add(target, store.version())
    const sourceAdded = await service.add(source, targetAdded.version)
    const removed = await service.remove(
      sourceAdded.selectedId,
      sourceAdded.version,
      'move-workspace',
      targetAdded.selectedId,
    )
    assert.equal(
      removed.workspaces.some(item => item.id === sourceAdded.selectedId),
      false,
    )
    assert.deepEqual(chats.calls, [['moveToWorkspace', sourceAdded.selectedId, targetAdded.selectedId]])
    assert.equal(await readFile(join(source, 'keep.txt'), 'utf8'), 'keep target')
  }

  {
    const chats = fakeChats()
    const service = serviceWith(store, chats)
    const source = await makeFolder(projects, 'Source Invalid', { 'keep.txt': 'keep invalid' })
    const target = await makeFolder(projects, 'Missing Target Base')
    const sourceAdded = await service.add(source, store.version())
    const beforeVersion = sourceAdded.version
    for (const targetId of [sourceAdded.selectedId, 'missing-target', undefined]) {
      await assert.rejects(
        service.remove(sourceAdded.selectedId, beforeVersion, 'move-workspace', targetId),
        error => error.code === 'WORKSPACE_TARGET_INVALID' && mapWorkspaceError(error).status === 400,
      )
    }
    assert.deepEqual(chats.calls, [])
    assert.equal(store.exists(sourceAdded.selectedId), true)
    assert.equal(store.version(), beforeVersion)
    assert.equal(await readFile(join(source, 'keep.txt'), 'utf8'), 'keep invalid')
    assert.ok(await readdir(target))
  }

  {
    const chats = fakeChats()
    const service = serviceWith(store, chats)
    const source = await makeFolder(projects, 'Source Delete Chats', { 'keep.txt': 'keep delete' })
    const sourceAdded = await service.add(source, store.version())
    const before = await readdir(source)
    const removed = await service.remove(sourceAdded.selectedId, sourceAdded.version, 'delete-chats')
    assert.equal(
      removed.workspaces.some(item => item.id === sourceAdded.selectedId),
      false,
    )
    assert.deepEqual(chats.calls, [['deleteWorkspaceChats', sourceAdded.selectedId]])
    assert.deepEqual(await readdir(source), before)
    assert.equal(await readFile(join(source, 'keep.txt'), 'utf8'), 'keep delete')
  }
})

test('active requests block relink and remove with activeSessionId detail without changing state', async t => {
  const { projects, store } = await setup(t)
  const chats = fakeChats({
    activeRequestSessionId: async workspaceId => (workspaceId === 'default' ? undefined : 'chat-active-session'),
  })
  const service = serviceWith(store, chats)
  const source = await makeFolder(projects, 'Active Source')
  const other = await makeFolder(projects, 'Relink Target')
  const added = await service.add(source, 0)
  const callsBefore = chats.calls.length

  for (const operation of [
    () => service.relink(added.selectedId, other, added.version),
    () => service.remove(added.selectedId, added.version, 'delete-chats'),
  ]) {
    await assert.rejects(operation(), error => {
      assert.ok(error instanceof WorkspaceError)
      assert.equal(error.code, 'WORKSPACE_REQUEST_ACTIVE')
      assert.equal(error.detail.activeSessionId, 'chat-active-session')
      assert.deepEqual(mapWorkspaceError(error), {
        status: 409,
        code: 'WORKSPACE_REQUEST_ACTIVE',
        detail: { activeSessionId: 'chat-active-session' },
      })
      return true
    })
  }
  assert.equal(chats.calls.length, callsBefore)
  assert.equal(store.exists(added.selectedId), true)
  assert.equal(store.version(), added.version)
  assert.equal((await store.get(added.selectedId)).folder, await realpath(source))
  assert.equal((await realpath(other)) !== undefined, true)
})

test('default removal stays forbidden and workspace errors never expose folder paths', async t => {
  const { projects, store } = await setup(t)
  const service = serviceWith(store, fakeChats())
  const added = await service.add(await makeFolder(projects, 'Locked'), 0)
  const error = await service.remove('default', added.version).then(
    () => undefined,
    caught => caught,
  )
  assert.ok(error instanceof WorkspaceError)
  assert.equal(error.code, 'WORKSPACE_DEFAULT')
  assert.deepEqual(mapWorkspaceError(error), { status: 409, code: 'WORKSPACE_DEFAULT' })
  const mapped = mapWorkspaceError(new WorkspaceError('WORKSPACE_TARGET_INVALID', `path ${join(projects, 'Locked')}`))
  assert.equal(JSON.stringify(mapped).includes(projects), false)
})

test('workspace HTTP routes pick, reveal and delete using decoded bodies', async t => {
  const { projects, store } = await setup(t)
  const chats = fakeChats()
  const revealed = []
  const picked = await makeFolder(projects, 'Route Picked')
  const service = serviceWith(store, chats, {
    picker: { pick: async () => ({ cancelled: false, folder: picked }), close() {} },
    revealPath: async folder => {
      revealed.push(folder)
    },
  })
  const files = {
    list: async () => ({ entries: [], truncated: false }),
    search: async () => ({ entries: [], truncated: false }),
    preview: async () => ({ kind: 'text', contentType: 'text/plain', text: '', truncated: false }),
  }
  const host = await startHost({
    routes: [createWorkspaceRoutes(service, files)],
    mapApplicationFailure: mapWorkspaceError,
  })
  t.after(() => host.close())
  const call = async (path, method = 'GET', body) => {
    const response = await fetch(`${host.origin}/api/${path}`, {
      method,
      headers: {
        authorization: `Bearer ${host.token}`,
        ...(body === undefined ? {} : { 'content-type': 'application/json' }),
      },
      ...(body === undefined ? {} : { body: JSON.stringify(body) }),
    })
    return { status: response.status, data: await response.json() }
  }

  const pickResponse = await call('workspaces/pick-folder', 'POST')
  assert.equal(pickResponse.status, 200)
  assert.deepEqual(pickResponse.data, { cancelled: false, folder: await realpath(picked) })
  const added = await call('workspaces', 'POST', { folder: pickResponse.data.folder, expectedVersion: 0 })
  assert.equal(added.status, 200)
  const listed = await call('workspaces')
  const workspace = listed.data.workspaces.find(item => item.name === 'Route Picked')
  assert.ok(workspace)

  const reveal = await call(`workspaces/${workspace.id}/reveal`, 'POST', { path: 'C:\\evil' })
  assert.equal(reveal.status, 200)
  assert.deepEqual(reveal.data, { revealed: true })
  assert.deepEqual(revealed, [await realpath(picked)])

  const remove = await call(`workspaces/${workspace.id}`, 'DELETE', {
    expectedVersion: listed.data.version,
    chatAction: 'move-default',
  })
  assert.equal(remove.status, 200)
  assert.deepEqual(chats.calls, [['moveToDefault', workspace.id]])
  const bad = await call(`workspaces/${workspace.id}`, 'DELETE', {
    expectedVersion: listed.data.version,
    chatAction: 'move-workspace',
  })
  assert.equal(bad.status, 400)
  assert.equal(bad.data.error.code, 'INVALID_REQUEST')
})
