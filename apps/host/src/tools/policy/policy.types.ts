/** Host-only read plans. The model sees tool results, never an executable grant. */
export interface SourceRead {
  readonly text: string
  readonly fingerprint: string
  readonly lineCount: number
}

export interface SourceReadPlan {
  readonly origin: string
  readonly decision: 'allow' | 'ask'
  readonly key: string
  readonly target: string
  readonly identity: string
  readonly read: (signal: AbortSignal) => Promise<SourceRead>
}

export interface SourceListEntry {
  /** Relative path from the workspace root, using `/` separators. */
  readonly path: string
  readonly name: string
  readonly kind: 'file' | 'directory'
  readonly byteSize?: number
  readonly modifiedAt?: string
}

export interface SourceBytes {
  readonly origin: string
  readonly target: string
  readonly decision: 'allow' | 'ask'
  readonly identity: string
  readonly bytes: Uint8Array
  readonly fingerprint: string
  readonly truncated: boolean
}

export interface SourceReadBytesOptions {
  readonly maxBytes?: number
  readonly truncate?: boolean
}

export interface SourceFindOptions {
  readonly limit?: number
  readonly maxDepth?: number
  readonly maxEntries?: number
}

export interface SourceGrepOptions {
  readonly path?: string
  readonly glob?: string
  readonly limit?: number
  readonly maxDepth?: number
  readonly maxEntries?: number
}

export interface SourceGrepMatch {
  readonly path: string
  readonly line: number
  readonly text: string
}

export interface SourceSearchOptions {
  readonly limit?: number
  readonly maxDepth?: number
  readonly maxEntries?: number
}

export interface SourceAccess {
  readonly context: string
  planRead(path: string, external: boolean, signal: AbortSignal): Promise<SourceReadPlan>
  readBytes(
    path: string,
    external: boolean,
    signal: AbortSignal,
    options?: SourceReadBytesOptions,
  ): Promise<SourceBytes>
  list(
    path: string,
    signal: AbortSignal,
  ): Promise<{
    readonly entries: readonly SourceListEntry[]
    readonly truncated: boolean
  }>
  find(
    pattern: string,
    path: string,
    signal: AbortSignal,
    options?: SourceFindOptions,
  ): Promise<{ readonly paths: readonly string[]; readonly truncated: boolean }>
  grep(
    query: string,
    options: SourceGrepOptions,
    signal: AbortSignal,
  ): Promise<{ readonly matches: readonly SourceGrepMatch[]; readonly truncated: boolean }>
  searchPaths(
    query: string,
    options: SourceSearchOptions,
    signal: AbortSignal,
  ): Promise<{ readonly entries: readonly SourceListEntry[]; readonly truncated: boolean }>
}

export interface SourceLinkedRoot {
  readonly id: string
  readonly name: string
  readonly path: string
}

export interface SourceAccessOptions {
  readonly root?: string
  readonly linkedRoots?: readonly SourceLinkedRoot[]
  readonly deniedRoots: readonly string[] | (() => readonly string[])
  /** Rechecked before and after every operation, including after an approval wait. */
  readonly validate?: () => Promise<void>
}

export class SourceError extends Error {
  constructor(public readonly code: string) {
    super(code)
    this.name = 'SourceError'
  }
}
