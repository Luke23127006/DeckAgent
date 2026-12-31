/**
 * Tests expanded attachment formats, seven-day SQLite draft/attachment recovery, concurrent server-serialized
 * uploads, per-chat bulk cleanup and the narrow inline prepared-content reader.
 * Environment: real `AttachmentParser` workers, real `sharp` encoders, real `ChatDatabase`/`SqliteDraftStore` in
 * temporary directories, and a real loopback Host for multipart uploads. The parser boundary is doubled only in the
 * preparation-cancellation and legacy expectedRevision tests.
 * Run: `pnpm build && node --test tests/unit/host/attachment-formats-and-uploads.test.mjs`.
 * Fault check: removing the xlsx caps/XXE guard, TTL cutoff, per-chat upload lock or cleanup cancellation makes the
 * matching assertions fail. Expected values come from Wave 2 Task 06 test cases and LL-002 limits.
 */
import assert from 'node:assert/strict'
import { createRequire } from 'node:module'
import { existsSync } from 'node:fs'
import { mkdtemp, readdir, rm, writeFile } from 'node:fs/promises'
import { tmpdir } from 'node:os'
import { join } from 'node:path'
import test from 'node:test'
import { attachmentZip } from '../../fixtures/host/attachment-fixtures.mjs'
import { startHost } from '../../fixtures/host/http-host.mjs'
import { ChatDatabase } from '../../../apps/host/lib/types/db/index.js'
import { ChatService, SqliteChatStore } from '../../../apps/host/lib/types/modules/chats/index.js'
import {
  AttachmentFileStore,
  AttachmentService,
  SqliteAttachmentStore,
  SqliteDraftStore,
  createAttachmentRoutes,
  mapAttachmentError,
} from '../../../apps/host/lib/types/modules/attachments/index.js'
import { AttachmentParser } from '../../../apps/host/lib/types/tools/index.js'

const require = createRequire(new URL('../../../apps/host/package.json', import.meta.url))
const sharp = require('sharp')

