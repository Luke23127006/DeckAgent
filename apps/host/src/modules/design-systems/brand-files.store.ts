import { randomUUID } from 'node:crypto'
import type { PptxPicture, PptxPictureFile, PptxShape, PptxShapeFile, PptxSlideFacts } from '@deckagent/design'
import type { BrandFileKind, BrandFileList, BrandFileUse, BrandFileView } from '@deckagent/host-contracts'
import { DesignSystemError } from './design-systems.errors.ts'
import type { PptxStyle } from './pptx-pictures.ts'

const MAX_FILES = 10
const MAX_SETUPS = 8
const MAX_BYTES = 20 * 1024 * 1024
const NAME_LIMIT = 255
const READ_TYPES = new Set(['txt', 'md', 'pdf', 'docx', 'pptx', 'zip'])
const KEPT_MAX_BYTES = 2 * 1024 * 1024
const LOGO_MAX_BYTES = 256 * 1024
const SVG_HEAD = 1024

type KeptMediaType = BrandKeptFile['mediaType']

const KEPT_TYPES: ReadonlyMap<string, { readonly kind: 'image' | 'font'; readonly mediaType: KeptMediaType }> = new Map(
  [
    ['png', { kind: 'image', mediaType: 'image/png' }],
    ['jpg', { kind: 'image', mediaType: 'image/jpeg' }],
    ['jpeg', { kind: 'image', mediaType: 'image/jpeg' }],
    ['svg', { kind: 'image', mediaType: 'image/svg+xml' }],
    ['ttf', { kind: 'font', mediaType: 'font/ttf' }],
    ['otf', { kind: 'font', mediaType: 'font/otf' }],
    ['woff2', { kind: 'font', mediaType: 'font/woff2' }],
  ],
)

/** A logo or font file of a setup with a use. A save keeps its bytes. */
export interface BrandKeptFile {
  readonly name: string
  readonly use: BrandFileUse
  readonly mediaType: 'image/png' | 'image/jpeg' | 'image/svg+xml' | 'font/ttf' | 'font/otf' | 'font/woff2'
  readonly bytes: Uint8Array
}

const startsWith = (bytes: Uint8Array, head: readonly number[]) => head.every((byte, index) => bytes[index] === byte)
const ascii = (text: string) => [...text].map(char => char.charCodeAt(0))

/** Checks the first bytes of a logo or font file (the Decisions of the plan, First bytes). */
function firstBytesMatch(mediaType: KeptMediaType, bytes: Uint8Array): boolean {
  switch (mediaType) {
    case 'image/png':
      return startsWith(bytes, [0x89, 0x50, 0x4e, 0x47, 0x0d, 0x0a, 0x1a, 0x0a])
    case 'image/jpeg':
      return startsWith(bytes, [0xff, 0xd8, 0xff])
    case 'font/ttf':
      return startsWith(bytes, [0x00, 0x01, 0x00, 0x00]) || startsWith(bytes, ascii('true'))
    case 'font/otf':
      return startsWith(bytes, ascii('OTTO'))
    case 'font/woff2':
      return startsWith(bytes, ascii('wOF2'))
    case 'image/svg+xml': {
      let text: string
      try {
        text = new TextDecoder('utf-8', { fatal: true }).decode(bytes)
      } catch {
        return false
      }
      return text.slice(0, SVG_HEAD).includes('<svg') && !/<script/i.test(text)
    }
  }
}

function kindOf(type: string): BrandFileKind | null {
  if (READ_TYPES.has(type)) return 'text'
  return KEPT_TYPES.get(type)?.kind ?? null
}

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
  view: BrandFileView
  readonly parts: BrandTextFile['parts']
  readonly kept?: { readonly mediaType: KeptMediaType; readonly bytes: Uint8Array }
  readonly pictures?: readonly PptxPicture[]
  readonly style?: {
    readonly slideCount: number
    readonly shapes: readonly PptxShape[]
    readonly slides: readonly PptxSlideFacts[]
  }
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
 * Holds the brand files of each setup in memory: the name, the size, the state, the text parts, and the bytes of a
 * logo or font file. A setup that nobody deletes goes when the ninth setup arrives.
 */
export class BrandFileStore {
  readonly maxBytes = MAX_BYTES
  private readonly setups = new Map<string, Setup>()
  private clock = 0

  constructor(
    private readonly parser: BrandFileParser,
    private readonly readPictures: (bytes: Uint8Array) => Promise<readonly PptxPicture[]> = async () => [],
    private readonly readStyle: (bytes: Uint8Array) => Promise<PptxStyle> = async () => ({
      slideCount: 0,
      shapes: [],
      summary: null,
      slides: [],
    }),
  ) {}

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
    const keptType = KEPT_TYPES.get(type)
    const keptLimit = keptType?.kind === 'image' ? LOGO_MAX_BYTES : KEPT_MAX_BYTES
    const chunks: Uint8Array[] = []
    let byteSize = 0
    for await (const chunk of input.bytes) {
      byteSize += chunk.byteLength
      if (READ_TYPES.has(type) || (keptType && byteSize <= keptLimit)) chunks.push(chunk)
    }

