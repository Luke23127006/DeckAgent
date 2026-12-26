export const attachmentLimits = Object.freeze({
  files: 10,
  bytes: 20 * 1024 * 1024,
  expandedBytes: 64 * 1024 * 1024,
  entryBytes: 16 * 1024 * 1024,
  // A PPTX of 35 slides with pictures has more than 200 entries. The byte budgets above bound the work.
  entries: 1000,
  pages: 200,
  // The pages of a brand PDF that give an image.
  pdfPages: 4,
  pixels: 16_000_000,
  imageSide: 1600,
  // Base64 tool output must fit the pinned CLI's bounded JSON event stream.
  imageBytes: 256 * 1024,
  textBytes: 2 * 1024 * 1024,
  preparationMs: 30_000,
})

/** Versioned with the extraction behavior; historical results never acquire new capabilities implicitly. */
export const attachmentParserVersion = 'b03-parser-v1'

export interface AttachmentLocation {
  readonly kind: 'lines' | 'page' | 'slide' | 'image'
  readonly start?: number
  readonly end?: number
  readonly page?: number
  readonly slide?: number
  readonly part?: string
  readonly entry?: string
}

export type AttachmentPart =
  | { readonly type: 'text'; readonly text: string; readonly location: AttachmentLocation }
  | {
      readonly type: 'image'
      readonly data: string
      readonly mimeType: 'image/png'
      readonly location: AttachmentLocation
      readonly width: number
      readonly height: number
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

export interface ParsedAttachment {
  readonly mediaType: string
  readonly parserVersion: string
  readonly capabilities: readonly string[]
  readonly completeness: 'complete' | 'partial'
  readonly parts: readonly AttachmentPart[]
  readonly omitted: readonly { readonly code: string; readonly entry?: string }[]
  /** Only a brand file of the type PDF has these facts. */
  readonly pdf?: PdfFacts
}

export interface AttachmentParseInput {
  readonly name: string
  readonly bytes: Uint8Array
  readonly signal: AbortSignal
  /** A brand file can be a presentation without text (FR-099.e). A chat attachment always needs content. */
  readonly brandFile?: true
}
