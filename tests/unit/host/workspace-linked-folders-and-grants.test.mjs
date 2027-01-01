/**
 * Tests: workspace linked folders (limit, duplicate and forbidden checks), multi-root SourceAccess,
 * read_external approval metadata and refusal guidance, workspace grants CRUD and delete cleanup,
 * and linked-folder workspace file browsing.
 * Environment: temporary folders, real SQLite workspace store and real attachment parser; HTTP route
 * and tool execution use the compiled Host modules.
 * Fault check: dropping the per-workspace limit, duplicate check, sensitive-path check, approval metadata,
 * grant idempotency, delete cleanup or linked-root resolution makes these tests fail.
 * Run: node --test tests/unit/host/workspace-linked-folders-and-grants.test.mjs
 * Expected values source: Wave 3 Gaps 5.5 and 3.4 (Task 07) specification.
 */
import assert from 'node:assert/strict'
import { mkdir, mkdtemp, readFile, rename, rm, symlink, writeFile } from 'node:fs/promises'
import { tmpdir } from 'node:os'
import { dirname, join } from 'node:path'
import { DatabaseSync } from 'node:sqlite'
import test from 'node:test'
import {
  AttachmentParser,
  createWorkspaceFileAccess,
  prepareSourceTools,
} from '../../../apps/host/lib/types/tools/index.js'
import { createSourceAccess } from '../../../apps/host/lib/types/tools/policy/source-access.js'
import { FolderPolicy } from '../../../apps/host/lib/types/modules/workspaces/folder-policy.js'
import { SqliteWorkspaceStore, WorkspaceFileService } from '../../../apps/host/lib/types/modules/workspaces/index.js'

const junctionType = process.platform === 'win32' ? 'junction' : 'dir'

async function setup(t, prefix = 'deckagent-linked-') {
  const dir = await mkdtemp(join(tmpdir(), prefix))
  const home = join(dir, 'home')
  const dataRoot = join(dir, 'data')
  const project = join(dir, 'project')
  const linked = join(dir, 'linked')
  const outside = join(dir, 'outside')
  await mkdir(home)
  await mkdir(dataRoot)
  await mkdir(project)
  await mkdir(linked)
  await mkdir(outside)
  const published = []
  const store = new SqliteWorkspaceStore({
    path: join(dataRoot, 'db', 'workspaces.sqlite'),
    home,
    dataRoot,
    publish: notice => published.push(notice),
  })
  const parser = new AttachmentParser()
  t.after(async () => {
    await parser.close()
    store.close()
    await rm(dir, { recursive: true, force: true })
  })
  const added = await store.add(project)
  return {
    dir,
    home,
    dataRoot,
    project,
    linked,
    outside,
    workspaceId: added.workspace.id,
    store,
    parser,
    published,
    access: createWorkspaceFileAccess(parser),
  }
}

async function makeFolder(parent, name) {
  const path = join(parent, name)
  await mkdir(path, { recursive: true })
  return path
}

function toolHarness(f, overrides = {}) {
  const reads = []
  const runs = {
    sourceCatalogue: () => [],
    researchSources: () => [],
    recordSourceRead(requestId, value) {
      reads.push({ requestId, ...value })
      return {
        sourceId: `source-${reads.length}`,
        version: reads.length,
        kind: value.kind,
        label: value.label,
        location: { kind: 'lines', start: 1, end: value.lineCount },
      }
    },
  }
  const approvals = []
  const options = {
    sessionId: 'chat-1',
    chats: { getInfo: async id => (id === 'chat-1' ? { workspaceId: f.workspaceId } : undefined) },
    attachmentRecords: {
      sent: () => [],
      get() {
        const error = new Error('ATTACHMENT_NOT_FOUND')
        error.code = 'ATTACHMENT_NOT_FOUND'
        throw error
      },
    },
    runs,
    registry: f.store,
    dataRoot: f.dataRoot,
    home: f.home,
    attachments: {
      async prepared() {
        throw new Error('unused')
      },
      async read() {
        throw new Error('unused')
      },
    },
    parser: f.parser,
    sourceKinds: ['workspace-files'],
    ...overrides.options,
  }
  const context = {
    owner: { kind: 'chat', id: 'chat-1' },
    requestId: 'req-1',
    signal: new AbortController().signal,
    approve: async step => {
      approvals.push(step)
      return overrides.approval ? overrides.approval(step) : { allowed: false }
    },
  }
  return { options, reads, approvals, context }
}

async function parseResult(result) {
  assert.equal(result.isError, false)
  return JSON.parse(result.content[0].text)
}

