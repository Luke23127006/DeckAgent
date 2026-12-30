import { extname } from 'node:path'

export const defaultIgnoredDirectories: ReadonlySet<string> = new Set([
  '.git',
  'node_modules',
  '.next',
  '.nuxt',
  '.turbo',
  '.cache',
  'dist',
  'build',
  'out',
  'coverage',
  '__pycache__',
  '.venv',
  'venv',
  '.worktrees',
  '.idea',
  '.vscode',
])

const sensitiveNames = new Set(['id_rsa', 'id_ed25519', 'id_ecdsa', '.npmrc', '.netrc'])
const sensitiveExtensions = new Set(['.pem', '.key', '.p12', '.pfx', '.kdbx'])

export function isIgnoredDirectoryName(name: string): boolean {
  return defaultIgnoredDirectories.has(name.toLowerCase())
}

/** Secret and repository metadata paths that are never listed, searched, previewed or read. */
export function isSensitivePath(value: string): boolean {
  const normalized = value.replaceAll('\\', '/').replace(/^\.\/+/, '')
  const segments = normalized.split('/').filter(segment => segment.length > 0)
  if (!segments.length) return false
  for (const segment of segments) {
    const name = segment.toLowerCase()
    if (name === '.git') return true
    if (name === '.env' || name.startsWith('.env.')) return true
    if (sensitiveNames.has(name)) return true
    if (sensitiveExtensions.has(extname(name))) return true
  }
  return false
}

export interface IgnoreRule {
  readonly baseDir: string
  readonly negated: boolean
  readonly directoryOnly: boolean
  readonly hasSlash: boolean
  readonly regex: RegExp
}

function escapeRegex(value: string): string {
  return value.replace(/[.*+?^${}()|[\]\\]/g, '\\$&')
}

function globToRegex(pattern: string): RegExp {
  let out = ''
  for (let index = 0; index < pattern.length; index++) {
    const character = pattern[index]!
    if (character === '*') {
      if (pattern[index + 1] === '*') {
        while (pattern[index + 1] === '*') index++
        if (pattern[index + 1] === '/') {
          out += '(?:.*/)?'
          index++
        } else out += '.*'
      } else out += '[^/]*'
    } else if (character === '?') out += '[^/]'
    else out += escapeRegex(character)
  }
  return new RegExp(`^${out}$`, 'i')
}

/** Matches a glob (`*`, `**`, `?`) against a `/` separated relative path. */
export function matchesGlobPath(pattern: string, relativePath: string): boolean {
  const normalizedPattern = pattern.replaceAll('\\', '/').replace(/^\/+/, '')
  const normalizedPath = relativePath.replaceAll('\\', '/').replace(/^\.\/+/, '')
  return globToRegex(normalizedPattern).test(normalizedPath)
}

export function parseGitIgnore(content: string, baseDir = ''): IgnoreRule[] {
  const base = baseDir.replaceAll('\\', '/').replace(/^\/+|\/+$/g, '')
  const rules: IgnoreRule[] = []
  for (const rawLine of content.split(/\r?\n/)) {
    let line = rawLine.trim()
    if (!line || line.startsWith('#')) continue
    let negated = false
    if (line.startsWith('!')) {
      negated = true
      line = line.slice(1)
    } else if (line.startsWith('\\#') || line.startsWith('\\!')) {
      line = line.slice(1)
    }
    if (!line) continue
    const directoryOnly = line.endsWith('/')
    if (directoryOnly) line = line.slice(0, -1)
    const anchored = line.startsWith('/')
    if (anchored) line = line.slice(1)
    if (!line) continue
    const hasSlash = anchored || line.includes('/')
    rules.push({ baseDir: base, negated, directoryOnly, hasSlash, regex: globToRegex(line) })
  }
  return rules
}

function matchesTarget(rule: IgnoreRule, relativePath: string): boolean {
  const segments = relativePath.split('/')
  const target = rule.hasSlash ? relativePath : (segments.at(-1) ?? '')
  return rule.regex.test(target)
}

function ruleMatches(rule: IgnoreRule, relativePath: string, isDirectory: boolean): boolean {
  if (!rule.directoryOnly) return matchesTarget(rule, relativePath)
  const segments = relativePath.split('/')
  const directoryCount = isDirectory ? segments.length : segments.length - 1
  for (let count = 1; count <= directoryCount; count++) {
    if (matchesTarget(rule, segments.slice(0, count).join('/'))) return true
  }
  return false
}

function relativeToBase(path: string, baseDir: string): string | undefined {
  if (!baseDir) return path
  if (path === baseDir) return ''
  if (path.startsWith(`${baseDir}/`)) return path.slice(baseDir.length + 1)
  return undefined
}

/** Applies root and nested `.gitignore` rules in order; a later matching rule wins. */
export function matchesGitIgnore(path: string, isDirectory: boolean, rules: readonly IgnoreRule[]): boolean {
  const normalized = path
    .replaceAll('\\', '/')
    .replace(/^\.\/+/, '')
    .replace(/\/+$/, '')
  let ignored = false
  for (const rule of rules) {
    const relative = relativeToBase(normalized, rule.baseDir)
    if (relative === undefined || relative === '') continue
    if (ruleMatches(rule, relative, isDirectory)) ignored = !rule.negated
  }
  return ignored
}
