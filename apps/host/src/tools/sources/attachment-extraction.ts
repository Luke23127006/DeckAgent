import { extname, posix } from 'node:path'
import { ZipReader, Uint8ArrayReader } from '@zip.js/zip.js'
import { XMLParser, XMLValidator } from 'fast-xml-parser'
import { attachmentLimits as limits, attachmentParserVersion } from './attachment.types.ts'
import type { AttachmentLocation, AttachmentPart, ParsedAttachment } from './attachment.types.ts'
import { SourceError } from '../policy/policy.types.ts'

interface Budget {
  entries: number
  expanded: number
  text: number
  readonly parts: AttachmentPart[]
  readonly omitted: { code: string; entry?: string }[]
  readonly capabilities: Set<string>
}

const media: Readonly<Record<string, string>> = {
  '.txt': 'text/plain',
  '.md': 'text/markdown',
  '.csv': 'text/csv',
  '.tsv': 'text/tab-separated-values',
  '.json': 'application/json',
  '.yaml': 'application/yaml',
  '.yml': 'application/yaml',
  '.html': 'text/html',
  '.htm': 'text/html',
  '.xml': 'application/xml',
  '.sql': 'application/sql',
  '.ts': 'text/x-typescript',
  '.tsx': 'text/x-typescript',
  '.js': 'text/javascript',
  '.jsx': 'text/javascript',
  '.mjs': 'text/javascript',
  '.cjs': 'text/javascript',
  '.py': 'text/x-python',
  '.go': 'text/x-go',
  '.rs': 'text/x-rust',
  '.java': 'text/x-java',
  '.cs': 'text/x-csharp',
  '.cpp': 'text/x-c++',
  '.c': 'text/x-c',
  '.h': 'text/x-c',
  '.sh': 'text/x-shellscript',
  '.ps1': 'text/x-powershell',
  '.css': 'text/css',
  '.toml': 'application/toml',
  '.ini': 'text/plain',
  '.pdf': 'application/pdf',
  '.docx': 'application/vnd.openxmlformats-officedocument.wordprocessingml.document',
  '.pptx': 'application/vnd.openxmlformats-officedocument.presentationml.presentation',
  '.xlsx': 'application/vnd.openxmlformats-officedocument.spreadsheetml.sheet',
  '.png': 'image/png',
  '.jpg': 'image/jpeg',
  '.jpeg': 'image/jpeg',
  '.webp': 'image/webp',
  '.gif': 'image/gif',
  '.avif': 'image/avif',
  '.svg': 'image/svg+xml',
  '.zip': 'application/zip',
}

const textExtensions = new Set([
  '.txt',
  '.md',
  '.csv',
  '.tsv',
  '.json',
  '.yaml',
  '.yml',
  '.html',
  '.htm',
  '.xml',
  '.sql',
  '.ts',
  '.tsx',
  '.js',
  '.jsx',
  '.mjs',
  '.cjs',
  '.py',
  '.go',
  '.rs',
  '.java',
  '.cs',
  '.cpp',
  '.c',
  '.h',
  '.sh',
  '.ps1',
  '.css',
  '.toml',
  '.ini',
])

const imageFormats: Readonly<Record<string, string>> = {
  '.png': 'png',
  '.jpg': 'jpeg',
  '.jpeg': 'jpeg',
  '.webp': 'webp',
  '.gif': 'gif',
  '.avif': 'heif',
  '.svg': 'svg',
}

function fail(code = 'ATTACHMENT_UNREADABLE'): never {
  throw new SourceError(code)
}

function unsafeArchive(): never {
  throw new SourceError('ARCHIVE_UNREADABLE')
}

function omission(budget: Budget, code: string, entry?: string): void {
  if (!budget.omitted.some(item => item.code === code && item.entry === entry))
    budget.omitted.push({ code, ...(entry === undefined ? {} : { entry }) })
}