test('linked folders validate duplicates, forbidden folders and the 10 folder limit', async t => {
  const f = await setup(t, 'deckagent-linked-limit-')
  const linked = await makeFolder(f.dir, 'docs')
  const versionBefore = f.store.version()
  const added = await f.store.addLinkedFolder(f.workspaceId, linked, versionBefore)
  assert.equal(added.folderStatus, 'available')
  assert.equal(added.name, 'docs')
  assert.equal(f.store.version(), versionBefore + 1)
  assert.equal(
    f.published.some(notice => notice.topic === 'workspaces' && notice.version === f.store.version()),
    true,
  )

  await assert.rejects(f.store.addLinkedFolder(f.workspaceId, linked, f.store.version()), {
    code: 'WORKSPACE_LINKED_FOLDER_DUPLICATE',
  })
  await assert.rejects(f.store.addLinkedFolder(f.workspaceId, f.project, f.store.version()), {
    code: 'WORKSPACE_LINKED_FOLDER_DUPLICATE',
  })
  await mkdir(join(f.home, '.ssh'), { recursive: true })
  await assert.rejects(f.store.addLinkedFolder(f.workspaceId, '~/.ssh', f.store.version()), {
    code: 'WORKSPACE_FOLDER_REFUSED',
  })

  const otherRoot = await makeFolder(f.dir, 'ten')
  const target = await f.store.add(otherRoot)
  for (let index = 0; index < 10; index++) {
    const folder = await makeFolder(f.dir, `ten/linked-${index}`)
    const view =
      index === 0
        ? await f.store.addLinkedFolder(target.workspace.id, folder)
        : await f.store.addLinkedFolder(target.workspace.id, folder, f.store.version())
    assert.equal(view.folderStatus, 'available')
  }
  const eleventh = await makeFolder(f.dir, 'ten/linked-10')
  await assert.rejects(f.store.addLinkedFolder(target.workspace.id, eleventh, f.store.version()), {
    code: 'WORKSPACE_LINKED_FOLDER_LIMIT',
  })

  const view = await f.store.get(target.workspace.id)
  assert.equal(view.linkedFolders.length, 10)
  const listed = await f.store.list()
  assert.equal(listed.find(item => item.id === target.workspace.id).linkedFolders.length, 10)

  const toRemove = view.linkedFolders[0]
  f.store.removeLinkedFolder(target.workspace.id, toRemove.id, f.store.version())
  assert.equal((await f.store.get(target.workspace.id)).linkedFolders.length, 9)
  assert.throws(() => f.store.removeLinkedFolder(target.workspace.id, toRemove.id, f.store.version()), {
    code: 'WORKSPACE_LINKED_FOLDER_NOT_FOUND',
  })

  await assert.rejects(f.store.addLinkedFolder(f.workspaceId, await makeFolder(f.dir, 'stale'), 0), {
    code: 'WORKSPACES_STALE',
  })

  const moved = join(f.dir, 'linked-moved')
  await rename(linked, moved)
  assert.equal((await f.store.listLinkedFolders(f.workspaceId))[0].folderStatus, 'unreadable')
  await mkdir(linked)
  const status = await f.store.listLinkedFolders(f.workspaceId)
  assert.equal(status[0].folderStatus, 'different-folder')
})

