import { createHash, randomUUID } from 'node:crypto'
import { win32 } from 'node:path'
import type { PptxPicture, PptxPictureFile, PptxShape, PptxShapeFile, PptxSlideFacts } from '@deckagent/design'
import type { BrandFileKind, BrandFileList, BrandFileUse, BrandFileView } from '@deckagent/host-contracts'
import { DesignSystemError } from './design-systems.errors.ts'
import { readDocxStyle } from './docx-styles.ts'
import { readFontFile } from './font-files.ts'
import type { PptxLayout, PptxSlideImage, PptxStyle } from './pptx-pictures.ts'

const MAX_FILES = 10
const MAX_SETUPS = 8
const MAX_BYTES = 20 * 1024 * 1024
const NAME_LIMIT = 255
/** The first pages of a brand PDF that give an image. `attachmentLimits.pdfPages` has the same value. */
export const PDF_PAGES = 4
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
  readonly use: Exclude<BrandFileUse, 'reference'>
  readonly useSource: 'words' | 'file'
  readonly mediaType: 'image/png' | 'image/jpeg' | 'image/svg+xml' | 'font/ttf' | 'font/otf' | 'font/woff2'
  readonly bytes: Uint8Array
  /** Only a font file has the count of the Vietnamese letters without a glyph. */
  readonly vietnameseMissing?: number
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

/** The PNG of one page of a brand PDF. The first page has the number 1. */
export type PdfPage = { page: number; bytes: Uint8Array }

/** The observed style and the first page images of a brand PDF (FR-099.e). */
export type PdfFacts = {
  pageCount: number
  summary: string | null
  pages: PdfPage[]
  /** True when each page is wider than it is high, as the pages of a slide deck. */
  isLandscape: boolean
}

/** The parser of the files. `AttachmentParser` implements it. */
export interface BrandFileParser {
  parse(input: {
    readonly name: string
    readonly bytes: Uint8Array
    readonly signal: AbortSignal
    /** Accepts a presentation or a PDF without text, and reads the pages of a PDF (FR-099.e). */
    readonly brandFile?: true
  }): Promise<{
    readonly parts: readonly { readonly type: string; readonly text?: string; readonly location: PartLocation }[]
    readonly omitted?: readonly { readonly code: string; readonly entry?: string }[]
    readonly pdf?: PdfFacts
  }>
}

export interface BrandTextFile {
  readonly name: string
  readonly parts: readonly { readonly label: string; readonly text: string }[]
}

export interface PptxSample {
  readonly name: string
  readonly slides: readonly PptxSlideFacts[]
  readonly shapes: readonly PptxShape[]
  readonly layouts?: readonly PptxLayout[]
  readonly hash: string
  readonly aspectRatio?: number
  /** The pictures of the slides, for the slide images (FR-162). */
  readonly images?: readonly PptxSlideImage[]
}

export type PdfSample = { name: string; pageCount: number; pages: readonly PdfPage[]; isLandscape: boolean }