function escapeXml(value) {
  return String(value).replace(/&/g, '&amp;').replace(/</g, '&lt;').replace(/>/g, '&gt;').replace(/"/g, '&quot;')
}

function xlsxArchive({ sheets, sharedStrings = [], workbookOverride }) {
  const entries = [
    {
      name: '[Content_Types].xml',
      bytes:
        '<Types><Override PartName="/xl/workbook.xml" ContentType="application/vnd.openxmlformats-officedocument.spreadsheetml.sheet.main+xml"/></Types>',
    },
    {
      name: 'xl/workbook.xml',
      bytes:
        workbookOverride ??
        `<workbook><sheets>${sheets
          .map(
            (sheet, index) => `<sheet name="${escapeXml(sheet.name)}" sheetId="${index + 1}" r:id="rId${index + 1}"/>`,
          )
          .join('')}</sheets></workbook>`,
    },
    {
      name: 'xl/_rels/workbook.xml.rels',
      bytes: `<Relationships>${sheets
        .map(
          (_sheet, index) =>
            `<Relationship Id="rId${index + 1}" Type="http://schemas.openxmlformats.org/officeDocument/2006/relationships/worksheet" Target="worksheets/sheet${index + 1}.xml"/>`,
        )
        .join('')}</Relationships>`,
    },
  ]
  if (sharedStrings.length) {
    entries.push({
      name: 'xl/sharedStrings.xml',
      bytes: `<sst count="${sharedStrings.length}" uniqueCount="${sharedStrings.length}">${sharedStrings
        .map(value => `<si><t>${escapeXml(value)}</t></si>`)
        .join('')}</sst>`,
    })
  }
  for (const [index, sheet] of sheets.entries()) {
    entries.push({
      name: `xl/worksheets/sheet${index + 1}.xml`,
      bytes: `<worksheet><sheetData>${sheet.rows}</sheetData></worksheet>`,
    })
  }
  return attachmentZip(entries)
}

function columnName(index) {
  let value = index
  let result = ''
  while (value > 0) {
    const remainder = (value - 1) % 26
    result = String.fromCharCode(65 + remainder) + result
    value = Math.floor((value - 1) / 26)
  }
  return result
}

function inlineCell(ref, text) {
  return `<c r="${ref}" t="inlineStr"><is><t>${escapeXml(text)}</t></is></c>`
}

function pptxArchive({ notes, externalNotes }) {
  const entries = [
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
  ]
  if (notes !== undefined || externalNotes !== undefined) {
    entries.push({
      name: 'ppt/slides/_rels/slide1.xml.rels',
      bytes: externalNotes
        ? '<Relationships><Relationship Id="rId3" Type="http://schemas.openxmlformats.org/officeDocument/2006/relationships/notesSlide" Target="https://example.test/notes.xml" TargetMode="External"/></Relationships>'
        : '<Relationships><Relationship Id="rId2" Type="http://schemas.openxmlformats.org/officeDocument/2006/relationships/notesSlide" Target="../notesSlides/notesSlide1.xml"/></Relationships>',
    })
  }
  if (notes !== undefined) {
    entries.push({
      name: 'ppt/notesSlides/notesSlide1.xml',
      bytes: `<p:notes>${notes
        .split('\n')
        .map(line => `<a:p><a:r><a:t>${escapeXml(line)}</a:t></a:r></a:p>`)
        .join('')}</p:notes>`,
    })
  }
  return attachmentZip(entries)
}

const abortSignal = () => new AbortController().signal

test('xlsx preparation extracts sheet tables, applies sheet/row/column caps and rejects XXE or zip slip', async t => {
  const parser = new AttachmentParser()
  t.after(() => parser.close())
  const parse = (name, bytes) => parser.parse({ name, bytes, signal: abortSignal() })

  const valid = xlsxArchive({
    sharedStrings: ['Quarter', 'Revenue', 'Costs'],
    sheets: [
      {
        name: 'Revenue',
        rows:
          '<row r="1"><c r="A1" t="s"><v>0</v></c><c r="B1" t="s"><v>1</v></c></row>' +
          `<row r="2">${inlineCell('A2', 'Q1')}<c r="B2"><v>125</v></c></row>`,
      },
      {
        name: 'Costs',
        rows:
          '<row r="1"><c r="A1" t="s"><v>0</v></c><c r="B1" t="s"><v>2</v></c></row>' +
          `<row r="2">${inlineCell('A2', 'Q1')}<c r="B2"><v>42</v></c></row>`,
      },
    ],
  })
  const result = await parse('report.xlsx', valid)
  assert.equal(result.mediaType, 'application/vnd.openxmlformats-officedocument.spreadsheetml.sheet')
  assert.equal(result.parserVersion, 'w2-parser-v2')
  assert.equal(result.parts.length, 2)
  assert.match(result.parts[0].text, /^\[Sheet: Revenue\]\nQuarter\tRevenue\nQ1\t125$/)
  assert.match(result.parts[1].text, /^\[Sheet: Costs\]\nQuarter\tCosts\nQ1\t42$/)
  assert.deepEqual(result.parts[0].location, {
    kind: 'lines',
    part: 'xl/worksheets/sheet1.xml',
    start: 1,
    end: 3,
  })
  assert.ok(result.omitted.some(item => item.code === 'DOCUMENT_FEATURES_NOT_EXTRACTED'))
  assert.ok(result.capabilities.includes('xlsx-sheet-tables'))

  const manySheets = xlsxArchive({
    sheets: Array.from({ length: 21 }, (_, index) => ({
      name: `S${index + 1}`,
      rows: `<row r="1">${inlineCell('A1', `value-${index + 1}`)}</row>`,
    })),
  })
  const cappedSheets = await parse('many-sheets.xlsx', manySheets)
  assert.equal(cappedSheets.parts.length, 20)
  assert.ok(cappedSheets.omitted.some(item => item.code === 'SHEET_LIMIT'))
  assert.match(cappedSheets.parts[19].text, /\[Sheet: S20\]/)
  assert.equal(
    cappedSheets.parts.some(part => part.text.includes('[Sheet: S21]')),
    false,
  )

  const manyRows = xlsxArchive({
    sheets: [
      {
        name: 'Rows',
        rows: Array.from(
          { length: 2005 },
          (_, index) => `<row r="${index + 1}">${inlineCell(`A${index + 1}`, `row-${index + 1}`)}</row>`,
        ).join(''),
      },
    ],
  })
  const cappedRows = await parse('many-rows.xlsx', manyRows)
  assert.ok(cappedRows.omitted.some(item => item.code === 'ROW_LIMIT'))
  assert.match(cappedRows.parts[0].text, /row-2000/)
  assert.equal(cappedRows.parts[0].text.includes('row-2001'), false)

  const manyColumns = xlsxArchive({
    sheets: [
      {
        name: 'Cols',
        rows: `<row r="1">${Array.from({ length: 55 }, (_, index) => inlineCell(`${columnName(index + 1)}1`, `col-${index + 1}`)).join('')}</row>`,
      },
    ],
  })
  const cappedColumns = await parse('many-columns.xlsx', manyColumns)
  assert.ok(cappedColumns.omitted.some(item => item.code === 'COL_LIMIT'))
  const headerCells = cappedColumns.parts[0].text.split('\n')[1].split('\t')
  assert.equal(headerCells.length, 50)
  assert.equal(headerCells[49], 'col-50')
  assert.equal(cappedColumns.parts[0].text.includes('col-51'), false)

  const xxe = xlsxArchive({
    sheets: [{ name: 'Sheet1', rows: '' }],
    workbookOverride:
      '<!DOCTYPE x [<!ENTITY external SYSTEM "file:///not-read">]><workbook><sheets><sheet name="Sheet1" sheetId="1" r:id="rId1"/></sheets></workbook>',
  })
  await assert.rejects(parse('xxe.xlsx', xxe), { code: 'ATTACHMENT_UNREADABLE' })
  await assert.rejects(
    parse(
      'slip.xlsx',
      attachmentZip([
        { name: '../escape.txt', bytes: 'escape' },
        {
          name: '[Content_Types].xml',
          bytes:
            '<Types><Override PartName="/xl/workbook.xml" ContentType="application/vnd.openxmlformats-officedocument.spreadsheetml.sheet.main+xml"/></Types>',
        },
      ]),
    ),
    { code: 'ATTACHMENT_UNREADABLE' },
  )
})

test('structured text and code use fatal UTF-8 decoding while webp, gif, avif and svg normalize to bounded PNG', async t => {
  const parser = new AttachmentParser()
  t.after(() => parser.close())
  const parse = (name, bytes) => parser.parse({ name, bytes, signal: abortSignal() })

  const texts = [
    ['data.csv', 'name,value\nalpha,1', 'text/csv'],
    ['data.json', '{"name":"alpha","value":1}', 'application/json'],
    ['config.yaml', 'name: alpha\nvalue: 1', 'application/yaml'],
    ['app.ts', 'export const value = 1', 'text/x-typescript'],
    ['page.html', '<main>hello</main>', 'text/html'],
  ]
  for (const [name, text, mediaType] of texts) {
    const result = await parse(name, Buffer.from(text))
    assert.equal(result.mediaType, mediaType)
    assert.equal(result.parts[0].text, text)
    assert.deepEqual(result.parts[0].location, { kind: 'lines', start: 1, end: text.split('\n').length })
    assert.ok(result.capabilities.includes('utf8-lines'))
  }
  await assert.rejects(parse('bad.ts', Buffer.from([0x61, 0x01, 0x62])), { code: 'ATTACHMENT_UNREADABLE' })
  await assert.rejects(parse('bad.json', Buffer.from([0xff, 0xfe])), { code: 'ATTACHMENT_UNREADABLE' })

  const source = await sharp({
    create: { width: 8, height: 6, channels: 3, background: { r: 255, g: 0, b: 0 } },
  })
    .png()
    .toBuffer()
  for (const [name, format] of [
    ['pixel.webp', 'webp'],
    ['pixel.gif', 'gif'],
    ['pixel.avif', 'avif'],
  ]) {
    const bytes = await sharp(source).toFormat(format).toBuffer()
    const result = await parse(name, bytes)
    const part = result.parts[0]
    assert.equal(part.type, 'image')
    assert.equal(part.mimeType, 'image/png')
    assert.equal(part.width, 8)
    assert.equal(part.height, 6)
    assert.ok(Buffer.from(part.data, 'base64').length <= 1_048_576)
  }

  const validSvg = Buffer.from(
    '<svg xmlns="http://www.w3.org/2000/svg" width="12" height="7"><rect width="12" height="7" fill="blue"/></svg>',
  )
  const svgResult = await parse('drawing.svg', validSvg)
  assert.equal(svgResult.parts[0].type, 'image')
  assert.equal(svgResult.parts[0].mimeType, 'image/png')
  assert.equal(svgResult.parts[0].width, 12)
  assert.equal(svgResult.parts[0].height, 7)
  for (const malicious of [
    '<svg xmlns="http://www.w3.org/2000/svg" width="4" height="4"><script>alert(1)</script><rect width="4" height="4"/></svg>',
    '<svg xmlns="http://www.w3.org/2000/svg" width="4" height="4"><foreignObject width="4" height="4"><body>bad</body></foreignObject></svg>',
    '<svg xmlns="http://www.w3.org/2000/svg" xmlns:xlink="http://www.w3.org/1999/xlink" width="4" height="4"><image xlink:href="https://example.test/a.png" width="4" height="4"/></svg>',
  ]) {
    await assert.rejects(parse('bad.svg', Buffer.from(malicious)), { code: 'ATTACHMENT_UNREADABLE' })
  }

  const wide = await sharp({
    create: { width: 2400, height: 8, channels: 3, background: { r: 10, g: 120, b: 200 } },
  })
    .webp()
    .toBuffer()
  const wideResult = await parse('wide.webp', wide)
  assert.equal(wideResult.parts[0].width, 2048)
  assert.ok(Buffer.from(wideResult.parts[0].data, 'base64').length <= 1_048_576)
})

test('pptx speaker notes append under a Speaker Notes block while external notes relationships are refused', async t => {
  const parser = new AttachmentParser()
  t.after(() => parser.close())
  const parse = bytes => parser.parse({ name: 'deck.pptx', bytes, signal: abortSignal() })

  const notes = await parse(pptxArchive({ notes: 'Speaker note text\nSecond note line' }))
  assert.equal(notes.parts.length, 1)
  assert.equal(notes.parts[0].location.kind, 'slide')
  assert.equal(notes.parts[0].text, 'Slide body\n[Speaker Notes]\nSpeaker note text\nSecond note line')
  await assert.rejects(parse(pptxArchive({ externalNotes: true })), { code: 'ATTACHMENT_UNREADABLE' })
})

test('AttachmentFileStore.recover keeps recent unsent drafts, deletes eight-day-old files and marks preparing rejected', async t => {
  const dir = await mkdtemp(join(tmpdir(), 'deckagent-attachment-recovery-'))
  const db = new ChatDatabase(join(dir, 'sessions.sqlite'))
  const chats = new SqliteChatStore(db)
  for (const id of ['recent', 'expired', 'preparing']) await chats.open(id)
  const attachments = new SqliteAttachmentStore(db)
  let now = '2026-06-09T12:00:00.000Z'
  const drafts = new SqliteDraftStore(db, undefined, () => now)
  const files = await AttachmentFileStore.open(join(dir, 'files'), attachments, drafts)
  t.after(async () => {
    db.close()
    await rm(dir, { recursive: true, force: true })
  })

  drafts.save('recent', { text: 'keep recent', attachmentIds: [] }, 0)
  const recent = await files.receive({
    sessionId: 'recent',
    name: 'recent.txt',
    expectedRevision: 1,
    bytes: (async function* () {
      yield Buffer.from('recent bytes')
    })(),
    maxBytes: 100,
    signal: abortSignal(),
  })
  const parsed = text => ({
    mediaType: 'text/plain',
    parserVersion: 'w2-parser-v2',
    capabilities: ['utf8-lines'],
    completeness: 'complete',
    parts: [{ type: 'text', text, location: { kind: 'lines', start: 1, end: 1 } }],
    omitted: [],
  })
  const recentFingerprint = await files.savePrepared(
    'recent',
    recent.attachmentId,
    parsed('recent bytes'),
    abortSignal(),
  )
  attachments.ready('recent', recent.attachmentId, 'text/plain', {
    parserVersion: 'w2-parser-v2',
    capabilities: ['utf8-lines'],
    completeness: 'complete',
    omitted: [],
    parsedFingerprint: recentFingerprint,
  })

  now = '2026-06-02T12:00:00.000Z'
  drafts.save('expired', { text: 'expire me', attachmentIds: [] }, 0)
  const expired = await files.receive({
    sessionId: 'expired',
    name: 'expired.txt',
    expectedRevision: 1,
    bytes: (async function* () {
      yield Buffer.from('expired bytes')
    })(),
    maxBytes: 100,
    signal: abortSignal(),
  })
  const expiredFingerprint = await files.savePrepared(
    'expired',
    expired.attachmentId,
    parsed('expired bytes'),
    abortSignal(),
  )
  attachments.ready('expired', expired.attachmentId, 'text/plain', {
    parserVersion: 'w2-parser-v2',
    capabilities: ['utf8-lines'],
    completeness: 'complete',
    omitted: [],
    parsedFingerprint: expiredFingerprint,
  })

  now = '2026-06-09T13:00:00.000Z'
  const preparing = attachments.create('preparing', 'waiting.txt')
  drafts.save('preparing', { text: '', attachmentIds: [preparing.attachmentId] }, 0)

  const root = join(dir, 'files', 'attachments')
  const orphan = 'att-22222222-2222-4222-8222-222222222222'
  await writeFile(join(root, `${orphan}.part`), 'partial')
  await writeFile(join(root, `${orphan}.parsed-part`), 'partial')
  await writeFile(join(root, `${orphan}.bin`), 'orphan')

  await files.recover('2026-06-10T12:00:00.000Z')

  const names = await readdir(root)
  assert.ok(names.includes(`${recent.attachmentId}.bin`))
  assert.ok(names.includes(`${recent.attachmentId}.parsed`))
  assert.equal(names.includes(`${expired.attachmentId}.bin`), false)
  assert.equal(names.includes(`${expired.attachmentId}.parsed`), false)
  assert.equal(names.includes(`${orphan}.part`), false)
  assert.equal(names.includes(`${orphan}.parsed-part`), false)
  assert.equal(names.includes(`${orphan}.bin`), false)

  assert.equal((await files.read('recent', recent.attachmentId, abortSignal())).toString(), 'recent bytes')
  assert.equal(drafts.snapshot('recent').text, 'keep recent')
  assert.deepEqual(drafts.snapshot('recent').attachmentIds, [recent.attachmentId])
  assert.deepEqual(drafts.snapshot('expired'), { text: '', attachmentIds: [], revision: 0 })
  assert.throws(() => attachments.get('expired', expired.attachmentId), { code: 'ATTACHMENT_NOT_FOUND' })
  const interrupted = attachments.get('preparing', preparing.attachmentId)
  assert.equal(interrupted.state, 'rejected')
  assert.equal(interrupted.rejectionCode, 'HOST_RESTARTED')
  assert.deepEqual(drafts.snapshot('preparing').attachmentIds, [preparing.attachmentId])
})

test('four concurrent uploads without expectedRevision serialize registrations and the eleventh is rejected', async t => {
  const dir = await mkdtemp(join(tmpdir(), 'deckagent-concurrent-uploads-'))
  const db = new ChatDatabase(join(dir, 'sessions.sqlite'))
  const chats = new SqliteChatStore(db)
  await chats.open('chat-1')
  const attachments = new SqliteAttachmentStore(db)
  const drafts = new SqliteDraftStore(db)
  const files = await AttachmentFileStore.open(join(dir, 'files'), attachments, drafts)
  const parser = new AttachmentParser()
  const service = new AttachmentService(chats, attachments, drafts, files, parser, { files: 10, bytes: 1_000_000 })
  const host = await startHost({
    routes: [createAttachmentRoutes(service)],
    mapApplicationFailure: error => mapAttachmentError(error),
    onClose: () => service.close(),
  })
  t.after(async () => {
    await host.close()
    db.close()
    await rm(dir, { recursive: true, force: true })
  })
  const upload = async (name, content = 'draft text') => {
    const form = new FormData()
    form.append('file', new Blob([content]), name)
    const response = await fetch(`${host.origin}/api/sessions/chat-1/attachments`, {
      method: 'POST',
      headers: { authorization: `Bearer ${host.token}` },
      body: form,
    })
    return { status: response.status, data: await response.json() }
  }

  const wave = await Promise.all([upload('one.txt'), upload('two.txt'), upload('three.txt'), upload('four.txt')])
  assert.deepEqual(
    wave.map(item => item.status),
    [202, 202, 202, 202],
  )
  const revisions = wave.map(item => item.data.draft.revision).toSorted((a, b) => a - b)
  assert.deepEqual(revisions, [1, 2, 3, 4])
  const ids = new Set(wave.map(item => item.data.attachment.attachmentId))
  assert.equal(ids.size, 4)
  assert.equal(
    wave.some(item => item.data.error?.code === 'DRAFT_CONFLICT'),
    false,
  )

  const byRevision = wave.toSorted((a, b) => a.data.draft.revision - b.data.draft.revision)
  for (let index = 5; index <= 10; index++) {
    const result = await upload(`file-${index}.txt`)
    assert.equal(result.status, 202)
  }
  const draftResponse = await fetch(`${host.origin}/api/sessions/chat-1/draft`, {
    headers: { authorization: `Bearer ${host.token}` },
  })
  const draft = await draftResponse.json()
  assert.equal(draft.revision, 10)
  assert.equal(draft.attachmentIds.length, 10)
  assert.deepEqual(
    draft.attachmentIds.slice(0, 4),
    byRevision.map(item => item.data.attachment.attachmentId),
  )

  const eleventh = await upload('eleven.txt')
  assert.equal(eleventh.status, 413)
  assert.equal(eleventh.data.error.code, 'ATTACHMENT_COUNT_EXCEEDED')
})

test('one mid-stream upload failure leaves its rejected draft member while the other three uploads succeed', async t => {
  const dir = await mkdtemp(join(tmpdir(), 'deckagent-upload-failure-'))
  const db = new ChatDatabase(join(dir, 'sessions.sqlite'))
  const chats = new SqliteChatStore(db)
  await chats.open('a')
  const attachments = new SqliteAttachmentStore(db)
  const drafts = new SqliteDraftStore(db)
  const files = await AttachmentFileStore.open(join(dir, 'files'), attachments, drafts)
  const parser = new AttachmentParser()
  const service = new AttachmentService(chats, attachments, drafts, files, parser, { files: 10, bytes: 1024 })
  t.after(async () => {
    await service.close()
    db.close()
    await rm(dir, { recursive: true, force: true })
  })

  const upload = (name, bytes) => service.upload({ sessionId: 'a', name, bytes, signal: abortSignal() })
  const good = content =>
    (async function* () {
      yield Buffer.from(content)
    })()
  const broken = (async function* () {
    yield Buffer.from('partial')
    throw new Error('raw failure with private material')
  })()
  const results = await Promise.allSettled([
    upload('ok-1.txt', good('one')),
    upload('broken.txt', broken),
    upload('ok-2.txt', good('two')),
    upload('ok-3.txt', good('three')),
  ])
  assert.equal(results.filter(result => result.status === 'fulfilled').length, 3)
  const failed = results.find(result => result.status === 'rejected')
  assert.ok(failed)
  assert.equal(failed.reason.code, 'ATTACHMENT_NOT_SAVED')
  assert.equal(failed.reason.message.includes('private'), false)

  const draft = await service.draft('a')
  assert.equal(draft.revision, 4)
  assert.equal(draft.attachmentIds.length, 4)
  const rejected = draft.attachments.filter(item => item.state === 'rejected')
  assert.equal(rejected.length, 1)
  assert.equal(rejected[0].rejectionCode, 'ATTACHMENT_NOT_SAVED')
  const names = await readdir(join(dir, 'files', 'attachments'))
  assert.equal(
    names.some(name => name.startsWith(rejected[0].attachmentId)),
    false,
  )
  assert.equal(
    names.some(name => name.endsWith('.part') || name.endsWith('.parsed-part')),
    false,
  )
  for (const item of draft.attachments.filter(attachment => attachment.state !== 'rejected'))
    assert.ok(names.includes(`${item.attachmentId}.bin`))
})

test('legacy expectedRevision is checked inside the serialized upload reservation', async t => {
  const dir = await mkdtemp(join(tmpdir(), 'deckagent-legacy-revision-'))
  const db = new ChatDatabase(join(dir, 'sessions.sqlite'))
  const chats = new SqliteChatStore(db)
  await chats.open('a')
  const attachments = new SqliteAttachmentStore(db)
  const drafts = new SqliteDraftStore(db)
  const files = await AttachmentFileStore.open(join(dir, 'files'), attachments, drafts)
  const parser = {
    close: async () => {},
    parse: async () => ({
      mediaType: 'text/plain',
      parserVersion: 'w2-parser-v2',
      capabilities: ['utf8-lines'],
      completeness: 'complete',
      parts: [{ type: 'text', text: 'note', location: { kind: 'lines', start: 1, end: 1 } }],
      omitted: [],
    }),
  }
  const service = new AttachmentService(chats, attachments, drafts, files, parser, { files: 10, bytes: 1024 })
  t.after(async () => {
    await service.close()
    db.close()
    await rm(dir, { recursive: true, force: true })
  })
  drafts.save('a', { text: 'current', attachmentIds: [] }, 0)
  const upload = expectedRevision =>
    service.upload({
      sessionId: 'a',
      name: 'note.txt',
      expectedRevision,
      bytes: (async function* () {
        yield Buffer.from('note')
      })(),
      signal: abortSignal(),
    })

  await assert.rejects(upload(0), { code: 'DRAFT_CONFLICT' })
  assert.equal((await service.draft('a')).revision, 1)
  const accepted = await upload(1)
  assert.equal(accepted.draft.revision, 2)
  assert.deepEqual(accepted.draft.attachmentIds, [accepted.attachment.attachmentId])
})

test('deleteChat cancels in-flight uploads and preparations, deletes the draft and erases every chat attachment file', async t => {
  const dir = await mkdtemp(join(tmpdir(), 'deckagent-attachment-delete-'))
  const db = new ChatDatabase(join(dir, 'sessions.sqlite'))
  const chats = new SqliteChatStore(db)
  await chats.open('a')
  await chats.open('b')
  const attachments = new SqliteAttachmentStore(db)
  const drafts = new SqliteDraftStore(db)
  const files = await AttachmentFileStore.open(join(dir, 'files'), attachments, drafts)
  const parser = {
    close: async () => {},
    parse: async () => {
      throw new Error('parser should not complete')
    },
  }
  const service = new AttachmentService(chats, attachments, drafts, files, parser, { files: 10, bytes: 1024 })
  t.after(async () => {
    await service.close()
    db.close()
    await rm(dir, { recursive: true, force: true })
  })

  drafts.save('a', { text: 'draft a', attachmentIds: [] }, 0)
  const sent = await files.receive({
    sessionId: 'a',
    name: 'sent.txt',
    expectedRevision: 1,
    bytes: (async function* () {
      yield Buffer.from('sent bytes')
    })(),
    maxBytes: 100,
    signal: abortSignal(),
  })
  const sentParsed = {
    mediaType: 'text/plain',
    parserVersion: 'w2-parser-v2',
    capabilities: ['utf8-lines'],
    completeness: 'complete',
    parts: [{ type: 'text', text: 'sent bytes', location: { kind: 'lines', start: 1, end: 1 } }],
    omitted: [],
  }
  const sentFingerprint = await files.savePrepared('a', sent.attachmentId, sentParsed, abortSignal())
  attachments.ready('a', sent.attachmentId, 'text/plain', {
    parserVersion: 'w2-parser-v2',
    capabilities: ['utf8-lines'],
    completeness: 'complete',
    omitted: [],
    parsedFingerprint: sentFingerprint,
  })
  db.db
    .prepare(
      "INSERT INTO requests (id, owner_kind, owner_id, status, provider, model, history_start, started_at, ended_at) VALUES (?, 'chat', 'a', 'completed', 'p', 'm', 0, ?, ?)",
    )
    .run('req-sent', '2026-01-01T00:00:00.000Z', '2026-01-01T00:00:01.000Z')
  db.db.prepare('UPDATE attachments SET request_id = ? WHERE id = ?').run('req-sent', sent.attachmentId)

  const inline = await service.readPreparedForInline('a', sent.attachmentId)
  assert.equal(inline.name, 'sent.txt')
  assert.equal(inline.mediaType, 'text/plain')
  assert.deepEqual(inline.parts, sentParsed.parts)

  let startedResolve
  const started = new Promise(resolve => {
    startedResolve = resolve
  })
  const upload = service
    .upload({
      sessionId: 'a',
      name: 'inflight.txt',
      bytes: {
        async *[Symbol.asyncIterator]() {
          startedResolve()
          yield Buffer.from('part')
          await new Promise(() => {})
        },
      },
      signal: abortSignal(),
    })
    .then(
      () => 'completed',
      error => error.code,
    )
  await started
  await service.deleteChat('a')
  assert.equal(await upload, 'UPLOAD_CANCELLED')

  assert.deepEqual(drafts.snapshot('a'), { text: '', attachmentIds: [], revision: 0 })
  assert.deepEqual(await readdir(join(dir, 'files', 'attachments')), [])
  await assert.rejects(
    service.upload({
      sessionId: 'a',
      name: 'after-delete.txt',
      bytes: (async function* () {
        yield Buffer.from('after')
      })(),
      signal: abortSignal(),
    }),
    { code: 'SESSION_NOT_FOUND' },
  )
  assert.equal(drafts.get('b'), '')
})

test('failed chat delete keeps attachment files, rows and draft intact and allows later operations', async t => {
  const dir = await mkdtemp(join(tmpdir(), 'deckagent-delete-rollback-'))
  const db = new ChatDatabase(join(dir, 'sessions.sqlite'))
  const chats = new SqliteChatStore(db)
  await chats.open('a')
  const attachments = new SqliteAttachmentStore(db)
  const drafts = new SqliteDraftStore(db)
  const files = await AttachmentFileStore.open(join(dir, 'files'), attachments, drafts)
  const parser = {
    close: async () => {},
    parse: async () => {
      throw new Error('unused parser')
    },
  }
  const inputs = new AttachmentService(chats, attachments, drafts, files, parser, { files: 10, bytes: 1024 })
  t.after(async () => {
    await inputs.close()
    db.close()
    await rm(dir, { recursive: true, force: true })
  })

  drafts.save('a', { text: 'Keep this draft', attachmentIds: [] }, 0)
  const received = await files.receive({
    sessionId: 'a',
    name: 'note.txt',
    expectedRevision: 1,
    bytes: (async function* () {
      yield Buffer.from('keep me')
    })(),
    maxBytes: 1024,
    signal: abortSignal(),
  })
  const parsed = {
    mediaType: 'text/plain',
    parserVersion: 'w2-parser-v2',
    capabilities: ['utf8-lines'],
    completeness: 'complete',
    parts: [{ type: 'text', text: 'keep me', location: { kind: 'lines', start: 1, end: 1 } }],
    omitted: [],
  }
  const parsedFingerprint = await files.savePrepared('a', received.attachmentId, parsed, abortSignal())
  attachments.ready('a', received.attachmentId, 'text/plain', {
    parserVersion: 'w2-parser-v2',
    capabilities: ['utf8-lines'],
    completeness: 'complete',
    omitted: [],
    parsedFingerprint,
  })
  const binPath = join(dir, 'files', 'attachments', `${received.attachmentId}.bin`)
  const parsedPath = join(dir, 'files', 'attachments', `${received.attachmentId}.parsed`)
  assert.equal(existsSync(binPath), true)
  assert.equal(existsSync(parsedPath), true)

  const failingStore = Object.create(chats)
  failingStore.delete = async () => {
    throw new Error('disk failed')
  }
  let deckCleaned = false
  const service = new ChatService(
    failingStore,
    {
      activeFor: () => undefined,
      activities: () => [],
      list: () => [],
      stopAndWaitIdle: async () => {},
      unbind: () => {},
    },
    { selectedId: () => 'default', get: async () => ({ id: 'default' }), folders: () => [] },
    { lastSelection: () => undefined, selectable: () => true, rememberSelection: () => {} },
    { hasSlides: () => false, hasDraft: () => false },
    {
      attachments: {
        prepareDeleteChat: sessionId => inputs.prepareDeleteChat(sessionId),
        finishDeleteChat: (sessionId, ids) => inputs.finishDeleteChat(sessionId, ids),
        restoreDeleteChat: sessionId => inputs.restoreDeleteChat(sessionId),
      },
      deck: {
        deleteChat: () => {
          deckCleaned = true
        },
      },
    },
  )
  await assert.rejects(service.delete('a'), /disk failed/)
  assert.equal(deckCleaned, false)
  assert.equal(existsSync(binPath), true)
  assert.equal(existsSync(parsedPath), true)
  assert.equal(drafts.snapshot('a').text, 'Keep this draft')
  assert.deepEqual(drafts.snapshot('a').attachmentIds, [received.attachmentId])
  assert.equal(attachments.get('a', received.attachmentId).state, 'ready')
})

test('admitDraft rolls back the admission when clearing the draft fails', async t => {
  const dir = await mkdtemp(join(tmpdir(), 'deckagent-admit-rollback-'))
  const db = new ChatDatabase(join(dir, 'sessions.sqlite'))
  const chats = new SqliteChatStore(db)
  await chats.open('a')
  const attachments = new SqliteAttachmentStore(db)
  const drafts = new SqliteDraftStore(db)
  const files = await AttachmentFileStore.open(join(dir, 'files'), attachments, drafts)
  const parser = {
    close: async () => {},
    parse: async () => {
      throw new Error('unused parser')
    },
  }
  const service = new AttachmentService(chats, attachments, drafts, files, parser, { files: 10, bytes: 1024 })
  t.after(async () => {
    await service.close()
    db.close()
    await rm(dir, { recursive: true, force: true })
  })

  drafts.save('a', { text: 'hello', attachmentIds: [] }, 0)
  drafts.clear = () => {
    throw new Error('clear failed')
  }
  assert.throws(
    () =>
      service.admitDraft({ sessionId: 'a', input: 'hello', draftRevision: 1, attachmentIds: [] }, () => {
        db.db
          .prepare(
            `INSERT INTO requests (id, owner_kind, owner_id, status, provider, model, history_start, started_at)
             VALUES ('req-admit-fail', 'chat', 'a', 'active', 'p', 'm', 0, '2026-01-01T00:00:00.000Z')`,
          )
          .run()
        return 'admitted'
      }),
    error => error instanceof Error && 'code' in error && error.code === 'SESSION_STORAGE',
  )
  assert.equal(
    Number(db.db.prepare("SELECT COUNT(*) AS count FROM requests WHERE id = 'req-admit-fail'").get().count),
    0,
  )
  assert.equal(drafts.snapshot('a').revision, 1)
  assert.equal(drafts.snapshot('a').text, 'hello')
})

test('deleteChat aborts an active preparation and removes its staged bytes', async t => {
  const dir = await mkdtemp(join(tmpdir(), 'deckagent-attachment-prepare-delete-'))
  const db = new ChatDatabase(join(dir, 'sessions.sqlite'))
  const chats = new SqliteChatStore(db)
  await chats.open('a')
  const attachments = new SqliteAttachmentStore(db)
  const drafts = new SqliteDraftStore(db)
  const files = await AttachmentFileStore.open(join(dir, 'files'), attachments, drafts)
  let parseStartedResolve
  const parseStarted = new Promise(resolve => {
    parseStartedResolve = resolve
  })
  const parser = {
    close: async () => {},
    parse: ({ signal }) =>
      new Promise((_resolve, reject) => {
        parseStartedResolve()
        signal.addEventListener('abort', () => reject(signal.reason), { once: true })
      }),
  }
  const service = new AttachmentService(chats, attachments, drafts, files, parser, { files: 10, bytes: 1024 })
  t.after(async () => {
    await service.close()
    db.close()
    await rm(dir, { recursive: true, force: true })
  })

  const uploaded = await service.upload({
    sessionId: 'a',
    name: 'slow.txt',
    bytes: (async function* () {
      yield Buffer.from('slow bytes')
    })(),
    signal: abortSignal(),
  })
  await parseStarted
  await service.deleteChat('a')

  assert.deepEqual(drafts.snapshot('a'), { text: '', attachmentIds: [], revision: 0 })
  assert.deepEqual(await readdir(join(dir, 'files', 'attachments')), [])
  assert.equal(uploaded.attachment.name, 'slow.txt')
})