test('multi-root SourceAccess reads linked files, blocks sensitive files and exposes linked folders in the manifest', async t => {
  const f = await setup(t, 'deckagent-linked-source-')
  await writeFile(join(f.project, 'root.txt'), 'root content\n')
  await writeFile(join(f.linked, 'doc.txt'), 'linked content\n')
  await writeFile(join(f.linked, '.env'), 'LINKED_SECRET=1\n')
  await writeFile(join(f.outside, 'secret.txt'), 'outside secret\n')
  await symlink(f.outside, join(f.linked, 'escape'), junctionType)

  const added = await f.store.addLinkedFolder(f.workspaceId, f.linked, f.store.version())
  const harness = toolHarness(f, {
    approval: async () => {
      throw new Error('linked files inside an active root need no approval')
    },
  })
  const tools = await prepareSourceTools(harness.options)
  const manifest = JSON.parse(tools.manifest)
  assert.deepEqual(manifest.linkedFolders, [{ name: added.name, path: added.folder }])

  const read = await parseResult(
    await tools.executor.execute('read_source', { path: `@linked/${added.name}/doc.txt` }, harness.context),
  )
  assert.equal(read.text, 'linked content\n')
  await assert.rejects(tools.executor.execute('read_source', { path: `@linked/${added.name}/.env` }, harness.context), {
    code: 'SOURCE_ACCESS_DENIED',
  })
  const byId = await parseResult(
    await tools.executor.execute('read_source', { path: `@linked/${added.id}/doc.txt` }, harness.context),
  )
  assert.equal(byId.text, 'linked content\n')

  const listed = await parseResult(
    await tools.executor.execute('list_sources', { path: `@linked/${added.name}` }, harness.context),
  )
  assert.deepEqual(listed.entries, [{ name: 'doc.txt', kind: 'file' }])
  const grep = await parseResult(
    await tools.executor.execute('search_sources', { query: 'linked', path: `@linked/${added.name}` }, harness.context),
  )
  assert.deepEqual(
    grep.matches.map(match => match.path),
    ['doc.txt'],
  )
  assert.equal(harness.approvals.length, 0)

  const external = await parseResult(
    await tools.executor.execute('read_external', { path: join(f.linked, 'doc.txt') }, harness.context),
  )
  assert.equal(external.text, 'linked content\n')
  assert.equal(external.source.kind, 'project-file')
  assert.equal(harness.approvals.length, 0)

  await assert.rejects(tools.executor.execute('read_external', { path: join(f.linked, '.env') }, harness.context), {
    code: 'SOURCE_ACCESS_DENIED',
  })
  await assert.rejects(
    tools.executor.execute('read_source', { path: `@linked/${added.name}/escape/secret.txt` }, harness.context),
    { code: 'SOURCE_OUTSIDE_WORKSPACE' },
  )

  const access = await createSourceAccess({
    root: f.project,
    linkedRoots: [{ id: added.id, name: added.name, path: added.folder }],
    deniedRoots: [],
  })
  const signal = new AbortController().signal
  const plan = await access.planRead(join(f.linked, 'doc.txt'), true, signal)
  assert.equal(plan.decision, 'allow')
  assert.equal(plan.target, `@linked/${added.name}/doc.txt`)
  await assert.rejects(access.readBytes(`@linked/${added.name}/.env`, false, signal), {
    code: 'SOURCE_ACCESS_DENIED',
  })

  await rename(f.linked, join(f.dir, 'linked-gone'))
  await mkdir(f.linked)
  await writeFile(join(f.linked, 'doc.txt'), 'different folder\n')
  await assert.rejects(access.readBytes(`@linked/${added.name}/doc.txt`, false, signal), {
    code: 'SOURCE_CHANGED',
  })
})

test('sensitive root folders are refused as workspaces and cannot be read through SourceAccess', async t => {
  const f = await setup(t, 'deckagent-sensitive-root-')
  const gitFolder = join(f.dir, '.git')
  const envFolder = join(f.dir, '.env')
  await mkdir(gitFolder, { recursive: true })
  await mkdir(envFolder, { recursive: true })
  await writeFile(join(gitFolder, 'config'), '[core]\nrepositoryformatversion = 0\n')
  await writeFile(join(envFolder, 'secret'), 'SECRET=hidden\n')

  const policy = new FolderPolicy({ home: f.home, dataRoot: f.dataRoot })
  assert.equal(policy.refusal(gitFolder)?.reason, 'sensitive-folder')
  assert.equal(policy.refusal(envFolder)?.reason, 'sensitive-folder')
  await assert.rejects(f.store.addLinkedFolder(f.workspaceId, gitFolder, f.store.version()), {
    code: 'WORKSPACE_FOLDER_REFUSED',
  })
  await assert.rejects(f.store.addLinkedFolder(f.workspaceId, envFolder, f.store.version()), {
    code: 'WORKSPACE_FOLDER_REFUSED',
  })
  await assert.rejects(f.store.add(gitFolder), { code: 'WORKSPACE_FOLDER_REFUSED' })

  const signal = new AbortController().signal
  const gitAccess = await createSourceAccess({ root: gitFolder, deniedRoots: [] })
  await assert.rejects(gitAccess.planRead('config', false, signal), { code: 'SOURCE_ACCESS_DENIED' })
  await assert.rejects(gitAccess.readBytes('config', false, signal), { code: 'SOURCE_ACCESS_DENIED' })
  const linkedGitAccess = await createSourceAccess({
    root: f.project,
    linkedRoots: [{ id: 'linked-git', name: '.git', path: gitFolder }],
    deniedRoots: [],
  })
  await assert.rejects(linkedGitAccess.readBytes('@linked/linked-git/config', false, signal), {
    code: 'SOURCE_ACCESS_DENIED',
  })
})