interface StoredFile {
  view: BrandFileView
  readonly selected?: BrandFileUse | null
  readonly parts: BrandTextFile['parts']
  /** The files of a ZIP file that give nothing to the design. */
  readonly unusedEntries: readonly string[]
  readonly kept?: Pick<BrandKeptFile, 'mediaType' | 'bytes' | 'vietnameseMissing'>
  readonly pdf?: Omit<PdfSample, 'name'>
  readonly pictures?: readonly PptxPicture[]
  readonly style?: {
    readonly slideCount: number
    readonly shapes: readonly PptxShape[]
    readonly sample: PptxSample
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

/** The reasons of the parser for a file of a ZIP file that it does not read. */
const UNREAD_ENTRY = new Set(['TYPE_NOT_READ', 'NESTED_ZIP_NOT_READ', 'ENTRY_UNREADABLE'])
/** The files that an operating system adds to a ZIP file. The user does not know them. */
const SYSTEM_ENTRY = /(?:^|\/)(?:__MACOSX\/|\.|Thumbs\.db$|desktop\.ini$)/iu

/**
 * The files of a ZIP file that give nothing to the design: a file that the parser does not read, an image, and a
 * presentation, because the Host reads the look of a presentation only from a file of its own.
 */
function unusedEntries({ parts, omitted = [] }: Awaited<ReturnType<BrandFileParser['parse']>>): string[] {
  const names = [
    ...omitted.flatMap(({ code, entry }) => (UNREAD_ENTRY.has(code) ? [entry] : [])),
    ...parts.flatMap(({ type, location }) => (type === 'image' || location.kind === 'slide' ? [location.entry] : [])),
  ]
  return [...new Set(names)].flatMap(name => (name !== undefined && !SYSTEM_ENTRY.test(name) ? [name] : []))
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
    private readonly readImages: (bytes: Uint8Array) => Promise<readonly PptxSlideImage[]> = async () => [],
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
    const keptLimit = keptType?.kind === 'font' ? KEPT_MAX_BYTES : MAX_BYTES
    const chunks: Uint8Array[] = []
    let byteSize = 0
    for await (const chunk of input.bytes) {
      byteSize += chunk.byteLength
      if (READ_TYPES.has(type) || (keptType && byteSize <= keptLimit)) chunks.push(chunk)
    }

    let state: BrandFileView['state'] = 'ready'
    let rejectionCode: string | null = null
    let parts: BrandTextFile['parts'] = []
    let unused: readonly string[] = []
    let kept: StoredFile['kept']
    let pdf: StoredFile['pdf']
    let pictures: readonly PptxPicture[] = []
    let style: StoredFile['style']
    if (keptType && byteSize > keptLimit) {
      rejectionCode = keptType.kind === 'image' ? 'ATTACHMENT_TOO_LARGE' : 'BRAND_ASSET_TOO_LARGE'
    } else if (keptType) {
      const { mediaType } = keptType
      const bytes = Buffer.concat(chunks)
      const font =
        mediaType === 'font/ttf' || mediaType === 'font/otf' || mediaType === 'font/woff2'
          ? readFontFile(mediaType, bytes)
          : undefined
      if (!firstBytesMatch(mediaType, bytes) || font === null) rejectionCode = 'ATTACHMENT_UNREADABLE'
      else kept = { mediaType, bytes, ...font }
    } else if (READ_TYPES.has(type)) {
      try {
        const parsed = await this.parser.parse({
          name,
          bytes: Buffer.concat(chunks),
          signal: input.signal,
          brandFile: true,
        })
        parts = parsed.parts.flatMap(part =>
          part.type === 'text' && part.text !== undefined ? [{ label: labelOf(part.location), text: part.text }] : [],
        )
        unused = unusedEntries(parsed)
        if (type === 'pptx') {
          const bytes = new Uint8Array(Buffer.concat(chunks))
          const hash = createHash('sha256').update(bytes).digest('hex')
          pictures = await this.readPictures(bytes)
          const { slideCount, shapes, slides, layouts, aspectRatio, summary } = await this.readStyle(bytes)
          const images = await this.readImages(bytes)
          style = {
            slideCount,
            shapes,
            sample: {
              name,
              slides,
              shapes,
              hash,
              images,
              ...(layouts === undefined ? {} : { layouts }),
              ...(aspectRatio === undefined ? {} : { aspectRatio }),
            },
          }
          if (summary !== null) parts = [{ label: 'style summary', text: summary }, ...parts]
        }
        if (type === 'docx' && parts.length > 0) {
          const summary = await readDocxStyle(new Uint8Array(Buffer.concat(chunks)))
          if (summary !== null) parts = [{ label: 'style summary', text: summary }, ...parts]
        }
        if (parsed.pdf) {
          const { summary, ...facts } = parsed.pdf
          pdf = facts
          // A PDF with outlined text has no text part, and its summary still gives exact colours without an image.
          if (summary !== null) parts = [{ label: 'style summary', text: summary }, ...parts]
        }
        // The slides of a presentation without text still give its slide layout and its slide images (FR-099.k).
        if (parts.length === 0 && !style?.slideCount && !pdf?.pages.length) rejectionCode = 'ATTACHMENT_UNREADABLE'
      } catch (error) {
        if (input.signal.aborted) throw error
        rejectionCode = failureCode(error)
      }
    } else rejectionCode = 'ATTACHMENT_TYPE_UNSUPPORTED'
    if (rejectionCode !== null) {
      state = 'rejected'
      parts = []
      unused = []
      kept = undefined
      pdf = undefined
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
      read: state === 'ready' && READ_TYPES.has(type) && (type !== 'pdf' || parts.length > 0),
      kind: kindOf(type),
      use: null,
    }
    const setup = this.open(input.sessionId)
    if (setup.files.length >= MAX_FILES) throw new DesignSystemError('BRAND_FILE_COUNT_EXCEEDED')
    const file: StoredFile = {
      view,
      parts,
      unusedEntries: unused,
      ...(kept ? { kept } : {}),
      ...(pdf ? { pdf } : {}),
      ...(pictures.length > 0 ? { pictures } : {}),
      ...(style ? { style } : {}),
    }
    setup.files.push(file)
    this.refreshUses(setup)
    setup.changed = ++this.clock
    return file.view
  }

  list(setupId: string): BrandFileList {
    return { setupId, files: (this.setups.get(setupId)?.files ?? []).map(file => file.view) }
  }

  remove(setupId: string, fileId: string): BrandFileList {
    const setup = this.setups.get(setupId)
    const index = setup?.files.findIndex(file => file.view.fileId === fileId) ?? -1
    if (!setup || index < 0) throw new DesignSystemError('BRAND_FILE_NOT_FOUND')
    setup.files.splice(index, 1)
    this.refreshUses(setup)
    setup.changed = ++this.clock
    return this.list(setupId)
  }

  /** Only reference images can share a use. */
  setUse(setupId: string, fileId: string, use: BrandFileUse | null): BrandFileList {
    const setup = this.setups.get(setupId)
    const file = setup?.files.find(item => item.view.fileId === fileId)
    if (!setup || !file) throw new DesignSystemError('BRAND_FILE_NOT_FOUND')
    if (use !== null) {
      const allowed =
        file.view.state === 'ready' &&
        (use === 'logo' || use === 'reference' ? file.view.kind === 'image' : file.view.kind === 'font')
      if (!allowed) throw new DesignSystemError('BRAND_FILE_USE_INVALID')
      if (use === 'logo' && file.view.byteSize > LOGO_MAX_BYTES) throw new DesignSystemError('BRAND_ASSET_TOO_LARGE')
    }

    for (const [index, other] of setup.files.entries()) {
      if (other === file) setup.files[index] = { ...file, selected: use }
      else if (use !== null && use !== 'reference' && other.selected === use)
        setup.files[index] = { ...other, selected: null }
    }
    this.refreshUses(setup)
    setup.changed = ++this.clock
    return this.list(setupId)
  }

  references(setupId: string) {
    return (this.setups.get(setupId)?.files ?? []).flatMap(file =>
      file.kept && file.view.state === 'ready' && file.view.use === 'reference'
        ? [{ name: file.view.name, bytes: file.kept.bytes }]
        : [],
    )
  }

  /** The logo and font files with a use, in the upload order. */
  keptFiles(setupId: string): readonly BrandKeptFile[] {
    return (this.setups.get(setupId)?.files ?? []).flatMap(({ view, kept }) =>
      kept && view.state === 'ready' && view.use !== null && view.use !== 'reference' && view.useSource
        ? [{ name: view.name, use: view.use, useSource: view.useSource, ...kept }]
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
  pptxSlides(setupId: string): readonly PptxSample[] {
    return (this.setups.get(setupId)?.files ?? []).flatMap(file =>
      file.style && file.view.state === 'ready' ? [file.style.sample] : [],
    )
  }

  /** The page images of each ready PDF, in the upload order (FR-099.e, FR-162). */
  pdfSamples(setupId: string): readonly PdfSample[] {
    return (this.setups.get(setupId)?.files ?? []).flatMap(file =>
      file.pdf && file.view.state === 'ready' ? [{ name: file.view.name, ...file.pdf }] : [],
    )
  }

  /** The files that the model reads, in the upload order. */
  readFiles(setupId: string): readonly BrandTextFile[] {
    return (this.setups.get(setupId)?.files ?? [])
      .filter(file => file.view.read)
      .map(file => ({ name: file.view.name, parts: file.parts }))
  }

  /** The files of each ZIP file that give nothing to the design, in the upload order. */
  unusedEntries(setupId: string): readonly { readonly name: string; readonly entries: readonly string[] }[] {
    return (this.setups.get(setupId)?.files ?? []).flatMap(file =>
      file.unusedEntries.length > 0 ? [{ name: file.view.name, entries: file.unusedEntries }] : [],
    )
  }

  private suggestedUse(file: StoredFile): BrandFileUse | null {
    const { name, kind, byteSize } = file.view
    const tokens = win32
      .parse(name)
      .name.toLowerCase()
      .split(/[^\p{L}\p{N}]+/u)
    if (kind === 'image') return byteSize <= LOGO_MAX_BYTES && tokens.includes('logo') ? 'logo' : null
    if (kind !== 'font') return null

    const heading = tokens.includes('head') || tokens.includes('heading')
    const body = tokens.includes('body')
    if (heading === body) return null
    return heading ? 'font.heading' : 'font.body'
  }

  private refreshUses(setup: Setup): void {
    // A user claim or a second candidate blocks the role for all suggestions.
    const candidates = new Map<BrandFileUse, StoredFile | null>()
    for (const file of setup.files) {
      const { view, selected } = file
      file.view = { ...view, use: null, useSource: null }
      if (view.state !== 'ready' || !file.kept) continue
      if (selected !== undefined) {
        file.view = { ...view, use: selected, useSource: 'words' }
        if (selected !== null) candidates.set(selected, null)
        continue
      }

      const use = this.suggestedUse(file)
      if (use !== null) candidates.set(use, candidates.has(use) ? null : file)
    }

    for (const [use, file] of candidates) {
      if (file) file.view = { ...file.view, use, useSource: 'file' }
    }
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