    let state: BrandFileView['state'] = 'ready'
    let rejectionCode: string | null = null
    let parts: BrandTextFile['parts'] = []
    let kept: StoredFile['kept']
    let pictures: readonly PptxPicture[] = []
    let style: StoredFile['style']
    if (keptType) {
      const bytes = new Uint8Array(Buffer.concat(chunks))
      if (byteSize > keptLimit) rejectionCode = 'BRAND_ASSET_TOO_LARGE'
      else if (!firstBytesMatch(keptType.mediaType, bytes)) rejectionCode = 'ATTACHMENT_UNREADABLE'
      else kept = { mediaType: keptType.mediaType, bytes }
    } else if (READ_TYPES.has(type)) {
      try {
        const parsed = await this.parser.parse({ name, bytes: Buffer.concat(chunks), signal: input.signal })
        parts = parsed.parts.flatMap(part =>
          part.type === 'text' && part.text !== undefined ? [{ label: labelOf(part.location), text: part.text }] : [],
        )
        if (parts.length === 0) rejectionCode = 'ATTACHMENT_UNREADABLE'
        else if (type === 'pptx') {
          const bytes = new Uint8Array(Buffer.concat(chunks))
          pictures = await this.readPictures(bytes)
          const read = await this.readStyle(bytes)
          style = { slideCount: read.slideCount, shapes: read.shapes, slides: read.slides }
          if (read.summary !== null) parts = [{ label: 'style summary', text: read.summary }, ...parts]
        }
      } catch (error) {
        if (input.signal.aborted) throw error
        rejectionCode = failureCode(error)
      }
    } else rejectionCode = 'ATTACHMENT_TYPE_UNSUPPORTED'
    if (rejectionCode !== null) {
      state = 'rejected'
      parts = []
      kept = undefined
      pictures = []
      style = undefined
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
      kind: kindOf(type),
      use: null,
    }
    const setup = this.open(input.sessionId)
    if (setup.files.length >= MAX_FILES) throw new DesignSystemError('BRAND_FILE_COUNT_EXCEEDED')
    const use = kept
      ? this.firstFreeUse(setup, keptType?.kind === 'image' ? ['logo'] : ['font.heading', 'font.body'])
      : null
    setup.files.push({
      view: { ...view, use },
      parts,
      ...(kept ? { kept } : {}),
      ...(pictures.length > 0 ? { pictures } : {}),
      ...(style ? { style } : {}),
    })
    setup.changed = ++this.clock
    return { ...view, use }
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

  /** Sets the use of a logo or font file. Another file with the same use gets `null`. */
  setUse(setupId: string, fileId: string, use: BrandFileUse | null): BrandFileList {
    const setup = this.setups.get(setupId)
    const file = setup?.files.find(item => item.view.fileId === fileId)
    if (!setup || !file) throw new DesignSystemError('BRAND_FILE_NOT_FOUND')
    if (use !== null) {
      const allowed =
        file.view.state === 'ready' && (use === 'logo' ? file.view.kind === 'image' : file.view.kind === 'font')
      if (!allowed) throw new DesignSystemError('BRAND_FILE_USE_INVALID')
      for (const other of setup.files) if (other.view.use === use) other.view = { ...other.view, use: null }
    }
    file.view = { ...file.view, use }
    setup.changed = ++this.clock
    return this.list(setupId)
  }

  /** The logo and font files with a use, in the upload order. */
  keptFiles(setupId: string): readonly BrandKeptFile[] {
    return (this.setups.get(setupId)?.files ?? []).flatMap(file =>
      file.kept && file.view.state === 'ready' && file.view.use !== null
        ? [{ name: file.view.name, use: file.view.use, mediaType: file.kept.mediaType, bytes: file.kept.bytes }]
        : [],
    )
  }

  clear(setupId: string): BrandFileList {
    this.setups.delete(setupId)
    return { setupId, files: [] }
  }

  /** The pictures of each ready sample PPTX, in the upload order (FR-099.h). */
  pptxPictures(setupId: string): readonly PptxPictureFile[] {
    return (this.setups.get(setupId)?.files ?? []).flatMap(file =>
      file.pictures && file.view.state === 'ready' ? [{ name: file.view.name, pictures: file.pictures }] : [],
    )
  }

  /** The filled shapes of each ready sample PPTX, in the upload order (FR-099.j). */
  pptxShapes(setupId: string): readonly PptxShapeFile[] {
    return (this.setups.get(setupId)?.files ?? []).flatMap(file =>
      file.style && file.view.state === 'ready'
        ? [{ name: file.view.name, slideCount: file.style.slideCount, shapes: file.style.shapes }]
        : [],
    )
  }

  /** The slides of each ready sample PPTX, in the upload order (FR-099.k). */
  pptxSlides(setupId: string): readonly { readonly name: string; readonly slides: readonly PptxSlideFacts[] }[] {
    return (this.setups.get(setupId)?.files ?? []).flatMap(file =>
      file.style && file.view.state === 'ready' ? [{ name: file.view.name, slides: file.style.slides }] : [],
    )
  }

  /** The files that the model reads, in the upload order. */
  readFiles(setupId: string): readonly BrandTextFile[] {
    return (this.setups.get(setupId)?.files ?? [])
      .filter(file => file.view.read)
      .map(file => ({ name: file.view.name, parts: file.parts }))
  }

  private firstFreeUse(setup: Setup, uses: readonly BrandFileUse[]): BrandFileUse | null {
    return uses.find(use => !setup.files.some(file => file.view.use === use)) ?? null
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