function textPart(budget: Budget, text: string, location: AttachmentLocation): void {
  if (!text.trim()) return

  const bytes = Buffer.from(text)

  let end = Math.min(bytes.length, limits.textBytes - budget.text)
  while (end < bytes.length && end > 0 && (bytes[end]! & 0xc0) === 0x80) end--

  if (end < bytes.length) omission(budget, 'TEXT_LIMIT', location.entry)
  if (!end) return

  const content = bytes.subarray(0, end).toString('utf8')
  budget.text += end

  budget.parts.push({
    type: 'text',
    text: content,
    location: location.kind === 'lines' ? { ...location, start: 1, end: content.split('\n').length } : location,
  })
}

function record(value: unknown): value is Record<string, unknown> {
  return !!value && typeof value === 'object' && !Array.isArray(value)
}

function xml(bytes: Uint8Array | undefined, rejectForeignProcessingInstructions = false): unknown[] {
  if (!bytes) fail()
  let text: string

  try {
    text = new TextDecoder('utf-8', { fatal: true }).decode(bytes)
  } catch {
    fail()
  }

  if (rejectForeignProcessingInstructions && /<\?(?!xml(?:\s|\?>))/i.test(text)) fail()
  if (/<!DOCTYPE|<!ENTITY/i.test(text) || XMLValidator.validate(text) !== true) fail()
  const result: unknown = new XMLParser({
    preserveOrder: true,
    ignoreAttributes: false,
    parseTagValue: false,
    processEntities: true,
  }).parse(text)
  if (!Array.isArray(result)) fail()
  return result
}

/** Depth is bounded independently of the parser, and visits preserve document order. */
function nodes(tree: unknown, tag: string): Record<string, unknown>[] {
  const found: Record<string, unknown>[] = []
  const pending = [{ tree, depth: 0 }]
  while (pending.length) {
    const item = pending.pop()!
    if (item.depth > 256) fail('PARSING_LIMIT_EXCEEDED')
    if (Array.isArray(item.tree)) {
      for (let i = item.tree.length - 1; i >= 0; i--) pending.push({ tree: item.tree[i], depth: item.depth + 1 })
    } else if (record(item.tree)) {
      if (Object.hasOwn(item.tree, tag)) found.push(item.tree)
      for (const value of Object.values(item.tree).toReversed())
        if (Array.isArray(value)) pending.push({ tree: value, depth: item.depth + 1 })
    }
  }
  return found
}

function localNameOf(name: string): string {
  const index = name.lastIndexOf(':')
  return (index >= 0 ? name.slice(index + 1) : name).toLowerCase()
}

function xmlCodePoint(value: string, radix: number): string {
  const code = Number.parseInt(value, radix)
  if (!Number.isSafeInteger(code) || code < 0 || code > 0x10ffff || (code >= 0xd800 && code <= 0xdfff)) fail()
  return String.fromCodePoint(code)
}

function xmlEntity(name: string): string {
  if (name === 'amp') return '&'
  if (name === 'lt') return '<'
  if (name === 'gt') return '>'
  if (name === 'quot') return '"'
  if (name === 'apos') return "'"
  return fail()
}

