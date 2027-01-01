import { createHash } from 'node:crypto'
import { constants, type BigIntStats } from 'node:fs'
import { lstat, open, opendir, readdir, realpath, stat } from 'node:fs/promises'
import { basename, isAbsolute, join, parse, relative, resolve, sep, win32 } from 'node:path'
import { SourceError } from './policy.types.ts'
import type {
  SourceAccess,
  SourceAccessOptions,
  SourceBytes,
  SourceFindOptions,
  SourceGrepMatch,
  SourceGrepOptions,
  SourceListEntry,
  SourceReadBytesOptions,
  SourceReadPlan,
  SourceSearchOptions,
} from './policy.types.ts'
import {
  isIgnoredDirectoryName,
  isSensitivePath,
  matchesGitIgnore,
  matchesGlobPath,
  parseGitIgnore,
} from './ignore-filter.ts'
import type { IgnoreRule } from './ignore-filter.ts'

// Technical read/list budgets, not attachment admission values or product limits.
const readBudget = 256 * 1024
const listBudget = 500
const findLimit = 200
const grepLimit = 100
const grepFileBudget = 512 * 1024
const maxTraversalDepth = 12
const maxWalkEntries = 10_000
const gitIgnoreBudget = 64 * 1024

const inside = (root: string, path: string) => {
  const value = relative(root, path)
  return value === '' || (!isAbsolute(value) && value !== '..' && !value.startsWith(`..${sep}`))
}

const identity = (stat: { dev: bigint; ino: bigint }) => `${stat.dev}:${stat.ino}`

const fileIdentity = (stat: { dev: bigint; ino: bigint; size: bigint; mtimeNs: bigint; ctimeNs: bigint }) =>
  `${identity(stat)}:${stat.size}:${stat.mtimeNs}:${stat.ctimeNs}`

const toPosix = (value: string) => value.replaceAll('\\', '/')

function normalizeRelative(value: string): string {
  const normalized = toPosix(value)
    .replace(/^\.\/+/, '')
    .replace(/\/+$/, '')
  return normalized === '.' ? '' : normalized
}

function modifiedAtOf(stat: { mtimeNs: bigint }): string | undefined {
  try {
    const value = new Date(Number(stat.mtimeNs / 1_000_000n))
    return Number.isNaN(value.getTime()) ? undefined : value.toISOString()
  } catch {
    return undefined
  }
}

function byteSizeOf(stat: { size: bigint }): number | undefined {
  if (stat.size < 0n || stat.size > BigInt(Number.MAX_SAFE_INTEGER)) return undefined
  return Number(stat.size)
}

interface WalkedFile {
  readonly path: string
  readonly byteSize?: number
  readonly modifiedAt?: string
}

interface WalkedDirectory {
  readonly path: string
  readonly modifiedAt?: string
}

interface PinnedRoot {
  readonly id?: string
  readonly name?: string
  readonly path: string
  readonly identity: string
  readonly linked: boolean
}

function listEntryOf(file: WalkedFile): SourceListEntry {
  return {
    path: file.path,
    name: basename(file.path),
    kind: 'file',
    ...(file.byteSize === undefined ? {} : { byteSize: file.byteSize }),
    ...(file.modifiedAt === undefined ? {} : { modifiedAt: file.modifiedAt }),
  }
}

function directoryEntryOf(directory: WalkedDirectory): SourceListEntry {
  return {
    path: directory.path,
    name: basename(directory.path),
    kind: 'directory',
    ...(directory.modifiedAt === undefined ? {} : { modifiedAt: directory.modifiedAt }),
  }
}

