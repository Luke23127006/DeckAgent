/**
 * Tests: sensitive file blocking, .gitignore and default ignored directories, hardlink/internal-symlink
 * policy, cyclic traversal guard, AttachmentParser-backed read_source with cursors, find_sources/search_sources
 * caps, read-only workspace file HTTP routes and readByAgent badges.
 * Environment: Node test runner with temporary folders, a real SQLite workspace store and the real attachment
 * parser worker; only the Host process seams (chats/runs/tools context) are in-memory fixtures.
 * Fault check: removing any sensitive blocklist rule, symlink escape check, cycle guard, ignore rule, cursor
 * slice, result cap or HTTP route validation makes one of these tests fail.
 * Run: node --test tests/unit/host/workspace-files-and-tools.test.mjs
 * Expected values source: Wave 2 Task 05 contract (Decision D4 and bounded workspace file caps).
 */
import assert from 'node:assert/strict'
import { copyFile, link, mkdir, mkdtemp, rm, symlink, writeFile } from 'node:fs/promises'
import { tmpdir } from 'node:os'
import { join } from 'node:path'
import { fileURLToPath } from 'node:url'
import test from 'node:test'
import { startHost } from '../../../apps/host/lib/types/http/start-host.js'
import {
  AttachmentParser,
  createWorkspaceFileAccess,
  prepareSourceTools,
} from '../../../apps/host/lib/types/tools/index.js'
import { createSourceAccess } from '../../../apps/host/lib/types/tools/policy/source-access.js'
import {
  SqliteWorkspaceStore,
  WorkspaceFileService,
  WorkspaceService,
  createWorkspaceRoutes,
  mapWorkspaceError,
} from '../../../apps/host/lib/types/modules/workspaces/index.js'

const fixture = name => fileURLToPath(new URL(`../../fixtures/host/attachments/${name}`, import.meta.url))
const junctionType = process.platform === 'win32' ? 'junction' : 'dir'