test('read_external refusal returns guidance and approval metadata with folderPath', async t => {
  const f = await setup(t, 'deckagent-linked-refusal-')
  const outsideFile = join(f.outside, 'notes.txt')
  await writeFile(outsideFile, 'outside notes\n')
  const harness = toolHarness(f, {
    approval: async () => ({ allowed: false, guidance: 'Ask the user for the project folder.' }),
  })
  const tools = await prepareSourceTools(harness.options)
  const refused = await tools.executor.execute('read_external', { path: outsideFile }, harness.context)
  assert.equal(refused.isError, true)
  assert.equal(refused.content[0].text, 'STEP_REFUSED: Ask the user for the project folder.')
  assert.equal(harness.approvals.length, 1)
  const step = harness.approvals[0]
  assert.equal(step.operation, 'read-file')
  assert.equal(step.reason, 'Read a file outside the workspace folders of this chat.')
  assert.equal(step.scopeKey, `read-file:${dirname(outsideFile)}`)
  assert.equal(step.readOnlyHint, true)
  assert.equal(step.metadata.folderPath, dirname(outsideFile))
  assert.equal(step.target, outsideFile)
  assert.match(step.key, /^[a-f0-9]{64}$/)

  const item = await readFile(outsideFile, 'utf8')
  assert.equal(item, 'outside notes\n')
})

test('workspace grants are idempotent and workspace removal deletes linked folders and grants', async t => {
  const f = await setup(t, 'deckagent-linked-grants-')
  const other = await makeFolder(f.dir, 'extra')
  await f.store.addLinkedFolder(f.workspaceId, other, f.store.version())

  const first = f.store.addGrant(f.workspaceId, 'read-file', 'read-file:C:/Secret')
  const same = f.store.addGrant(f.workspaceId, 'read-file', 'read-file:C:/Secret')
  assert.equal(same.id, first.id)
  assert.equal(f.store.hasGrant(f.workspaceId, 'read-file', 'read-file:C:/Secret'), true)
  const second = f.store.addGrant(f.workspaceId, 'web-fetch', 'web-fetch:example.org')
  assert.equal(f.store.listGrants(f.workspaceId).length, 2)
  assert.equal(f.store.revokeGrant(f.workspaceId, second.id, f.store.version()), true)
  assert.equal(f.store.hasGrant(f.workspaceId, 'web-fetch', 'web-fetch:example.org'), false)
  assert.throws(() => f.store.revokeGrant(f.workspaceId, second.id), {
    code: 'WORKSPACE_GRANT_NOT_FOUND',
  })
  assert.equal(f.store.listGrants(f.workspaceId).length, 1)

  const beforeRemove = f.store.version()
  await f.store.remove(f.workspaceId, beforeRemove)
  await assert.rejects(f.store.get(f.workspaceId), { code: 'WORKSPACE_NOT_FOUND' })
  assert.equal(f.store.hasGrant(f.workspaceId, 'read-file', 'read-file:C:/Secret'), false)
  const db = new DatabaseSync(join(f.dataRoot, 'db', 'workspaces.sqlite'))
  try {
    const linkedRows = db
      .prepare('SELECT COUNT(*) AS count FROM workspace_linked_folders WHERE workspace_id = ?')
      .get(f.workspaceId)
    const grantRows = db
      .prepare('SELECT COUNT(*) AS count FROM workspace_grants WHERE workspace_id = ?')
      .get(f.workspaceId)
    assert.equal(Number(linkedRows.count), 0)
    assert.equal(Number(grantRows.count), 0)
  } finally {
    db.close()
  }
})

test('WorkspaceFileService browses linked folders with sensitive-file and symlink blocking', async t => {
  const f = await setup(t, 'deckagent-linked-files-')
  await writeFile(join(f.linked, 'readme.md'), '# Linked readme\n')
  await writeFile(join(f.linked, '.env'), 'SECRET=linked\n')
  await writeFile(join(f.outside, 'secret.txt'), 'outside secret\n')
  await symlink(f.outside, join(f.linked, 'escape'), junctionType)
  const added = await f.store.addLinkedFolder(f.workspaceId, f.linked, f.store.version())
  const service = new WorkspaceFileService(f.store, f.access)

  const listed = await service.list(f.workspaceId, '', added.id)
  assert.deepEqual(
    listed.entries.map(entry => entry.path),
    ['readme.md'],
  )
  const searched = await service.search(f.workspaceId, 'SECRET', undefined, added.id)
  assert.deepEqual(searched.entries, [])
  const preview = await service.preview(f.workspaceId, 'readme.md', added.id)
  assert.equal(preview.text, '# Linked readme\n')
  await assert.rejects(service.preview(f.workspaceId, '.env', added.id), {
    code: 'WORKSPACE_FILE_FORBIDDEN',
  })
  await assert.rejects(service.preview(f.workspaceId, 'escape/secret.txt', added.id), {
    code: 'WORKSPACE_FILE_FORBIDDEN',
  })
  await assert.rejects(service.list(f.workspaceId, '', 'linked-missing'), {
    code: 'WORKSPACE_LINKED_FOLDER_NOT_FOUND',
  })
  const primary = await service.list(f.workspaceId, '')
  assert.equal(primary.entries.length, 0)
})