/** Inspect names/identity only until the Host has authorized the actual read. */
export async function createSourceAccess(options: SourceAccessOptions): Promise<SourceAccess> {
  const getRoots = () =>
    (typeof options.deniedRoots === 'function' ? options.deniedRoots() : options.deniedRoots).map(root => resolve(root))
  const roots = getRoots()
  let primary: PinnedRoot | undefined
  if (options.root) {
    try {
      const path = await realpath(options.root)
      const info = await lstat(path, { bigint: true })
      if (!info.isDirectory() || info.isSymbolicLink()) throw new SourceError('SOURCE_UNAVAILABLE')
      primary = { path, identity: identity(info), linked: false }
    } catch {
      throw new SourceError('SOURCE_UNAVAILABLE')
    }
  }

  const linkedRoots: PinnedRoot[] = []
  for (const item of options.linkedRoots ?? []) {
    try {
      const path = await realpath(item.path)
      const info = await lstat(path, { bigint: true })
      if (!info.isDirectory() || info.isSymbolicLink()) continue
      linkedRoots.push({ id: item.id, name: item.name, path, identity: identity(info), linked: true })
    } catch {
      // An unavailable linked folder is not active for this access handle.
    }
  }

  const denied = (path: string) => getRoots().some(item => inside(item, path))

  const verifyRoot = async (root: PinnedRoot) => {
    const info = await lstat(root.path, { bigint: true }).catch(() => {
      throw new SourceError('SOURCE_CHANGED')
    })
    if (!info.isDirectory() || info.isSymbolicLink() || identity(info) !== root.identity)
      throw new SourceError('SOURCE_CHANGED')
    const current = await realpath(root.path).catch(() => {
      throw new SourceError('SOURCE_CHANGED')
    })
    if (current !== root.path) throw new SourceError('SOURCE_CHANGED')
  }

  const check = async (signal: AbortSignal) => {
    signal.throwIfAborted()
    await options.validate?.()
    if (primary) await verifyRoot(primary)
    for (const linked of linkedRoots) await verifyRoot(linked)
    signal.throwIfAborted()
  }

  const parseLinkedSelector = (
    value: string,
  ): { readonly selector: string; readonly relativeRaw: string } | undefined => {
    if (value !== '@linked' && !value.startsWith('@linked/') && !value.startsWith('@linked\\')) return undefined
    if (value === '@linked') return { selector: '', relativeRaw: '' }
    const rest = value.slice('@linked'.length + 1)
    const parts = rest.split(/[\\/]/)
    return { selector: parts[0] ?? '', relativeRaw: parts.slice(1).join('/') }
  }

  const selectLinkedRoot = (selector: string): PinnedRoot => {
    const selected = linkedRoots.find(item => item.id === selector) ?? linkedRoots.find(item => item.name === selector)
    if (!selected) throw new SourceError('SOURCE_ACCESS_DENIED')
    return selected
  }

  const resolveRelative = (value: string): { readonly root: PinnedRoot; readonly relativeRaw: string } => {
    const parsed = parseLinkedSelector(value)
    if (parsed) return { root: selectLinkedRoot(parsed.selector), relativeRaw: parsed.relativeRaw }
    if (!primary) throw new SourceError('SOURCE_UNAVAILABLE')
    return { root: primary, relativeRaw: value }
  }

  const containingRoot = (path: string): PinnedRoot | undefined => {
    if (primary && inside(primary.path, path)) return primary
    return linkedRoots.find(item => inside(item.path, path))
  }

  const displayPath = (root: PinnedRoot, canonical: string): string => {
    const relativePath = normalizeRelative(relative(root.path, canonical))
    if (root.linked) {
      const base = `@linked/${root.name}`
      return relativePath ? `${base}/${relativePath}` : base
    }
    return relativePath
  }

  const inspect = async (
    value: string,
    external: boolean,
    kind: 'file' | 'directory',
    signal: AbortSignal,
    forcedRoot?: PinnedRoot,
  ) => {
    await check(signal)
    if (
      typeof value !== 'string' ||
      value.length > 4096 ||
      [...value].some(char => char.charCodeAt(0) < 32) ||
      value.startsWith('\\\\') ||
      value.startsWith('//')
    )
      throw new SourceError('SOURCE_ACCESS_DENIED')
    if (!external && !primary && linkedRoots.length === 0) throw new SourceError('SOURCE_UNAVAILABLE')
    if ((external && !isAbsolute(value)) || (!external && (isAbsolute(value) || win32.isAbsolute(value))))
      throw new SourceError('SOURCE_ACCESS_DENIED')

    let base: PinnedRoot | undefined
    let path: string
    let lexicalRelative: string | undefined
    if (external) {
      path = resolve(value)
    } else {
      if (forcedRoot) {
        base = forcedRoot
        lexicalRelative = normalizeRelative(value)
        path = resolve(forcedRoot.path, value)
      } else {
        const selected = resolveRelative(value)
        base = selected.root
        lexicalRelative = normalizeRelative(selected.relativeRaw)
        path = resolve(selected.root.path, selected.relativeRaw)
        if (!inside(selected.root.path, path)) throw new SourceError('SOURCE_ACCESS_DENIED')
      }
      if (denied(path)) throw new SourceError('SOURCE_ACCESS_DENIED')
      if (lexicalRelative !== undefined && lexicalRelative !== '' && isSensitivePath(lexicalRelative))
        throw new SourceError('SOURCE_ACCESS_DENIED')
    }
    if (external && denied(path)) throw new SourceError('SOURCE_ACCESS_DENIED')
    if (isSensitivePath(path)) throw new SourceError('SOURCE_ACCESS_DENIED')

    const parts = relative(parse(path).root, path).split(sep).filter(Boolean)
    if (
      value.split(/[\\/]/).includes('..') ||
      parts.some(
        part =>
          /[<>:"|?*]/.test(part) ||
          /[. ]$/.test(part) ||
          /^(con|prn|aux|nul|conin\$|conout\$|com[0-9¹²³]|lpt[0-9¹²³])(?:\.|$)/i.test(part),
      )
    )
      throw new SourceError('SOURCE_ACCESS_DENIED')

    let current = parse(path).root

    for (const part of parts) {
      current = join(current, part)
      const info = await lstat(current, { bigint: true }).catch(() => {
        throw new SourceError('SOURCE_UNAVAILABLE')
      })
      if (info.isSymbolicLink()) {
        if (external) throw new SourceError('SOURCE_ACCESS_DENIED')
        if (current !== path) {
          const followed = await stat(current, { bigint: true }).catch(() => {
            throw new SourceError('SOURCE_UNAVAILABLE')
          })
          if (!followed.isDirectory()) throw new SourceError('SOURCE_UNAVAILABLE')
        }
      } else if (current !== path && !info.isDirectory()) throw new SourceError('SOURCE_UNAVAILABLE')
    }

    const canonical = await realpath(path).catch(() => {
      throw new SourceError('SOURCE_UNAVAILABLE')
    })
    if (!external && base) {
      if (!inside(base.path, canonical)) throw new SourceError('SOURCE_OUTSIDE_WORKSPACE')
      if (denied(canonical)) throw new SourceError('SOURCE_ACCESS_DENIED')
      if (isSensitivePath(canonical)) throw new SourceError('SOURCE_ACCESS_DENIED')
      const canonicalRelative = normalizeRelative(relative(base.path, canonical))
      if (canonicalRelative !== '' && isSensitivePath(canonicalRelative)) throw new SourceError('SOURCE_ACCESS_DENIED')
    } else {
      if (denied(canonical)) throw new SourceError('SOURCE_ACCESS_DENIED')
      if (isSensitivePath(canonical)) throw new SourceError('SOURCE_ACCESS_DENIED')
    }

    const info = await lstat(canonical, { bigint: true }).catch(() => {
      throw new SourceError('SOURCE_UNAVAILABLE')
    })
    if (kind === 'directory' ? !info.isDirectory() : !info.isFile()) throw new SourceError('SOURCE_UNAVAILABLE')
    signal.throwIfAborted()

    return { path: canonical, stat: info, base }
  }

  const readGitIgnore = async (dir: string, signal: AbortSignal): Promise<string | undefined> => {
    signal.throwIfAborted()
    const file = join(dir, '.gitignore')
    try {
      const info = await lstat(file, { bigint: true })
      if (!info.isFile() || info.isSymbolicLink()) return undefined
      const length = info.size > BigInt(gitIgnoreBudget) ? gitIgnoreBudget : Number(info.size)
      if (!length) return ''
      const handle = await open(file, constants.O_RDONLY | (constants.O_NOFOLLOW ?? 0))
      try {
        const buffer = Buffer.alloc(length)
        let offset = 0
        while (offset < length) {
          signal.throwIfAborted()
          const result = await handle.read(buffer, offset, length - offset, offset)
          if (!result.bytesRead) break
          offset += result.bytesRead
        }
        return buffer.subarray(0, offset).toString('utf8')
      } finally {
        await handle.close()
      }
    } catch {
      return undefined
    }
  }

  const loadRulesForAncestors = async (
    workspaceRoot: string,
    relativeDir: string,
    signal: AbortSignal,
  ): Promise<IgnoreRule[]> => {
    const prefixes = ['']
    let current = ''
    for (const segment of relativeDir.split('/').filter(Boolean)) {
      current = current ? `${current}/${segment}` : segment
      prefixes.push(current)
    }
    const rules: IgnoreRule[] = []
    for (const baseDir of prefixes) {
      const dir = baseDir ? join(workspaceRoot, ...baseDir.split('/')) : workspaceRoot
      const content = await readGitIgnore(dir, signal)
      if (content !== undefined) rules.push(...parseGitIgnore(content, baseDir))
    }
    return rules
  }

  const resolveInside = async (
    candidate: string,
    lexicalPath: string,
    workspaceRoot: string,
    signal: AbortSignal,
  ): Promise<{ readonly canonical: string; readonly stat: BigIntStats } | undefined> => {
    signal.throwIfAborted()
    if (isSensitivePath(lexicalPath) || isSensitivePath(candidate)) return undefined
    const info: BigIntStats | undefined = await stat(candidate, { bigint: true }).catch(() => undefined)
    if (!info || (!info.isDirectory() && !info.isFile())) return undefined
    const canonical = await realpath(candidate).catch(() => undefined)
    if (!canonical || !inside(workspaceRoot, canonical) || denied(canonical)) return undefined
    if (isSensitivePath(canonical)) return undefined
    const canonicalRelative = normalizeRelative(relative(workspaceRoot, canonical))
    if (canonicalRelative !== '' && isSensitivePath(canonicalRelative)) return undefined
    return { canonical, stat: info }
  }

  const list = async (
    value: string,
    signal: AbortSignal,
  ): Promise<{ readonly entries: readonly SourceListEntry[]; readonly truncated: boolean }> => {
    const before = await inspect(value, false, 'directory', signal)
    const parsed = parseLinkedSelector(value)
    const baseRoot = parsed ? selectLinkedRoot(parsed.selector) : primary
    if (!baseRoot) throw new SourceError('SOURCE_UNAVAILABLE')
    const requested = parsed ? normalizeRelative(parsed.relativeRaw) : normalizeRelative(value)
    if (requested.split('/').some(segment => segment && isIgnoredDirectoryName(segment)))
      return { entries: [], truncated: false }
    const rules = await loadRulesForAncestors(baseRoot.path, requested, signal)
    const entries: SourceListEntry[] = []
    let truncated = false
    const directory = await opendir(before.path)

    try {
      while (true) {
        signal.throwIfAborted()
        const entry = await directory.read()
        if (!entry) break
        const lexical = requested ? `${requested}/${entry.name}` : entry.name
        if (isSensitivePath(lexical) || isSensitivePath(entry.name)) continue
        const resolved = await resolveInside(join(before.path, entry.name), lexical, baseRoot.path, signal)
        if (!resolved) continue
        const directoryEntry = resolved.stat.isDirectory()
        if (directoryEntry && isIgnoredDirectoryName(entry.name)) continue
        if (matchesGitIgnore(lexical, directoryEntry, rules)) continue
        const modifiedAt = modifiedAtOf(resolved.stat)
        if (entries.length >= listBudget) {
          truncated = true
          break
        }
        entries.push({
          path: lexical,
          name: entry.name,
          kind: directoryEntry ? 'directory' : 'file',
          ...(directoryEntry
            ? {}
            : (() => {
                const size = byteSizeOf(resolved.stat)
                return size === undefined ? {} : { byteSize: size }
              })()),
          ...(modifiedAt === undefined ? {} : { modifiedAt }),
        })
      }
    } finally {
      await directory.close()
    }

    entries.sort((left, right) => {
      if (left.kind !== right.kind) return left.kind === 'directory' ? -1 : 1
      return left.name < right.name ? -1 : left.name > right.name ? 1 : 0
    })
    await check(signal)
    const after = await inspect(value, false, 'directory', signal)
    if (identity(after.stat) !== identity(before.stat)) throw new SourceError('SOURCE_CHANGED')
    return { entries, truncated }
  }

  const walkFiles = async (
    basePath: string,
    signal: AbortSignal,
    options: { readonly maxDepth?: number; readonly maxEntries?: number } = {},
  ): Promise<{
    readonly files: readonly WalkedFile[]
    readonly directories: readonly WalkedDirectory[]
    readonly truncated: boolean
    readonly root: PinnedRoot
  }> => {
    const base = await inspect(basePath, false, 'directory', signal)
    const baseRoot = base.base
    if (!baseRoot) throw new SourceError('SOURCE_UNAVAILABLE')
    const parsed = parseLinkedSelector(basePath)
    const baseRelative = parsed ? normalizeRelative(parsed.relativeRaw) : normalizeRelative(basePath)
    if (baseRelative.split('/').some(segment => segment && isIgnoredDirectoryName(segment)))
      return { files: [], directories: [], truncated: false, root: baseRoot }
    const maxDepth = options.maxDepth ?? maxTraversalDepth
    const maxEntries = options.maxEntries ?? maxWalkEntries
    const rules = await loadRulesForAncestors(baseRoot.path, baseRelative, signal)
    const files: WalkedFile[] = []
    const directories: WalkedDirectory[] = []
    const visited = new Set<string>([identity(base.stat)])
    let count = 0
    let truncated = false
    let stopped = false

    const visit = async (dirAbs: string, dirLexical: string, depth: number, activeRules: readonly IgnoreRule[]) => {
      if (stopped) return
      const names = await readdir(dirAbs).catch(() => {
        throw new SourceError('SOURCE_UNAVAILABLE')
      })
      names.sort()
      for (const name of names) {
        if (stopped) return
        signal.throwIfAborted()
        const lexical = dirLexical ? `${dirLexical}/${name}` : name
        if (isSensitivePath(lexical) || isSensitivePath(name)) continue
        const abs = join(dirAbs, name)
        const resolved = await resolveInside(abs, lexical, baseRoot.path, signal)
        if (!resolved) continue
        const isDirectory = resolved.stat.isDirectory()
        if (isDirectory && isIgnoredDirectoryName(name)) continue
        if (matchesGitIgnore(lexical, isDirectory, activeRules)) continue
        const entryDepth = depth + 1
        if (isDirectory) {
          if (entryDepth >= maxDepth) {
            truncated = true
            continue
          }
          const id = identity(resolved.stat)
          if (visited.has(id)) continue
          visited.add(id)
          count++
          if (count > maxEntries) {
            truncated = true
            stopped = true
            return
          }
          const modifiedAt = modifiedAtOf(resolved.stat)
          directories.push({
            path: lexical,
            ...(modifiedAt === undefined ? {} : { modifiedAt }),
          })
          const content = await readGitIgnore(resolved.canonical, signal)
          const nextRules = content === undefined ? activeRules : [...activeRules, ...parseGitIgnore(content, lexical)]
          await visit(resolved.canonical, lexical, entryDepth, nextRules)
        } else {
          if (entryDepth > maxDepth) {
            truncated = true
            continue
          }
          count++
          if (count > maxEntries) {
            truncated = true
            stopped = true
            return
          }
          const size = byteSizeOf(resolved.stat)
          const modifiedAt = modifiedAtOf(resolved.stat)
          files.push({
            path: lexical,
            ...(size === undefined ? {} : { byteSize: size }),
            ...(modifiedAt === undefined ? {} : { modifiedAt }),
          })
        }
      }
    }

    await visit(base.path, baseRelative, 0, rules)
    await check(signal)
    return { files, directories, truncated, root: baseRoot }
  }

  const readVerifiedBytes = async (
    value: string,
    external: boolean,
    signal: AbortSignal,
    readOptions: SourceReadBytesOptions = {},
    forcedRoot?: PinnedRoot,
  ): Promise<SourceBytes> => {
    const maxBytes = readOptions.maxBytes ?? readBudget
    const truncate = readOptions.truncate === true
    const before = await inspect(value, external, 'file', signal, forcedRoot)
    const pinned = fileIdentity(before.stat)
    const size = Number(before.stat.size)
    if (!truncate && size > maxBytes) throw new SourceError('SOURCE_TOO_LARGE')
    const rootFound = external ? containingRoot(before.path) : before.base
    const allowed = rootFound !== undefined
    const file = await open(before.path, constants.O_RDONLY | (constants.O_NOFOLLOW ?? 0))
    try {
      if (fileIdentity(await file.stat({ bigint: true })) !== pinned) throw new SourceError('SOURCE_CHANGED')
      const length = Math.min(size, maxBytes)
      const buffer = Buffer.alloc(length)
      let count = 0
      while (count < length) {
        signal.throwIfAborted()
        const result = await file.read(buffer, count, length - count, count)
        if (!result.bytesRead) break
        count += result.bytesRead
      }
      await check(signal)
      if (fileIdentity(await file.stat({ bigint: true })) !== pinned) throw new SourceError('SOURCE_CHANGED')
      const content = buffer.subarray(0, count)
      return {
        origin: before.path,
        target: allowed && rootFound ? displayPath(rootFound, before.path) : before.path,
        decision: allowed ? 'allow' : 'ask',
        identity: pinned,
        bytes: content,
        fingerprint: createHash('sha256').update(content).digest('hex'),
        truncated: size > count,
      }
    } finally {
      await file.close()
    }
  }

  return {
    context: createHash('sha256')
      .update(
        JSON.stringify([
          primary?.path ?? null,
          primary?.identity ?? null,
          linkedRoots.map(root => [root.id ?? null, root.name ?? null, root.path, root.identity]),
          roots,
        ]),
      )
      .digest('hex'),
    async planRead(value, external, signal): Promise<SourceReadPlan> {
      const before = await inspect(value, external, 'file', signal)
      const pinned = fileIdentity(before.stat)
      const rootFound = external ? containingRoot(before.path) : before.base
      const allowed = rootFound !== undefined && !denied(before.path)
      return {
        origin: before.path,
        decision: allowed ? 'allow' : 'ask',
        key: createHash('sha256').update(`read:${before.path}:${pinned}`).digest('hex'),
        target: allowed && rootFound ? displayPath(rootFound, before.path) : before.path,
        identity: pinned,
        async read(readSignal) {
          const now = await inspect(value, external, 'file', readSignal)
          if (fileIdentity(now.stat) !== pinned) throw new SourceError('SOURCE_CHANGED')
          if (now.stat.size > BigInt(readBudget)) throw new SourceError('SOURCE_TOO_LARGE')
          const file = await open(now.path, constants.O_RDONLY | (constants.O_NOFOLLOW ?? 0))
          try {
            if (fileIdentity(await file.stat({ bigint: true })) !== pinned) throw new SourceError('SOURCE_CHANGED')
            const bytes = Buffer.alloc(readBudget + 1)
            let count = 0
            while (count < bytes.length) {
              readSignal.throwIfAborted()
              const result = await file.read(bytes, count, bytes.length - count, count)
              if (!result.bytesRead) break
              count += result.bytesRead
            }
            await check(readSignal)
            if (fileIdentity(await file.stat({ bigint: true })) !== pinned) throw new SourceError('SOURCE_CHANGED')
            if (count > readBudget) throw new SourceError('SOURCE_TOO_LARGE')
            const content = bytes.subarray(0, count)
            let text: string
            try {
              text = new TextDecoder('utf-8', { fatal: true }).decode(content)
            } catch {
              throw new SourceError('SOURCE_UNREADABLE')
            }
            if (text.includes('\0')) throw new SourceError('SOURCE_UNREADABLE')
            return {
              text,
              fingerprint: createHash('sha256').update(content).digest('hex'),
              lineCount: text.split('\n').length,
            }
          } finally {
            await file.close()
          }
        },
      }
    },
    async readBytes(value, external, signal, readOptions: SourceReadBytesOptions = {}): Promise<SourceBytes> {
      return readVerifiedBytes(value, external, signal, readOptions)
    },
    list,
    async find(pattern, basePath, signal, findOptions: SourceFindOptions = {}) {
      if (typeof pattern !== 'string' || !pattern.trim()) throw new SourceError('SOURCE_ARGUMENTS_INVALID')
      const parsed = parseLinkedSelector(basePath)
      const baseRelative = parsed ? normalizeRelative(parsed.relativeRaw) : normalizeRelative(basePath)
      const walk = await walkFiles(basePath, signal, {
        ...(findOptions.maxDepth === undefined ? {} : { maxDepth: findOptions.maxDepth }),
        ...(findOptions.maxEntries === undefined ? {} : { maxEntries: findOptions.maxEntries }),
      })
      const matches: string[] = []
      for (const file of walk.files) {
        const relativeToBase =
          baseRelative && file.path.startsWith(`${baseRelative}/`)
            ? file.path.slice(baseRelative.length + 1)
            : file.path
        if (matchesGlobPath(pattern, relativeToBase)) matches.push(file.path)
      }
      matches.sort()
      const limit = Math.max(1, Math.min(findOptions.limit ?? findLimit, findLimit))
      return {
        paths: matches.slice(0, limit),
        truncated: walk.truncated || matches.length > limit,
      }
    },
    async grep(query, grepOptions: SourceGrepOptions, signal) {
      if (typeof query !== 'string' || !query.trim()) throw new SourceError('SOURCE_ARGUMENTS_INVALID')
      const grepPath = grepOptions.path ?? ''
      const parsed = parseLinkedSelector(grepPath)
      const baseRelative = parsed ? normalizeRelative(parsed.relativeRaw) : normalizeRelative(grepPath)
      const walk = await walkFiles(grepPath, signal, {
        ...(grepOptions.maxDepth === undefined ? {} : { maxDepth: grepOptions.maxDepth }),
        ...(grepOptions.maxEntries === undefined ? {} : { maxEntries: grepOptions.maxEntries }),
      })
      const files = walk.files.toSorted((left, right) => (left.path < right.path ? -1 : left.path > right.path ? 1 : 0))
      const limit = Math.max(1, Math.min(grepOptions.limit ?? grepLimit, grepLimit))
      const needle = query.toLowerCase()
      const matches: SourceGrepMatch[] = []
      let truncated = walk.truncated
      let stopped = false
      for (const file of files) {
        if (stopped) break
        signal.throwIfAborted()
        if (file.byteSize !== undefined && file.byteSize > grepFileBudget) continue
        const relativeToBase =
          baseRelative && file.path.startsWith(`${baseRelative}/`)
            ? file.path.slice(baseRelative.length + 1)
            : file.path
        if (grepOptions.glob && !matchesGlobPath(grepOptions.glob, relativeToBase)) continue
        let bytes: Uint8Array
        try {
          bytes = (
            await readVerifiedBytes(file.path, false, signal, { maxBytes: grepFileBudget, truncate: false }, walk.root)
          ).bytes
        } catch (error) {
          signal.throwIfAborted()
          if (error instanceof SourceError) continue
          throw error
        }
        if (bytes.includes(0)) continue
        let text: string
        try {
          text = new TextDecoder('utf-8', { fatal: true }).decode(bytes)
        } catch {
          continue
        }
        const lines = text.split(/\r?\n/)
        for (let index = 0; index < lines.length; index++) {
          const line = lines[index] ?? ''
          if (!line.toLowerCase().includes(needle)) continue
          if (matches.length >= limit) {
            truncated = true
            stopped = true
            break
          }
          matches.push({ path: file.path, line: index + 1, text: line.trim().slice(0, 240) })
        }
      }
      return { matches, truncated }
    },
    async searchPaths(query, searchOptions: SourceSearchOptions, signal) {
      const needle = query.trim().toLowerCase()
      if (!needle) throw new SourceError('SOURCE_ARGUMENTS_INVALID')
      const walk = await walkFiles('', signal, {
        ...(searchOptions.maxDepth === undefined ? {} : { maxDepth: searchOptions.maxDepth }),
        ...(searchOptions.maxEntries === undefined ? {} : { maxEntries: searchOptions.maxEntries }),
      })
      const matches = [
        ...walk.files
          .filter(file => file.path.toLowerCase().includes(needle))
          .map(file => ({ path: file.path, entry: listEntryOf(file) })),
        ...walk.directories
          .filter(directory => directory.path.toLowerCase().includes(needle))
          .map(directory => ({ path: directory.path, entry: directoryEntryOf(directory) })),
      ]
      matches.sort((left, right) => (left.path < right.path ? -1 : left.path > right.path ? 1 : 0))
      const limit = Math.max(1, Math.min(searchOptions.limit ?? findLimit, findLimit))
      return {
        entries: matches.slice(0, limit).map(match => match.entry),
        truncated: walk.truncated || matches.length > limit,
      }
    },
  }
}