async function setup(t) {
  const dir = await mkdtemp(join(tmpdir(), 'deckagent-workspace-files-'))
  const home = join(dir, 'home')
  const dataRoot = join(dir, 'data')
  const project = join(dir, 'project')
  const outside = join(dir, 'outside')
  await mkdir(home)
  await mkdir(dataRoot)
  await mkdir(project)
  await mkdir(outside)
  const store = new SqliteWorkspaceStore({
    path: join(dataRoot, 'db', 'workspaces.sqlite'),
    home,
    dataRoot,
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
    outside,
    folder: added.workspace.folder,
    workspaceId: added.workspace.id,
    store,
    parser,
    access: createWorkspaceFileAccess(parser),
  }
}

function toolOptions(f, overrides = {}) {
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
  const options = {
    sessionId: 'chat-1',
    chats: {
      getInfo: async id => (id === 'chat-1' ? { workspaceId: f.workspaceId } : undefined),
    },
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
    ...overrides,
  }
  const context = {
    owner: { kind: 'chat', id: 'chat-1' },
    requestId: 'req-1',
    signal: new AbortController().signal,
    approve: async () => false,
  }
  return { options, reads, context }
}

async function parseText(result) {
  assert.equal(result.isError, false)
  return JSON.parse(result.content[0].text)
}

async function writeTree(root, files) {
  for (const [relative, content] of Object.entries(files)) {
    const full = join(root, relative)
    await mkdir(join(full, '..'), { recursive: true })
    await writeFile(full, content)
  }
}

test('sensitive files stay invisible in list, search, find and grep and are rejected by read and preview', async t => {
  const f = await setup(t)
  await writeTree(f.project, {
    '.env': 'SECRET=1\n',
    '.env.local': 'SECRET=2\n',
    'secret.pem': 'SECRET PEM\n',
    'priv.key': 'SECRET KEY\n',
    '.git/config': '[core]\nsecret\n',
    id_rsa: 'SECRET RSA\n',
    '.npmrc': '//registry.npmjs.org/:_authToken=SECRET\n',
    'visible.txt': 'visible content\n',
  })
  await symlink(join(f.project, '.git'), join(f.project, 'git-link'), junctionType)
  await writeFile(join(f.outside, '.env'), 'OUTSIDE SECRET\n')

  const harness = toolOptions(f)
  const tools = await prepareSourceTools(harness.options)
  const listed = await parseText(await tools.executor.execute('list_sources', { path: '' }, harness.context))
  assert.deepEqual(listed.entries, [{ name: 'visible.txt', kind: 'file' }])

  const found = await parseText(await tools.executor.execute('find_sources', { pattern: '**/*' }, harness.context))
  assert.deepEqual(found.paths, ['visible.txt'])

  const searched = await parseText(await tools.executor.execute('search_sources', { query: 'SECRET' }, harness.context))
  assert.deepEqual(searched.matches, [])

  await assert.rejects(tools.executor.execute('read_source', { path: '.env' }, harness.context), {
    code: 'SOURCE_ACCESS_DENIED',
  })
  await assert.rejects(tools.executor.execute('read_source', { path: 'secret.pem' }, harness.context), {
    code: 'SOURCE_ACCESS_DENIED',
  })
  await assert.rejects(tools.executor.execute('read_external', { path: join(f.outside, '.env') }, harness.context), {
    code: 'SOURCE_ACCESS_DENIED',
  })
  await assert.rejects(tools.executor.execute('read_source', { path: '.git/config' }, harness.context), {
    code: 'SOURCE_ACCESS_DENIED',
  })
  await assert.rejects(tools.executor.execute('read_source', { path: 'git-link/config' }, harness.context), {
    code: 'SOURCE_ACCESS_DENIED',
  })

  const access = await createSourceAccess({ root: f.folder, deniedRoots: [] })
  const signal = new AbortController().signal
  const directList = await access.list('', signal)
  assert.deepEqual(
    directList.entries.map(entry => entry.name),
    ['visible.txt'],
  )
  await assert.rejects(access.planRead('.env', false, signal), { code: 'SOURCE_ACCESS_DENIED' })
  await assert.rejects(f.access.preview(f.folder, '.env', signal), { code: 'WORKSPACE_FILE_FORBIDDEN' })
  await assert.rejects(f.access.preview(f.folder, 'secret.pem', signal), { code: 'WORKSPACE_FILE_FORBIDDEN' })
  await assert.rejects(f.access.preview(f.folder, '.git/config', signal), {
    code: 'WORKSPACE_FILE_FORBIDDEN',
  })
})

test('.gitignore rules, nested ignore files and default ignored directories filter all traversals', async t => {
  const f = await setup(t)
  await writeTree(f.project, {
    '.gitignore': '# comments\n*.log\n!important.log\nbuild/\ndocs/**/*.tmp\n/root-ignored.txt\n',
    'keep.md': 'needle keep\n',
    'ignored.log': 'needle ignored\n',
    'important.log': 'needle important\n',
    'root-ignored.txt': 'needle root\n',
    'build/output.txt': 'needle build\n',
    'node_modules/pkg/index.js': 'needle modules\n',
    '.git/config': 'needle git\n',
    '.vscode/settings.json': 'needle vscode\n',
    'dist/bundle.js': 'needle dist\n',
    'docs/a/b.tmp': 'needle tmp\n',
    'docs/a/keep.md': 'needle docs\n',
    'nested/.gitignore': 'local-ignore.txt\n',
    'nested/local-ignore.txt': 'needle nested ignored\n',
    'nested/keep.txt': 'needle nested keep\n',
  })

  const harness = toolOptions(f)
  const tools = await prepareSourceTools(harness.options)
  const listed = await parseText(await tools.executor.execute('list_sources', { path: '' }, harness.context))
  const names = listed.entries.map(entry => entry.name)
  assert.equal(names.includes('.gitignore'), true)
  assert.equal(names.includes('keep.md'), true)
  assert.equal(names.includes('important.log'), true)
  assert.equal(names.includes('ignored.log'), false)
  assert.equal(names.includes('root-ignored.txt'), false)
  assert.equal(names.includes('build'), false)
  assert.equal(names.includes('node_modules'), false)
  assert.equal(names.includes('.git'), false)
  assert.equal(names.includes('.vscode'), false)
  assert.equal(names.includes('dist'), false)
  assert.equal(listed.entries[0].kind, 'directory', 'Directories sort before files')

  const nestedList = await parseText(await tools.executor.execute('list_sources', { path: 'nested' }, harness.context))
  assert.deepEqual(
    nestedList.entries.map(entry => entry.name),
    ['.gitignore', 'keep.txt'],
  )

  const logs = await parseText(await tools.executor.execute('find_sources', { pattern: '**/*.log' }, harness.context))
  assert.deepEqual(logs.paths, ['important.log'])

  const all = await parseText(await tools.executor.execute('find_sources', { pattern: '**/*' }, harness.context))
  assert.equal(all.paths.includes('build/output.txt'), false)
  assert.equal(all.paths.includes('node_modules/pkg/index.js'), false)
  assert.equal(all.paths.includes('docs/a/b.tmp'), false)
  assert.equal(all.paths.includes('nested/local-ignore.txt'), false)
  assert.equal(all.paths.includes('nested/keep.txt'), true)

  const grep = await parseText(await tools.executor.execute('search_sources', { query: 'needle' }, harness.context))
  assert.deepEqual(
    grep.matches.map(match => match.path),
    ['docs/a/keep.md', 'important.log', 'keep.md', 'nested/keep.txt'],
  )
})

test('hardlinks and internal symlinks read, escaping symlinks are refused and cyclic links terminate', async t => {
  const f = await setup(t)
  await writeTree(f.project, {
    'notes.md': 'hardlink content\n',
    'sub/inside.md': 'inside content\n',
  })
  await writeFile(join(f.outside, 'secret.txt'), 'outside secret\n')
  await link(join(f.project, 'notes.md'), join(f.project, 'hard.md'))
  await symlink(join(f.project, 'sub'), join(f.project, 'linked'), junctionType)
  await symlink(f.outside, join(f.project, 'escape'), junctionType)
  await symlink(join(f.project, 'sub'), join(f.project, 'sub', 'loop'), junctionType)

  const harness = toolOptions(f)
  const tools = await prepareSourceTools(harness.options)
  const hard = await parseText(await tools.executor.execute('read_source', { path: 'hard.md' }, harness.context))
  assert.equal(hard.text, 'hardlink content\n')
  const linked = await parseText(
    await tools.executor.execute('read_source', { path: 'linked/inside.md' }, harness.context),
  )
  assert.equal(linked.text, 'inside content\n')

  await assert.rejects(tools.executor.execute('read_source', { path: 'escape/secret.txt' }, harness.context), {
    code: 'SOURCE_OUTSIDE_WORKSPACE',
  })
  const access = await createSourceAccess({ root: f.folder, deniedRoots: [] })
  await assert.rejects(access.planRead('escape/secret.txt', false, new AbortController().signal), {
    code: 'SOURCE_OUTSIDE_WORKSPACE',
  })
  const listed = await access.list('', new AbortController().signal)
  assert.equal(
    listed.entries.some(entry => entry.name === 'escape'),
    false,
  )

  const signal = AbortSignal.timeout(5000)
  const found = await access.find('**/*', '', signal)
  assert.ok(found.paths.some(path => path.endsWith('notes.md')))
  assert.ok(found.paths.some(path => path.endsWith('inside.md')))
  assert.equal(
    found.paths.some(path => path.includes('loop')),
    false,
  )
  const grep = await access.grep('content', { limit: 10 }, signal)
  assert.ok(grep.matches.length > 0)
  assert.equal(
    grep.matches.some(match => match.path.includes('loop')),
    false,
  )
})

test('read_source parses rich workspace documents and slices large text with cursors while recording reads', async t => {
  const f = await setup(t)
  await copyFile(fixture('plain.pdf'), join(f.project, 'doc.pdf'))
  await copyFile(fixture('generated.docx'), join(f.project, 'report.docx'))
  await copyFile(fixture('generated.pptx'), join(f.project, 'slides.pptx'))
  await copyFile(fixture('sample.png'), join(f.project, 'image.png'))
  await writeFile(join(f.project, 'large.txt'), 'a'.repeat(300_000))
  await writeFile(join(f.project, 'small.txt'), 'b'.repeat(20_000))

  const harness = toolOptions(f)
  const tools = await prepareSourceTools(harness.options)

  const pdfFirst = await parseText(await tools.executor.execute('read_source', { path: 'doc.pdf' }, harness.context))
  assert.match(pdfFirst.text, /Page 1 evidence/)
  assert.equal(pdfFirst.nextCursor, '1:0')
  assert.equal(pdfFirst.source.kind, 'project-file')
  assert.equal(pdfFirst.completeness, 'partial')
  const pdfSecond = await parseText(
    await tools.executor.execute('read_source', { path: 'doc.pdf', cursor: pdfFirst.nextCursor }, harness.context),
  )
  assert.match(pdfSecond.text, /Page 2 evidence/)
  assert.equal(harness.reads.at(-1).kind, 'project-file')
  assert.equal(harness.reads.at(-1).label, 'doc.pdf')

  const docx = await parseText(await tools.executor.execute('read_source', { path: 'report.docx' }, harness.context))
  assert.match(docx.text, /Cell A/)
  assert.ok(docx.omitted.some(item => item.code === 'DOCUMENT_FEATURES_NOT_EXTRACTED'))

  const pptxFirst = await parseText(
    await tools.executor.execute('read_source', { path: 'slides.pptx' }, harness.context),
  )
  assert.match(pptxFirst.text, /Slide one/)
  const pptxSecond = await parseText(
    await tools.executor.execute('read_source', { path: 'slides.pptx', cursor: pptxFirst.nextCursor }, harness.context),
  )
  assert.match(pptxSecond.text, /Slide two/)

  const image = await tools.executor.execute('read_source', { path: 'image.png' }, harness.context)
  assert.equal(image.content[1].type, 'image')
  assert.equal(image.content[1].mimeType, 'image/png')
  const imageMeta = JSON.parse(image.content[0].text)
  assert.equal(imageMeta.source.kind, 'project-file')
  assert.ok(imageMeta.width > 0)

  const textFirst = await parseText(await tools.executor.execute('read_source', { path: 'large.txt' }, harness.context))
  assert.equal(textFirst.text.length, 16_384)
  assert.equal(textFirst.nextCursor, '0:16384')
  assert.equal(textFirst.completeness, 'partial')
  const textSecond = await parseText(
    await tools.executor.execute('read_source', { path: 'large.txt', cursor: textFirst.nextCursor }, harness.context),
  )
  assert.equal(textSecond.text.length, 16_384)
  assert.equal(textSecond.completeness, 'partial')
  assert.equal(textSecond.nextCursor, '0:32768')
  const small = await parseText(await tools.executor.execute('read_source', { path: 'small.txt' }, harness.context))
  assert.equal(small.text.length, 20_000)
  assert.equal(small.completeness, 'complete')
  assert.equal(small.nextCursor, undefined)
  assert.equal(harness.reads.at(-1).label, 'small.txt')
  assert.equal(
    harness.reads.every(item => item.kind === 'project-file'),
    true,
  )
  await assert.rejects(
    tools.executor.execute('read_source', { path: 'small.txt', cursor: '0:99999' }, harness.context),
    { code: 'SOURCE_ARGUMENTS_INVALID' },
  )
})

test('find_sources and search_sources enforce depth, result caps and binary or large-file exclusions', async t => {
  const f = await setup(t)
  await writeTree(f.project, {
    'docs/guide.md': 'guide\n',
    'docs/readme.md': 'readme revenue\n',
    'root.md': 'root\n',
    'bytes/binary.dat': Buffer.concat([Buffer.from('binsecret\0'), Buffer.alloc(64, 0)]).toString('latin1'),
    'bytes/big.txt': '',
    'bytes/case.txt': 'line one\nONLYCASE revenue\n',
    'bytes/long.txt': `${'x'.repeat(300)}revenue\n`,
    'bytes/hits.txt': Array.from({ length: 150 }, (_, index) => `line ${index} Revenue`).join('\n'),
  })
  const big = Buffer.alloc(513 * 1024, 'a')
  big.write('bigsecret', 0)
  await writeFile(join(f.project, 'bytes', 'big.txt'), big)
  await writeFile(join(f.project, 'bytes', 'binary.dat'), Buffer.from('binsecret\0binary', 'utf8'))
  const deepPath = join('deep', ...Array.from({ length: 13 }, (_, index) => `d${index}`), 'hidden.md')
  await writeTree(f.project, {
    [deepPath]: 'deep hidden\n',
    'deep/ok.md': 'ok\n',
  })
  const manyDir = join(f.project, 'many')
  await mkdir(manyDir, { recursive: true })
  await Promise.all(
    Array.from({ length: 205 }, (_, index) =>
      writeFile(join(manyDir, `f${String(index).padStart(3, '0')}.md`), 'many\n'),
    ),
  )

  const harness = toolOptions(f)
  const tools = await prepareSourceTools(harness.options)
  const docs = await parseText(
    await tools.executor.execute('find_sources', { pattern: '**/*.md', path: 'docs' }, harness.context),
  )
  assert.deepEqual(docs.paths, ['docs/guide.md', 'docs/readme.md'])
  assert.equal(docs.truncated, false)

  const capped = await parseText(
    await tools.executor.execute('find_sources', { pattern: '**/*.md', path: 'many' }, harness.context),
  )
  assert.equal(capped.paths.length, 200)
  assert.equal(capped.truncated, true)
  assert.equal(capped.paths[0], 'many/f000.md')
  assert.equal(capped.paths.at(-1), 'many/f199.md')
  assert.deepEqual(capped.paths, capped.paths.toSorted())

  const deep = await parseText(
    await tools.executor.execute('find_sources', { pattern: '**/*.md', path: 'deep' }, harness.context),
  )
  assert.deepEqual(deep.paths, ['deep/ok.md'])
  assert.equal(deep.truncated, true)

  const grepCapped = await parseText(
    await tools.executor.execute('search_sources', { query: 'revenue', path: 'bytes' }, harness.context),
  )
  assert.equal(grepCapped.matches.length, 100)
  assert.equal(grepCapped.truncated, true)
  assert.equal(
    grepCapped.matches.every(match => match.text.length <= 240),
    true,
  )
  assert.equal(
    grepCapped.matches.some(match => match.path.endsWith('big.txt')),
    false,
  )
  assert.equal(
    grepCapped.matches.some(match => match.path.endsWith('binary.dat')),
    false,
  )

  const onlyCase = await parseText(
    await tools.executor.execute('search_sources', { query: 'onlycase' }, harness.context),
  )
  assert.deepEqual(onlyCase.matches, [{ path: 'bytes/case.txt', line: 2, text: 'ONLYCASE revenue' }])
  for (const query of ['bigsecret', 'binsecret']) {
    const skipped = await parseText(await tools.executor.execute('search_sources', { query }, harness.context))
    assert.deepEqual(skipped.matches, [])
  }
  const longMatch = await parseText(
    await tools.executor.execute(
      'search_sources',
      { query: 'revenue', path: 'bytes', glob: 'long.txt' },
      harness.context,
    ),
  )
  assert.equal(longMatch.matches.length, 1)
  assert.equal(longMatch.matches[0].text.length, 240)
  await assert.rejects(tools.executor.execute('read_source', { path: 'bytes/binary.dat' }, harness.context), {
    code: 'SOURCE_UNREADABLE',
  })
})

test('list_sources caps a directory at 500 entries and find terminates past the 10,000-entry walk cap', async t => {
  const f = await setup(t)
  const large = join(f.project, 'large')
  await mkdir(large, { recursive: true })
  await Promise.all(
    Array.from({ length: 510 }, (_, index) =>
      writeFile(join(large, `file-${String(index).padStart(4, '0')}.txt`), 'x'),
    ),
  )
  const walk = join(f.project, 'walk')
  await mkdir(walk, { recursive: true })
  for (let start = 0; start < 10_050; start += 500) {
    await Promise.all(
      Array.from({ length: Math.min(500, 10_050 - start) }, (_, offset) =>
        writeFile(join(walk, `w-${String(start + offset).padStart(5, '0')}.txt`), ''),
      ),
    )
  }

  const harness = toolOptions(f)
  const tools = await prepareSourceTools(harness.options)
  const listed = await parseText(await tools.executor.execute('list_sources', { path: 'large' }, harness.context))
  assert.equal(listed.entries.length, 500)
  assert.equal(listed.truncated, true)
  assert.equal(listed.entries[0].name, 'file-0000.txt')
  assert.deepEqual(
    listed.entries.map(entry => entry.name),
    listed.entries.map(entry => entry.name).toSorted(),
  )

  const walked = await parseText(
    await tools.executor.execute('find_sources', { pattern: '**/*.txt', path: 'walk' }, harness.context),
  )
  assert.equal(walked.paths.length, 200)
  assert.equal(walked.truncated, true)
  assert.equal(walked.paths[0], 'walk/w-00000.txt')
  assert.equal(walked.paths.at(-1), 'walk/w-00199.txt')
})

test('workspace file HTTP routes return sorted list, search, preview and mapped errors with readByAgent', async t => {
  const f = await setup(t)
  await writeTree(f.project, {
    '.env': 'SECRET=1\n',
    'notes.md': '# Notes\n',
    'empty.txt': '',
    'docs/guide.md': '# Guide\n',
    'binary.bin': Buffer.from([0, 1, 2, 3]).toString('latin1'),
    'long.txt': 'y'.repeat(70 * 1024),
  })
  await copyFile(fixture('plain.pdf'), join(f.project, 'doc.pdf'))
  await copyFile(fixture('generated.docx'), join(f.project, 'report.docx'))
  await copyFile(fixture('sample.png'), join(f.project, 'image.png'))
  const large = join(f.project, 'large')
  await mkdir(large, { recursive: true })
  await Promise.all(
    Array.from({ length: 505 }, (_, index) => writeFile(join(large, `f-${String(index).padStart(4, '0')}.txt`), 'x')),
  )

  const fileService = new WorkspaceFileService(f.store, f.access, {
    readByAgent: async workspaceId => (workspaceId === f.workspaceId ? ['notes.md'] : []),
  })
  const workspaceService = new WorkspaceService(
    f.store,
    {
      activeRequestSessionId: async () => undefined,
      moveToDefault: async () => {},
      moveToWorkspace: async () => {},
      deleteWorkspaceChats: async () => {},
    },
    { picker: { pick: async () => ({ cancelled: true }), close() {} }, revealPath: async () => {} },
  )
  const host = await startHost({
    routes: [createWorkspaceRoutes(workspaceService, fileService)],
    mapApplicationFailure: mapWorkspaceError,
  })
  t.after(() => host.close())
  const call = async (path, body) => {
    const response = await fetch(`${host.origin}/api/workspaces/${path}`, {
      method: 'POST',
      headers: {
        authorization: `Bearer ${host.token}`,
        'content-type': 'application/json',
      },
      body: JSON.stringify(body),
    })
    return { status: response.status, data: await response.json() }
  }

  const list = await call(`${f.workspaceId}/files/list`, {})
  assert.equal(list.status, 200)
  assert.equal(list.data.workspaceId, f.workspaceId)
  assert.equal(list.data.path, '')
  assert.equal(list.data.truncated, false)
  assert.equal(list.data.entries[0].name, 'docs')
  assert.equal(list.data.entries[0].kind, 'directory')
  const notes = list.data.entries.find(entry => entry.path === 'notes.md')
  assert.equal(notes.readByAgent, true)
  assert.equal(
    list.data.entries.some(entry => entry.name === '.env'),
    false,
  )
  const sortedNames = list.data.entries.map(entry => `${entry.kind}:${entry.name}`)
  assert.deepEqual(sortedNames, sortedNames.toSorted())

  const nested = await call(`${f.workspaceId}/files/list`, { path: 'docs' })
  assert.equal(nested.status, 200)
  assert.deepEqual(
    nested.data.entries.map(entry => entry.path),
    ['docs/guide.md'],
  )

  const capped = await call(`${f.workspaceId}/files/list`, { path: 'large' })
  assert.equal(capped.status, 200)
  assert.equal(capped.data.entries.length, 500)
  assert.equal(capped.data.truncated, true)

  const search = await call(`${f.workspaceId}/files/search`, { query: 'NOTES' })
  assert.equal(search.status, 200)
  assert.deepEqual(
    search.data.entries.map(entry => [entry.path, entry.readByAgent]),
    [['notes.md', true]],
  )
  const guide = await call(`${f.workspaceId}/files/search`, { query: 'guide' })
  assert.deepEqual(
    guide.data.entries.map(entry => entry.path),
    ['docs/guide.md'],
  )
  const folder = await call(`${f.workspaceId}/files/search`, { query: 'DOCS' })
  assert.equal(folder.status, 200)
  assert.deepEqual(
    folder.data.entries.map(entry => [entry.path, entry.kind]),
    [
      ['docs', 'directory'],
      ['docs/guide.md', 'file'],
    ],
  )

  const text = await call(`${f.workspaceId}/files/preview`, { path: 'notes.md' })
  assert.equal(text.status, 200)
  assert.equal(text.data.kind, 'text')
  assert.equal(text.data.text, '# Notes\n')
  assert.equal(text.data.truncated, false)

  const empty = await call(`${f.workspaceId}/files/preview`, { path: 'empty.txt' })
  assert.equal(empty.status, 200)
  assert.equal(empty.data.kind, 'text')
  assert.equal(empty.data.text, '')
  assert.equal(empty.data.truncated, false)

  const long = await call(`${f.workspaceId}/files/preview`, { path: 'long.txt' })
  assert.equal(long.status, 200)
  assert.equal(long.data.truncated, true)
  assert.ok(Buffer.byteLength(long.data.text) <= 64 * 1024)

  const pdf = await call(`${f.workspaceId}/files/preview`, { path: 'doc.pdf' })
  assert.equal(pdf.status, 200)
  assert.equal(pdf.data.kind, 'text')
  assert.match(pdf.data.text, /Page 1 evidence/)
  assert.ok(pdf.data.omitted.includes('VISUAL_CONTENT_NOT_EXTRACTED'))

  const docx = await call(`${f.workspaceId}/files/preview`, { path: 'report.docx' })
  assert.equal(docx.status, 200)
  assert.match(docx.data.text, /Cell A/)
  assert.ok(docx.data.omitted.includes('DOCUMENT_FEATURES_NOT_EXTRACTED'))

  const image = await call(`${f.workspaceId}/files/preview`, { path: 'image.png' })
  assert.equal(image.status, 200)
  assert.equal(image.data.kind, 'image')
  assert.equal(image.data.contentType, 'image/png')
  assert.deepEqual([...Buffer.from(image.data.imageBase64, 'base64').subarray(0, 8)], [137, 80, 78, 71, 13, 10, 26, 10])

  const forbidden = await call(`${f.workspaceId}/files/preview`, { path: '.env' })
  assert.equal(forbidden.status, 403)
  assert.equal(forbidden.data.error.code, 'WORKSPACE_FILE_FORBIDDEN')

  const missing = await call(`${f.workspaceId}/files/preview`, { path: 'missing.txt' })
  assert.equal(missing.status, 404)
  assert.equal(missing.data.error.code, 'WORKSPACE_FILE_NOT_FOUND')

  const binary = await call(`${f.workspaceId}/files/preview`, { path: 'binary.bin' })
  assert.equal(binary.status, 422)
  assert.equal(binary.data.error.code, 'WORKSPACE_FILE_UNREADABLE')

  const noFolder = await call('default/files/list', {})
  assert.equal(noFolder.status, 409)
  assert.equal(noFolder.data.error.code, 'WORKSPACE_FILE_UNREADABLE')

  const unknown = await call('missing-workspace/files/list', {})
  assert.equal(unknown.status, 404)
  assert.equal(unknown.data.error.code, 'WORKSPACE_NOT_FOUND')

  await assert.rejects(fileService.preview(f.workspaceId, 'binary.bin'), {
    code: 'WORKSPACE_FILE_UNREADABLE',
  })
})
