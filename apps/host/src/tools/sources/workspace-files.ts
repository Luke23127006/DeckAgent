import { extname } from 'node:path'
import type { WorkspaceFileEntry } from '@deckagent/host-contracts'
import type { AttachmentParser } from './attachment-parser.ts'
import { attachmentLimits } from './attachment.types.ts'
import type { ParsedAttachment } from './attachment.types.ts'
import { SourceError } from '../policy/policy.types.ts'
import { createSourceAccess } from '../policy/source-access.ts'

const previewTextBudget = 64 * 1024

const parserDocuments = new Set([
  '.pdf',
  '.docx',
  '.pptx',
  '.xlsx',
  '.zip',
  '.png',
  '.jpg',
  '.jpeg',
  '.webp',
  '.gif',
  '.avif',
  '.svg',
])

export interface WorkspaceFileAccessResult {
  readonly entries: readonly WorkspaceFileEntry[]
  readonly truncated: boolean
}

export interface WorkspaceFilePreviewResult {
  readonly kind: 'text' | 'image'
  readonly contentType: string
  readonly text?: string
  readonly imageBase64?: string
  readonly truncated: boolean
  readonly omitted?: readonly string[]
}

export interface WorkspaceFileAccessAdapter {
  list(folder: string, path: string | undefined, signal: AbortSignal): Promise<WorkspaceFileAccessResult>
  search(
    folder: string,
    query: string,
    limit: number | undefined,
    signal: AbortSignal,
  ): Promise<WorkspaceFileAccessResult>
  preview(folder: string, path: string, signal: AbortSignal): Promise<WorkspaceFilePreviewResult>
}

function mapSourceError(error: unknown): never {
  if (error instanceof SourceError) {
    if (
      error.code === 'WORKSPACE_FILE_FORBIDDEN' ||
      error.code === 'WORKSPACE_FILE_NOT_FOUND' ||
      error.code === 'WORKSPACE_FILE_UNREADABLE'
    )
      throw error
    if (error.code === 'SOURCE_ACCESS_DENIED' || error.code === 'SOURCE_OUTSIDE_WORKSPACE')
      throw new SourceError('WORKSPACE_FILE_FORBIDDEN')
    if (error.code === 'SOURCE_UNAVAILABLE') throw new SourceError('WORKSPACE_FILE_NOT_FOUND')
    throw new SourceError('WORKSPACE_FILE_UNREADABLE')
  }
  throw new SourceError('WORKSPACE_FILE_UNREADABLE')
}

function isParserDocument(filePath: string): boolean {
  return parserDocuments.has(extname(filePath).toLowerCase())
}

function contentTypeOf(filePath: string): string {
  const extension = extname(filePath).toLowerCase()
  if (extension === '.md') return 'text/markdown'
  if (extension === '.json') return 'application/json'
  return 'text/plain'
}

function truncateUtf8(value: string, maxBytes: number): { readonly text: string; readonly truncated: boolean } {
  const bytes = Buffer.from(value)
  if (bytes.length <= maxBytes) return { text: value, truncated: false }
  let end = maxBytes
  while (end > 0 && end < bytes.length && (bytes[end]! & 0xc0) === 0x80) end--
  return { text: bytes.subarray(0, end).toString('utf8'), truncated: true }
}

function decodeTextPrefix(bytes: Uint8Array, mayBeTruncated: boolean): string | undefined {
  if (!bytes.length) return ''
  if (bytes.includes(0)) return undefined
  const decoder = new TextDecoder('utf-8', { fatal: true })
  for (let cut = 0; cut <= (mayBeTruncated ? 3 : 0); cut++) {
    if (cut >= bytes.length) break
    try {
      return decoder.decode(bytes.subarray(0, bytes.length - cut))
    } catch {
      // A truncated multibyte sequence may need the final bytes removed.
    }
  }
  return undefined
}

