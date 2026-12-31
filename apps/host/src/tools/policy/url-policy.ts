import { createHash } from 'node:crypto'
import { lookup } from 'node:dns/promises'
import { request } from 'node:https'
import { BlockList, isIP } from 'node:net'
import { basename } from 'node:path'
import type { AttachmentParser } from '../sources/attachment-parser.ts'

export type UrlFetchErrorCode =
  | 'URL_INVALID'
  | 'URL_BLOCKED'
  | 'URL_REDIRECT_LIMIT'
  | 'URL_TIMEOUT'
  | 'URL_TOO_LARGE'
  | 'URL_UNSUPPORTED_TYPE'
  | 'URL_FETCH_FAILED'
  | 'URL_HTTP_ERROR'

export class UrlFetchError extends Error {
  constructor(readonly code: UrlFetchErrorCode) {
    super(code)
    this.name = 'UrlFetchError'
  }
}

export interface FetchedWebPage {
  readonly url: string
  readonly finalUrl: string
  readonly title: string
  readonly contentType: string
  readonly text: string
  readonly truncated: boolean
  readonly fingerprint: string
  readonly retrievedAt: string
}

export type DnsLookup = (hostname: string) => Promise<readonly { address: string; family: number }[]>

export interface WebFetcherOptions {
  readonly fetch?: typeof fetch
  readonly resolve?: DnsLookup
  readonly parser?: Pick<AttachmentParser, 'parse'>
  readonly now?: () => string
}

const maxUrlLength = 2048
const maxRedirects = 3
const maxTextBytes = 2 * 1024 * 1024
const maxPdfBytes = 5 * 1024 * 1024
const maxTextChars = 65_536
const timeoutMs = 20_000

const blocked = new BlockList()

for (const [address, prefix] of [
  ['0.0.0.0', 8],
  ['10.0.0.0', 8],
  ['100.64.0.0', 10],
  ['127.0.0.0', 8],
  ['169.254.0.0', 16],
  ['172.16.0.0', 12],
  ['192.0.0.0', 24],
  ['192.0.2.0', 24],
  ['192.88.99.0', 24],
  ['192.168.0.0', 16],
  ['198.18.0.0', 15],
  ['198.51.100.0', 24],
  ['203.0.113.0', 24],
  ['224.0.0.0', 4],
  ['240.0.0.0', 4],
] as const)
  blocked.addSubnet(address, prefix, 'ipv4')

for (const [address, prefix] of [
  ['::', 128],
  ['::1', 128],
  ['64:ff9b::', 96],
  ['2001::', 32],
  ['2001:2::', 48],
  ['2001:10::', 28],
  ['2001:20::', 28],
  ['2001:db8::', 32],
  ['2002::', 16],
  ['3fff::', 20],
  ['fc00::', 7],
  ['fe80::', 10],
  ['ff00::', 8],
] as const)
  blocked.addSubnet(address, prefix, 'ipv6')

function isPublicAddress(address: string): boolean {
  const family = isIP(address)
  if (family === 4) return !blocked.check(address, 'ipv4')
  if (family !== 6) return false
  if (/^::ffff:/i.test(address)) return false
  if (blocked.check(address, 'ipv6')) return false
  return /^[23][\da-f]{3}:/i.test(address)
}

function hasControlCharacters(value: string): boolean {
  return [...value].some(char => {
    const code = char.charCodeAt(0)
    return code < 32 || code === 127
  })
}

function parseFetchUrl(value: string): URL {
  if (typeof value !== 'string' || value.length === 0 || value.length > maxUrlLength)
    throw new UrlFetchError('URL_INVALID')
  if (hasControlCharacters(value) || !value.isWellFormed()) throw new UrlFetchError('URL_INVALID')
  let url: URL
  try {
    url = new URL(value)
  } catch {
    throw new UrlFetchError('URL_INVALID')
  }
  if (url.protocol !== 'https:') throw new UrlFetchError('URL_INVALID')
  if (url.username || url.password || url.port) throw new UrlFetchError('URL_INVALID')
  if (!url.hostname) throw new UrlFetchError('URL_INVALID')
  if (/(?:^|\.)(?:localhost|local|internal|home|lan)\.?$/i.test(url.hostname)) throw new UrlFetchError('URL_BLOCKED')
  return url
}

function withAbort<T>(work: Promise<T>, deadline: AbortSignal): Promise<T> {
  if (deadline.aborted) return Promise.reject(deadline.reason ?? new Error('aborted'))
  return new Promise<T>((resolve, reject) => {
    const abort = () => reject(deadline.reason ?? new Error('aborted'))
    deadline.addEventListener('abort', abort, { once: true })
    work.then(resolve, reject).finally(() => deadline.removeEventListener('abort', abort))
  })
}

