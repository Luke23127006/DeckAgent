import { randomUUID } from 'node:crypto'
import type { BrandFileList, BrandFileView } from '@deckagent/host-contracts'
import { DesignSystemError } from './design-systems.errors.ts'

const MAX_FILES = 10
const MAX_SETUPS = 8
const MAX_BYTES = 20 * 1024 * 1024
const NAME_LIMIT = 255
const READ_TYPES = new Set(['txt', 'md', 'pdf', 'docx', 'pptx', 'zip'])
const KEPT_TYPES = new Set(['png', 'jpg', 'jpeg', 'svg', 'ttf', 'otf', 'woff2'])

interface PartLocation {
  readonly kind: 'lines' | 'page' | 'slide' | 'image'
  readonly start?: number
  readonly end?: number
  readonly page?: number
  readonly slide?: number
  readonly entry?: string
}

/** The parser of the files. `AttachmentParser` implements it. */
export interface BrandFileParser {
  parse(input: { readonly name: string; readonly bytes: Uint8Array; readonly signal: AbortSignal }): Promise<{
    readonly parts: readonly { readonly type: string; readonly text?: string; readonly location: PartLocation }[]
  }>
}

export interface BrandTextFile {
  readonly name: string
  readonly parts: readonly { readonly label: string; readonly text: string }[]
}

interface StoredFile {
  readonly view: BrandFileView
  readonly parts: BrandTextFile['parts']
}

interface Setup {
  readonly files: StoredFile[]
  changed: number
}

function cleanName(raw: string): string {
  const name = [...raw]
    .map(char => {
      const code = char.codePointAt(0) ?? 0
      return code < 0x20 || code === 0x7f ? '_' : char
    })
    .join('')
    .trim()
  const cut = [...name].slice(0, NAME_LIMIT).join('')
  return cut === '' ? 'file' : cut
}

function extensionOf(name: string): string {
  const dot = name.lastIndexOf('.')
  return dot < 0 ? '' : name.slice(dot + 1).toLowerCase()
}

function labelOf(location: PartLocation): string {
  let label: string
  if (location.kind === 'page') label = `p. ${location.page ?? 1}`
  else if (location.kind === 'slide') label = `slide ${location.slide ?? 1}`
  else {
    const start = location.start ?? 1
    label = `lines ${start}-${location.end ?? start}`
  }
  return location.entry === undefined ? label : `${label} (${location.entry})`
}

function failureCode(error: unknown): string {
  const code = typeof error === 'object' && error !== null && 'code' in error ? error.code : undefined
  return code === 'PARSING_LIMIT_EXCEEDED' ? code : 'ATTACHMENT_UNREADABLE'
}

/**
 * Holds the brand files of each setup in memory: the name, the size, the state and the text parts, never the bytes.
 * A save of a design system does not use it, so a setup that nobody deletes goes when the ninth setup arrives.
 */
export class BrandFileStore {
  readonly maxBytes = MAX_BYTES
  private readonly setups = new Map<string, Setup>()
  private clock = 0

  constructor(private readonly parser: BrandFileParser) {}

  async upload(input: {
    readonly sessionId: string
    readonly name: string
    readonly expectedRevision: number
    readonly bytes: AsyncIterable<Uint8Array>
    readonly signal: AbortSignal
    readonly complete?: Promise<void>
  }): Promise<BrandFileView> {
    if ((this.setups.get(input.sessionId)?.files.length ?? 0) >= MAX_FILES)
      throw new DesignSystemError('BRAND_FILE_COUNT_EXCEEDED')
    const name = cleanName(input.name)
    const type = extensionOf(name)
    const chunks: Uint8Array[] = []
    let byteSize = 0
    for await (const chunk of input.bytes) {
      byteSize += chunk.byteLength
      if (READ_TYPES.has(type)) chunks.push(chunk)
    }

    let state: BrandFileView['state'] = 'ready'
    let rejectionCode: string | null = null
    let parts: BrandTextFile['parts'] = []
    if (READ_TYPES.has(type)) {
      try {
        const parsed = await this.parser.parse({ name, bytes: Buffer.concat(chunks), signal: input.signal })
        parts = parsed.parts.flatMap(part =>
          part.type === 'text' && part.text !== undefined ? [{ label: labelOf(part.location), text: part.text }] : [],
        )
        if (parts.length === 0) rejectionCode = 'ATTACHMENT_UNREADABLE'
      } catch (error) {
        if (input.signal.aborted) throw error
        rejectionCode = failureCode(error)
      }
    } else if (!KEPT_TYPES.has(type)) rejectionCode = 'ATTACHMENT_TYPE_UNSUPPORTED'
    if (rejectionCode !== null) {
      state = 'rejected'
      parts = []
    }

    await input.complete
    input.signal.throwIfAborted()
    const view: BrandFileView = {
      fileId: `bf-${randomUUID()}`,
      name,
      byteSize,
      state,
      rejectionCode,
      read: state === 'ready' && parts.length > 0,
    }
    const setup = this.open(input.sessionId)
    if (setup.files.length >= MAX_FILES) throw new DesignSystemError('BRAND_FILE_COUNT_EXCEEDED')
    setup.files.push({ view, parts })
    setup.changed = ++this.clock
    return view
  }

  list(setupId: string): BrandFileList {
    return { setupId, files: (this.setups.get(setupId)?.files ?? []).map(file => file.view) }
  }

  remove(setupId: string, fileId: string): BrandFileList {
    const setup = this.setups.get(setupId)
    const index = setup?.files.findIndex(file => file.view.fileId === fileId) ?? -1
    if (!setup || index < 0) throw new DesignSystemError('BRAND_FILE_NOT_FOUND')
    setup.files.splice(index, 1)
    setup.changed = ++this.clock
    return this.list(setupId)
  }

  clear(setupId: string): BrandFileList {
    this.setups.delete(setupId)
    return { setupId, files: [] }
  }

  /** The files that the model reads, in the upload order. */
  readFiles(setupId: string): readonly BrandTextFile[] {
    return (this.setups.get(setupId)?.files ?? [])
      .filter(file => file.view.read)
      .map(file => ({ name: file.view.name, parts: file.parts }))
  }

  private open(setupId: string): Setup {
    const found = this.setups.get(setupId)
    if (found) return found
    if (this.setups.size >= MAX_SETUPS) {
      const oldest = [...this.setups].reduce((a, b) => (b[1].changed < a[1].changed ? b : a))
      this.setups.delete(oldest[0])
    }
    const created: Setup = { files: [], changed: ++this.clock }
    this.setups.set(setupId, created)
    return created
  }
}