function entryOf(entry: {
  readonly path: string
  readonly name: string
  readonly kind: 'file' | 'directory'
  readonly byteSize?: number
  readonly modifiedAt?: string
}): WorkspaceFileEntry {
  return {
    path: entry.path,
    name: entry.name,
    kind: entry.kind,
    ...(entry.byteSize === undefined ? {} : { byteSize: entry.byteSize }),
    ...(entry.modifiedAt === undefined ? {} : { modifiedAt: entry.modifiedAt }),
  }
}

function omittedOf(parsed: ParsedAttachment): readonly string[] {
  return [...new Set(parsed.omitted.map(item => item.code))]
}

export type WorkspaceFileAccessInput = AttachmentParser | { readonly parser: AttachmentParser }

function isParser(value: unknown): value is AttachmentParser {
  return typeof value === 'object' && value !== null && 'parse' in value && typeof value.parse === 'function'
}

/** Read-only workspace file adapter over the source-access policy and attachment parser. */
export function createWorkspaceFileAccess(input: WorkspaceFileAccessInput): WorkspaceFileAccessAdapter {
  const parser = isParser(input) ? input : input.parser
  const sourceAccess = (folder: string) =>
    createSourceAccess({ root: folder, deniedRoots: [] }).catch(error => mapSourceError(error))

  return {
    async list(folder, path, signal) {
      try {
        const access = await sourceAccess(folder)
        const listed = await access.list(path ?? '', signal)
        return {
          entries: listed.entries.map(entry =>
            entryOf({
              path: entry.path,
              name: entry.name,
              kind: entry.kind,
              ...(entry.byteSize === undefined ? {} : { byteSize: entry.byteSize }),
              ...(entry.modifiedAt === undefined ? {} : { modifiedAt: entry.modifiedAt }),
            }),
          ),
          truncated: listed.truncated,
        }
      } catch (error) {
        mapSourceError(error)
      }
    },
    async search(folder, query, limit, signal) {
      try {
        const access = await sourceAccess(folder)
        const found = await access.searchPaths(
          query,
          { limit: Math.max(1, Math.min(limit ?? 200, 200)), maxDepth: 12, maxEntries: 10_000 },
          signal,
        )
        return {
          entries: found.entries.map(entry => entryOf(entry)),
          truncated: found.truncated,
        }
      } catch (error) {
        mapSourceError(error)
      }
    },
    async preview(folder, path, signal) {
      try {
        const access = await sourceAccess(folder)
        if (isParserDocument(path)) {
          const read = await access.readBytes(path, false, signal, { maxBytes: attachmentLimits.bytes })
          const parsed = await parser.parse({
            name: path.split(/[\\/]/).at(-1) ?? 'source',
            bytes: read.bytes,
            signal,
          })
          const omitted = omittedOf(parsed)
          const text = parsed.parts
            .filter(part => part.type === 'text')
            .map(part => (part.type === 'text' ? part.text : ''))
            .join('\n')
          const image = parsed.parts.find(part => part.type === 'image')
          if (!text && image && image.type === 'image') {
            return {
              kind: 'image',
              contentType: 'image/png',
              imageBase64: image.data,
              truncated: false,
              ...(omitted.length ? { omitted } : {}),
            }
          }
          const truncated = truncateUtf8(text, previewTextBudget)
          return {
            kind: 'text',
            contentType: parsed.mediaType,
            text: truncated.text,
            truncated: truncated.truncated || parsed.omitted.some(item => item.code === 'TEXT_LIMIT'),
            ...(omitted.length ? { omitted } : {}),
          }
        }
        const read = await access.readBytes(path, false, signal, {
          maxBytes: previewTextBudget,
          truncate: true,
        })
        const text = decodeTextPrefix(read.bytes, read.truncated)
        if (text === undefined) throw new SourceError('WORKSPACE_FILE_UNREADABLE')
        return {
          kind: 'text',
          contentType: contentTypeOf(path),
          text,
          truncated: read.truncated,
        }
      } catch (error) {
        mapSourceError(error)
      }
    },
  }
}