async function resolvePublicAddress(hostname: string, deadline: AbortSignal, resolve: DnsLookup): Promise<string> {
  const literal = isIP(hostname) !== 0
  const addresses: readonly { address: string; family: number }[] = literal
    ? [{ address: hostname, family: isIP(hostname) }]
    : await withAbort(resolve(hostname), deadline)
  if (!addresses.length || addresses.some(item => !isPublicAddress(item.address)))
    throw new UrlFetchError('URL_BLOCKED')
  const target = addresses[0]
  if (!target) throw new UrlFetchError('URL_BLOCKED')
  return target.address
}

function fetchPinnedHttps(
  url: URL,
  address: string,
  hostname: string,
  headers: Record<string, string>,
  signal: AbortSignal,
): Promise<Response> {
  return new Promise<Response>((resolve, reject) => {
    const req = request(
      {
        protocol: 'https:',
        hostname: address,
        servername: isIP(hostname) ? undefined : hostname,
        port: 443,
        method: 'GET',
        path: `${url.pathname}${url.search}`,
        headers: { ...headers, Host: url.host },
        signal,
      },
      incoming => {
        const responseHeaders = new Headers()
        for (const [key, value] of Object.entries(incoming.headers))
          if (value !== undefined) responseHeaders.set(key, Array.isArray(value) ? value.join(',') : value)
        const status = incoming.statusCode ?? 0
        if ([204, 205, 304].includes(status)) {
          incoming.resume()
          resolve(new Response(null, { status, headers: responseHeaders }))
          return
        }
        const stream = new ReadableStream<Uint8Array>({
          start(controller) {
            incoming.on('data', chunk => {
              incoming.pause()
              controller.enqueue(Buffer.from(chunk))
            })
            incoming.on('end', () => controller.close())
            incoming.on('error', error => controller.error(error))
          },
          pull() {
            incoming.resume()
          },
          cancel() {
            incoming.destroy()
          },
        })
        resolve(new Response(stream, { status, headers: responseHeaders }))
      },
    )
    req.on('error', reject)
    req.end()
  })
}

async function readBoundedBody(response: Response, deadline: AbortSignal, max: number): Promise<Buffer> {
  const body = response.body
  if (!body) throw new UrlFetchError('URL_UNSUPPORTED_TYPE')
  const length = Number(response.headers.get('content-length') ?? 0)
  if (Number.isFinite(length) && length > max) {
    await body.cancel().catch(() => {})
    throw new UrlFetchError('URL_TOO_LARGE')
  }
  const reader = body.getReader()
  const chunks: Uint8Array[] = []
  let size = 0
  try {
    for (;;) {
      deadline.throwIfAborted()
      const part = await reader.read()
      if (part.done) break
      size += part.value.byteLength
      if (size > max) throw new UrlFetchError('URL_TOO_LARGE')
      chunks.push(part.value)
    }
    return Buffer.concat(chunks)
  } finally {
    await reader.cancel().catch(() => {})
    reader.releaseLock()
  }
}

function decodeEntities(value: string): string {
  const named: Readonly<Record<string, string>> = {
    nbsp: ' ',
    amp: '&',
    lt: '<',
    gt: '>',
    quot: '"',
    apos: "'",
    mdash: '—',
    ndash: '–',
    hellip: '…',
    copy: '©',
    reg: '®',
    trade: '™',
  }
  return value
    .replace(/&#x([0-9a-f]+);/gi, (match, code: string) => {
      const point = Number.parseInt(code, 16)
      return Number.isFinite(point) && point > 0 && point <= 0x10ffff ? String.fromCodePoint(point) : match
    })
    .replace(/&#(\d+);/g, (match, code: string) => {
      const point = Number.parseInt(code, 10)
      return Number.isFinite(point) && point > 0 && point <= 0x10ffff ? String.fromCodePoint(point) : match
    })
    .replace(/&([a-z]+);/gi, (match, name: string) => named[name.toLowerCase()] ?? match)
    .replace(/&amp;/gi, '&')
}

function normalizeText(value: string): string {
  return value
    .replaceAll('\r\n', '\n')
    .replaceAll('\r', '\n')
    .split('\n')
    .map(line => line.replace(/[ \t\u00a0]+/g, ' ').trim())
    .filter(Boolean)
    .join('\n')
}

function sanitizeHtml(html: string): { readonly title: string; readonly text: string } {
  const titleMatch = /<title\b[^>]*>([\s\S]*?)<\/title\s*>/i.exec(html)
  const title = titleMatch
    ? decodeEntities(titleMatch[1]!.replace(/<[^>]*>/g, ''))
        .replace(/\s+/g, ' ')
        .trim()
        .slice(0, 300)
    : ''
  let text = html
    .replace(/<!--[\s\S]*?-->/g, '')
    .replace(/<(script|style|noscript|svg)\b[^>]*>[\s\S]*?<\/\1\s*>/gi, ' ')
    .replace(/<(br|hr)\b[^>]*\/?>/gi, '\n')
    .replace(
      /<\/?(?:p|div|li|ul|ol|h[1-6]|tr|td|th|table|section|article|header|footer|nav|pre|blockquote)\b[^>]*>/gi,
      '\n',
    )
    .replace(/<[^>]*>/g, '')
  text = normalizeText(decodeEntities(text))
  return { title, text }
}