function decodeXmlEntities(value: string): string {
  let current = value
  for (let pass = 0; pass < 4; pass++) {
    const next = current
      .replace(/&#x([0-9a-f]+);/gi, (_, hex: string) => xmlCodePoint(hex, 16))
      .replace(/&#([0-9]+);/g, (_, decimal: string) => xmlCodePoint(decimal, 10))
      .replace(/&(amp|lt|gt|quot|apos);/g, (_, name: string) => xmlEntity(name))
    if (next === current) return current
    current = next
  }
  return current
}

function normalizeCssForSecurityCheck(value: string): string {
  return value
    .replace(/\/\*[\s\S]*?\*\//g, '')
    .replace(/\\\r\n|\\[\n\r\f]/g, '')
    .replace(
      /\\(?:([0-9a-f]{1,6})\s?|([^\n\r\f0-9a-f]))/gi,
      (_match: string, hex: string | undefined, literal: string | undefined) => {
        if (hex === undefined) return literal ?? ''
        const code = Number.parseInt(hex, 16)
        if (!Number.isSafeInteger(code) || code < 0 || code > 0x10ffff || (code >= 0xd800 && code <= 0xdfff)) fail()
        return String.fromCodePoint(code)
      },
    )
}

function validateCssUrls(value: string): void {
  const pattern = /url\(\s*(?:"([^"]*)"|'([^']*)'|([^)]*?))\s*\)/gi
  for (const variant of [value, normalizeCssForSecurityCheck(value)]) {
    if (/@import/i.test(variant)) fail()
    for (const match of variant.matchAll(pattern)) {
      const target = (match[1] ?? match[2] ?? match[3] ?? '').trim()
      if (!target.startsWith('#') || /[\s\\]/.test(target)) fail()
    }
    if (variant.replace(pattern, '').toLowerCase().includes('url(')) fail()
  }
}

function validateSvgAttribute(name: string, raw: unknown): void {
  const value = decodeXmlEntities(String(raw))
  validateCssUrls(value)
  const local = localNameOf(name.startsWith('@_') ? name.slice(2) : name)
  if (local === 'href' || local === 'src') {
    const target = value.trim()
    if (!/^#[^\s\\]*$/.test(target)) fail()
  }
}

function validateSvgTree(tree: unknown): void {
  const pending: { value: unknown; depth: number; inStyle: boolean }[] = [{ value: tree, depth: 0, inStyle: false }]
  while (pending.length) {
    const item = pending.pop()
    if (!item) break
    if (item.depth > 256) fail('PARSING_LIMIT_EXCEEDED')
    if (Array.isArray(item.value)) {
      for (let index = item.value.length - 1; index >= 0; index--)
        pending.push({ value: item.value[index], depth: item.depth + 1, inStyle: item.inStyle })
      continue
    }
    if (!record(item.value)) continue
    for (const [key, value] of Object.entries(item.value)) {
      if (key === ':@') {
        if (record(value)) for (const [attribute, raw] of Object.entries(value)) validateSvgAttribute(attribute, raw)
        continue
      }
      if (key === '#text') {
        if (item.inStyle) validateCssUrls(decodeXmlEntities(String(value)))
        continue
      }
      const local = localNameOf(key)
      if (local === 'script' || local === 'foreignobject') fail()
      if (Array.isArray(value) || record(value))
        pending.push({ value, depth: item.depth + 1, inStyle: item.inStyle || local === 'style' })
    }
  }
}

function runText(tree: unknown, tag: string): string {
  return nodes(tree, tag)
    .map(node =>
      nodes(node[tag], '#text')
        .map(item => String(item['#text']))
        .join(''),
    )
    .join('')
}

function attributes(node: Record<string, unknown>): Record<string, unknown> {
  return record(node[':@']) ? node[':@'] : {}
}

function textAttribute(node: Record<string, unknown>, name: string): string | undefined {
  const value = attributes(node)[name]
  return typeof value === 'string' ? value : undefined
}

function columnNumber(value: string | undefined): number | undefined {
  if (value === undefined) return undefined
  const match = /^\$?([A-Z]+)\$?\d+$/i.exec(value)
  if (!match) return undefined
  const letters = match[1]
  if (!letters) return undefined
  let column = 0
  for (const letter of letters.toUpperCase()) column = column * 26 + letter.charCodeAt(0) - 64
  return column
}

function cleanCell(value: string): string {
  return value.replace(/\t/g, ' ').replace(/\r?\n/g, ' ')
}

function cellText(
  cell: Record<string, unknown>,
  attrs: Record<string, unknown>,
  sharedStrings: readonly string[],
): string {
  const type = typeof attrs['@_t'] === 'string' ? attrs['@_t'] : undefined
  if (type === 's') {
    const raw = runText(cell['c'], 'v').trim()
    if (!/^\d{1,9}$/.test(raw)) fail()
    const value = sharedStrings[Number(raw)]
    if (value === undefined) fail()
    return cleanCell(value)
  }
  if (type === 'inlineStr') return cleanCell(runText(cell, 't'))
  if (type === 'b') {
    const raw = runText(cell['c'], 'v').trim()
    if (raw === '1') return 'TRUE'
    if (raw === '0') return 'FALSE'
    return cleanCell(raw)
  }
  return cleanCell(runText(cell['c'], 'v'))
}

function extractXlsx(files: Map<string, Buffer>, budget: Budget, entry?: string): void {
  const parts = new Map<string, Buffer>()
  for (const [name, content] of files) parts.set(name.toLowerCase(), content)
  const part = (path: string) => parts.get(path.toLowerCase())
  const types = xml(part('[Content_Types].xml'))
  if (
    !nodes(types, 'Override').some(
      node =>
        attributes(node)['@_ContentType'] ===
        'application/vnd.openxmlformats-officedocument.spreadsheetml.sheet.main+xml',
    )
  )
    fail()

  const workbook = xml(part('xl/workbook.xml'))
  if (!nodes(workbook, 'workbook').length) fail()
  const allSheets = nodes(workbook, 'sheet')
  if (!allSheets.length) fail()
  let sheets = allSheets
  if (sheets.length > limits.xlsx.sheets) {
    omission(budget, 'SHEET_LIMIT', entry)
    sheets = sheets.slice(0, limits.xlsx.sheets)
  }

  const relations = nodes(xml(part('xl/_rels/workbook.xml.rels')), 'Relationship')
  const sharedBytes = part('xl/sharedStrings.xml')
  let sharedStrings: string[] = []
  if (sharedBytes) {
    const shared = xml(sharedBytes)
    if (!nodes(shared, 'sst').length) fail()
    sharedStrings = nodes(shared, 'si').map(node => runText(node['si'], 't'))
  }

  for (const [index, sheet] of sheets.entries()) {
    const name = cleanCell(textAttribute(sheet, '@_name') ?? `Sheet${index + 1}`).trim() || `Sheet${index + 1}`
    const id = textAttribute(sheet, '@_r:id')
    const relation = relations.find(node => textAttribute(node, '@_Id') === id)
    if (!relation) fail()
    const target = textAttribute(relation, '@_Target')
    if (
      textAttribute(relation, '@_TargetMode') === 'External' ||
      target === undefined ||
      !textAttribute(relation, '@_Type')?.endsWith('/worksheet') ||
      /^[\\/]/.test(target) ||
      target.includes('\\')
    )
      fail()
    const sheetPath = posix.normalize(posix.join('xl', target))
    if (!sheetPath.startsWith('xl/worksheets/') || !sheetPath.endsWith('.xml')) fail()

    const tree = xml(part(sheetPath))
    if (!nodes(tree, 'worksheet').length) fail()
    const sheetData = nodes(tree, 'sheetData')[0]
    const allRows = sheetData ? nodes(sheetData, 'row') : []
    const rowLimited = allRows.length > limits.xlsx.rows
    const rows = rowLimited ? allRows.slice(0, limits.xlsx.rows) : allRows
    let colLimited = false
    const lines: string[] = []

    for (const row of rows) {
      const values: string[] = []
      let nextColumn = 1
      for (const cell of nodes(row, 'c')) {
        const attrs = attributes(cell)
        const column = columnNumber(typeof attrs['@_r'] === 'string' ? attrs['@_r'] : undefined) ?? nextColumn
        nextColumn = column + 1
        if (column > limits.xlsx.cols) {
          colLimited = true
          continue
        }
        while (values.length < column - 1) values.push('')
        values[column - 1] = cellText(cell, attrs, sharedStrings)
      }
      while (values.length && values[values.length - 1] === '') values.pop()
      lines.push(values.join('\t'))
    }

    if (rowLimited) omission(budget, 'ROW_LIMIT', sheetPath)
    if (colLimited) omission(budget, 'COL_LIMIT', sheetPath)
    textPart(budget, `[Sheet: ${name}]\n${lines.join('\n')}`, {
      kind: 'lines',
      part: sheetPath,
      ...(entry === undefined ? {} : { entry }),
    })
  }
}

/** No file is extracted onto disk. Actual decoded bytes share one budget across all containers. */
async function container(bytes: Uint8Array, budget: Budget): Promise<Map<string, Buffer>> {
  const reader = new ZipReader(new Uint8ArrayReader(bytes), {
    strictness: 'strict',
    checkSignature: true,
    useWebWorkers: false,
  })
  const files = new Map<string, Buffer>()
  const names = new Set<string>()
  try {
    for await (const entry of reader.getEntriesGenerator()) {
      if (++budget.entries > limits.entries || entry.uncompressedSize > limits.entryBytes)
        fail('PARSING_LIMIT_EXCEEDED')
      const name = entry.filename
      if (
        name.length > 512 ||
        /^[\\/]|^[a-z]:|[\\:]|(^|\/)\.{1,2}(\/|$)/i.test(name) ||
        [...name].some(character => character.charCodeAt(0) < 32 || character.charCodeAt(0) === 127)
      )
        unsafeArchive()
      const key = name.normalize('NFC').toLowerCase().replace(/\/$/, '')
      if (!key || names.has(key) || entry.encrypted || ((entry.externalFileAttributes >>> 16) & 0xf000) === 0xa000)
        unsafeArchive()
      names.add(key)
      if (entry.directory) continue
      const chunks: Uint8Array[] = []
      let size = 0
      await entry.getData(
        new WritableStream<Uint8Array>({
          write(chunk) {
            size += chunk.length
            budget.expanded += chunk.length
            if (size > limits.entryBytes || budget.expanded > limits.expandedBytes) fail('PARSING_LIMIT_EXCEEDED')
            chunks.push(chunk)
          },
        }),
      )
      files.set(name, Buffer.concat(chunks))
    }
    return files
  } catch (error) {
    if (error instanceof SourceError) throw error
    unsafeArchive()
  } finally {
    await reader.close()
  }
}

async function extract(name: string, bytes: Uint8Array, budget: Budget, entry?: string): Promise<void> {
  const extension = extname(name).toLowerCase()
  const location = entry === undefined ? {} : { entry }

  if (textExtensions.has(extension)) {
    let text: string
    try {
      text = new TextDecoder('utf-8', { fatal: true }).decode(bytes)
    } catch {
      fail()
    }
    for (let index = 0; index < text.length; index++) {
      const code = text.charCodeAt(index)
      if (code < 32 && code !== 9 && code !== 10 && code !== 13) fail()
    }
    budget.capabilities.add('utf8-lines')
    textPart(budget, text, { kind: 'lines', ...location })
    return
  }

  if (extension === '.zip') {
    if (entry !== undefined) {
      omission(budget, 'NESTED_ZIP_NOT_READ', entry)
      return
    }
    const files = await container(bytes, budget)
    for (const [path, content] of files) {
      if (!media[extname(path).toLowerCase()]) {
        omission(budget, 'TYPE_NOT_READ', path)
        continue
      }
      try {
        await extract(path, content, budget, path)
      } catch (error) {
        if (error instanceof SourceError && error.code === 'ATTACHMENT_UNREADABLE')
          omission(budget, 'ENTRY_UNREADABLE', path)
        else throw error
      }
    }
    budget.capabilities.add('archive-entry-locations')
    return
  }

  if (extension === '.pdf') {
    if (!Buffer.from(bytes.subarray(0, 5)).equals(Buffer.from('%PDF-'))) fail()
    const { getDocument } = await import('pdfjs-dist/legacy/build/pdf.mjs')
    const task = getDocument({
      data: new Uint8Array(bytes),
      useSystemFonts: false,
      disableFontFace: true,
      useWasm: false,
      stopAtErrors: true,
      verbosity: 0,
    })
    try {
      const pdf = await task.promise
      if (pdf.numPages > limits.pages) fail('PARSING_LIMIT_EXCEEDED')
      for (let pageNumber = 1; pageNumber <= pdf.numPages; pageNumber++) {
        if (budget.text >= limits.textBytes) {
          omission(budget, 'TEXT_LIMIT', entry)
          break
        }
        const page = await pdf.getPage(pageNumber)
        const content = await page.getTextContent()
        const text = content.items.map(item => ('str' in item ? item.str + (item.hasEOL ? '\n' : ' ') : '')).join('')
        textPart(budget, text, { kind: 'page', page: pageNumber, ...location })
        page.cleanup()
      }
      budget.capabilities.add('pdf-text-pages')
      omission(budget, 'VISUAL_CONTENT_NOT_EXTRACTED', entry)
    } catch (error) {
      if (error instanceof SourceError) throw error
      fail()
    } finally {
      await task.destroy()
    }
    return
  }

  if (extension === '.xlsx') {
    const files = await container(bytes, budget)
    extractXlsx(files, budget, entry)
    budget.capabilities.add('xlsx-sheet-tables')
    omission(budget, 'DOCUMENT_FEATURES_NOT_EXTRACTED', entry)
    return
  }

  if (extension === '.docx' || extension === '.pptx') {
    const files = await container(bytes, budget)
    const types = xml(files.get('[Content_Types].xml'))
    const expected =
      extension === '.docx'
        ? 'application/vnd.openxmlformats-officedocument.wordprocessingml.document.main+xml'
        : 'application/vnd.openxmlformats-officedocument.presentationml.presentation.main+xml'
    if (!nodes(types, 'Override').some(node => attributes(node)['@_ContentType'] === expected)) fail()
    if (extension === '.docx') {
      const part = 'word/document.xml'
      const tree = xml(files.get(part))
      if (!nodes(tree, 'w:document').length) fail()
      const text = nodes(tree, 'w:p')
        .map(node => runText(node['w:p'], 'w:t'))
        .join('\n')
      textPart(budget, text, { kind: 'lines', part, ...location })
      budget.capabilities.add('docx-text-tables')
    } else {
      const tree = xml(files.get('ppt/presentation.xml'))
      if (!nodes(tree, 'p:presentation').length) fail()
      const relations = nodes(xml(files.get('ppt/_rels/presentation.xml.rels')), 'Relationship')
      const slides = nodes(tree, 'p:sldId')
      if (slides.length > limits.pages) fail('PARSING_LIMIT_EXCEEDED')
      for (const [index, slide] of slides.entries()) {
        const id = attributes(slide)['@_r:id']
        const relation = relations.find(node => attributes(node)['@_Id'] === id)
        if (!relation) fail()
        const attrs = attributes(relation)
        if (
          attrs['@_TargetMode'] === 'External' ||
          typeof attrs['@_Target'] !== 'string' ||
          !String(attrs['@_Type']).endsWith('/slide')
        )
          fail()
        const part = posix.normalize(posix.join('ppt', attrs['@_Target']))
        if (!part.startsWith('ppt/slides/')) fail()
        const slideTree = xml(files.get(part))
        if (!nodes(slideTree, 'p:sld').length) fail()
        const text = nodes(slideTree, 'a:p')
          .map(node => runText(node['a:p'], 'a:t'))
          .join('\n')
        const relsPath = posix.join(posix.dirname(part), '_rels', `${posix.basename(part)}.rels`)
        const relsBytes = [...files].find(([name]) => name.toLowerCase() === relsPath.toLowerCase())?.[1]
        let notes = ''
        if (relsBytes) {
          const noteRelation = nodes(xml(relsBytes), 'Relationship').find(node =>
            textAttribute(node, '@_Type')?.endsWith('/notesSlide'),
          )
          if (noteRelation) {
            const target = textAttribute(noteRelation, '@_Target')
            if (
              textAttribute(noteRelation, '@_TargetMode') === 'External' ||
              target === undefined ||
              /^[\\/]/.test(target) ||
              target.includes('\\')
            )
              fail()
            const notesPart = posix.normalize(posix.join(posix.dirname(part), target))
            if (!notesPart.startsWith('ppt/notesSlides/') || !notesPart.endsWith('.xml')) fail()
            const notesBytes = [...files].find(([name]) => name.toLowerCase() === notesPart.toLowerCase())?.[1]
            if (!notesBytes) fail()
            const notesTree = xml(notesBytes)
            if (!nodes(notesTree, 'p:notes').length) fail()
            notes = nodes(notesTree, 'a:p')
              .map(node => runText(node['a:p'], 'a:t'))
              .join('\n')
          }
        }
        const content = notes.trim() ? `${text}\n[Speaker Notes]\n${notes}` : text
        textPart(budget, content, { kind: 'slide', slide: index + 1, part, ...location })
      }
      budget.capabilities.add('pptx-text-tables')
    }
    omission(budget, 'DOCUMENT_FEATURES_NOT_EXTRACTED', entry)
    return
  }

  const expectedFormat = imageFormats[extension]
  if (expectedFormat) {
    const signature = Buffer.from(bytes)
    if (extension === '.png' && !signature.subarray(0, 8).equals(Buffer.from([137, 80, 78, 71, 13, 10, 26, 10]))) fail()
    if (extension === '.jpg' || extension === '.jpeg') {
      if (!signature.subarray(0, 3).equals(Buffer.from([255, 216, 255]))) fail()
    }
    if (extension === '.webp') {
      if (
        signature.length < 12 ||
        signature.subarray(0, 4).toString('latin1') !== 'RIFF' ||
        signature.subarray(8, 12).toString('latin1') !== 'WEBP'
      )
        fail()
    }
    if (extension === '.gif') {
      const header = signature.subarray(0, 6).toString('latin1')
      if (header !== 'GIF87a' && header !== 'GIF89a') fail()
    }
    if (extension === '.avif') {
      const brands = signature.subarray(8, 32).toString('latin1')
      if (
        signature.length < 12 ||
        signature.subarray(4, 8).toString('latin1') !== 'ftyp' ||
        (!brands.includes('avif') && !brands.includes('avis'))
      )
        fail()
    }
    if (extension === '.svg') validateSvgTree(xml(bytes, true))

    const { default: sharp } = await import('sharp')
    const image = sharp(bytes, { failOn: 'warning', limitInputPixels: limits.pixels })
    const metadata = await image.metadata().catch((error: unknown) => {
      if (error instanceof Error && /pixel limit/i.test(error.message)) fail('PARSING_LIMIT_EXCEEDED')
      throw error
    })
    const allowed = extension === '.avif' ? ['heif', 'avif'] : [expectedFormat]
    if (!allowed.includes(String(metadata.format))) fail()
    const encode = (side: number) =>
      image
        .clone()
        .rotate()
        .resize({ width: side, height: side, fit: 'inside', withoutEnlargement: true })
        .png()
        .toBuffer({ resolveWithObject: true })
    let output = await encode(limits.imageSide)
    while (output.data.length > limits.imageBytes) {
      const current = Math.max(output.info.width, output.info.height)
      if (current <= 64) fail('PARSING_LIMIT_EXCEEDED')
      output = await encode(Math.max(64, Math.floor(current * 0.75)))
    }
    budget.expanded += output.data.length
    if (budget.expanded > limits.expandedBytes) fail('PARSING_LIMIT_EXCEEDED')
    budget.parts.push({
      type: 'image',
      data: output.data.toString('base64'),
      mimeType: 'image/png',
      width: output.info.width,
      height: output.info.height,
      location: { kind: 'image', ...location },
    })
    budget.capabilities.add('normalized-image-no-ocr')
    if (metadata.pages && metadata.pages > 1) omission(budget, 'ANIMATION_NOT_READ', entry)
    if (output.info.width !== metadata.width || output.info.height !== metadata.height)
      omission(budget, 'IMAGE_RESIZED', entry)
    return
  }

  fail('ATTACHMENT_TYPE_UNSUPPORTED')
}

export async function extractAttachment(name: string, bytes: Uint8Array): Promise<ParsedAttachment> {
  const mediaType = media[extname(name).toLowerCase()]
  if (!mediaType) fail('ATTACHMENT_TYPE_UNSUPPORTED')
  if (!bytes.length) fail()
  const budget: Budget = { entries: 0, expanded: 0, text: 0, parts: [], omitted: [], capabilities: new Set() }

  try {
    await extract(name, bytes, budget)
  } catch (error) {
    if (error instanceof SourceError && error.code === 'ARCHIVE_UNREADABLE') fail()
    throw error
  }

  if (!budget.parts.length) fail()
  return {
    mediaType,
    parserVersion: attachmentParserVersion,
    capabilities: [...budget.capabilities],
    parts: budget.parts,
    omitted: budget.omitted,
    completeness: budget.omitted.length ? 'partial' : 'complete',
  }
}