function capText(text: string): { readonly text: string; readonly truncated: boolean } {
  if (text.length <= maxTextChars) return { text, truncated: false }
  let end = maxTextChars
  const last = text.charCodeAt(end - 1)
  if (last >= 0xd800 && last <= 0xdbff) end--
  return { text: text.slice(0, end), truncated: true }
}

function isTextContentType(contentType: string): boolean {
  return [
    'text/html',
    'application/xhtml+xml',
    'text/plain',
    'text/markdown',
    'application/json',
    'application/xml',
    'text/xml',
  ].includes(contentType)
}

function pdfName(url: URL): string {
  const name = basename(url.pathname)
  return name.toLowerCase().endsWith('.pdf') ? name : 'page.pdf'
}

export function createWebFetcher(options: WebFetcherOptions = {}) {
  const fetcher = options.fetch
  const resolve: DnsLookup = options.resolve ?? (hostname => lookup(hostname, { all: true, verbatim: true }))
  const now = options.now ?? (() => new Date().toISOString())

  async function load(rawUrl: string, deadline: AbortSignal): Promise<FetchedWebPage> {
    const original = rawUrl
    let current = parseFetchUrl(rawUrl)
    let redirects = 0
    for (;;) {
      deadline.throwIfAborted()
      const url = current
      const hostname = url.hostname.replace(/^\[|\]$/g, '')
      const address = await resolvePublicAddress(hostname, deadline, resolve)
      const headers = {
        Accept:
          'text/html,application/xhtml+xml,text/plain,text/markdown,application/json,application/xml,text/xml,application/pdf;q=0.9,*/*;q=0.1',
        'User-Agent': 'DeckAgent/0.0.0',
        'Accept-Encoding': 'identity',
      }
      const response = fetcher
        ? await withAbort(fetcher(url.href, { method: 'GET', redirect: 'manual', signal: deadline, headers }), deadline)
        : await withAbort(fetchPinnedHttps(url, address, hostname, headers, deadline), deadline)

      if ([301, 302, 303, 307, 308].includes(response.status)) {
        await response.body?.cancel().catch(() => {})
        const location = response.headers.get('location')
        if (redirects >= maxRedirects || !location) throw new UrlFetchError('URL_REDIRECT_LIMIT')
        redirects++
        let next: URL
        try {
          next = parseFetchUrl(new URL(location, url).href)
        } catch (error) {
          if (error instanceof UrlFetchError) throw error
          throw new UrlFetchError('URL_INVALID')
        }
        current = next
        continue
      }

      if (!response.ok) {
        await response.body?.cancel().catch(() => {})
        throw new UrlFetchError('URL_HTTP_ERROR')
      }

      const contentType = (response.headers.get('content-type') ?? '').split(';')[0]?.trim().toLowerCase() ?? ''
      let text: string
      let title = ''
      if (isTextContentType(contentType)) {
        const bytes = await readBoundedBody(response, deadline, maxTextBytes)
        const decoded = new TextDecoder('utf-8').decode(bytes)
        if (contentType === 'text/html' || contentType === 'application/xhtml+xml') {
          const sanitized = sanitizeHtml(decoded)
          title = sanitized.title
          text = sanitized.text
        } else {
          text = decoded
        }
      } else if (contentType === 'application/pdf') {
        const bytes = await readBoundedBody(response, deadline, maxPdfBytes)
        if (!options.parser) throw new UrlFetchError('URL_UNSUPPORTED_TYPE')
        const parsed = await withAbort(options.parser.parse({ name: pdfName(url), bytes, signal: deadline }), deadline)
        text = normalizeText(
          parsed.parts
            .filter(part => part.type === 'text')
            .map(part => (part.type === 'text' ? part.text : ''))
            .join('\n'),
        )
      } else {
        await response.body?.cancel().catch(() => {})
        throw new UrlFetchError('URL_UNSUPPORTED_TYPE')
      }

      const capped = capText(text)
      return {
        url: original,
        finalUrl: url.href,
        title,
        contentType,
        text: capped.text,
        truncated: capped.truncated,
        fingerprint: createHash('sha256').update(capped.text).digest('hex'),
        retrievedAt: now(),
      }
    }
  }

  return {
    async fetchPage(rawUrl: string, signal: AbortSignal): Promise<FetchedWebPage> {
      const deadline = AbortSignal.any([signal, AbortSignal.timeout(timeoutMs)])
      try {
        const page = await load(rawUrl, deadline)
        signal.throwIfAborted()
        return page
      } catch (error) {
        if (error instanceof UrlFetchError) throw error
        if (deadline.aborted) throw new UrlFetchError('URL_TIMEOUT')
        if (signal.aborted) throw signal.reason
        throw new UrlFetchError('URL_FETCH_FAILED')
      }
    },
  }
}

export type WebFetcher = ReturnType<typeof createWebFetcher>
