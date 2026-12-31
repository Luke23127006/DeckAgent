/**
 * Tests: SSRF-safe web URL policy rejects non-HTTPS, loopback, metadata, private IPv6 and local hostnames
 * before any socket call; mixed public/private DNS answers are rejected; redirects are bounded and revalidated;
 * HTML is sanitized, text is capped at 64 KiB and downloads at 2 MiB or 5 MiB for PDF.
 * Environment: compiled Host modules, fake DNS resolver and fake fetch; no external network is used.
 * Fault check: removing any blocklist range, accepting a private answer from a mixed DNS reply, skipping
 * per-hop validation, dropping the redirect cap, skipping sanitization or raising the download/text caps
 * makes these assertions fail.
 * Run: node --test tests/unit/host/url-policy-ssrf.test.mjs
 * Expected values source: Wave 3 Gap 4.5 Task 08 security and fetch limits (Decision T6).
 */
import assert from 'node:assert/strict'
import { readFile } from 'node:fs/promises'
import { fileURLToPath } from 'node:url'
import test from 'node:test'
import { AttachmentParser } from '../../../apps/host/lib/types/tools/index.js'
import { UrlFetchError, createWebFetcher } from '../../../apps/host/lib/types/tools/policy/url-policy.js'

const fixture = name => fileURLToPath(new URL(`../../fixtures/host/attachments/${name}`, import.meta.url))
const signal = () => new AbortController().signal
const publicDns = async () => [{ address: '93.184.216.34', family: 4 }]

function expectFetchError(error, codes) {
  assert.ok(error instanceof UrlFetchError, `expected UrlFetchError, got ${error}`)
  assert.ok([codes].flat().includes(error.code), `unexpected code ${error.code}`)
}

test('non-HTTPS, credentials, local hostnames, loopback and private IP literals are rejected before socket I/O', async () => {
  let fetchCalls = 0
  let resolveCalls = 0
  const fetcher = createWebFetcher({
    fetch: async () => {
      fetchCalls++
      return new Response('unexpected')
    },
    resolve: async () => {
      resolveCalls++
      return publicDns()
    },
  })
  const blocked = [
    ['http://example.com/page', ['URL_INVALID']],
    ['file:///etc/passwd', ['URL_INVALID']],
    ['data:text/plain,hello', ['URL_INVALID']],
    ['javascript:alert(1)', ['URL_INVALID']],
    ['https://user:pass@example.com/', ['URL_INVALID']],
    ['https://example.com:8443/', ['URL_INVALID']],
    [`https://example.com/${'a'.repeat(2050)}`, ['URL_INVALID']],
    ['not a url', ['URL_INVALID']],
    ['https://localhost/secret', ['URL_BLOCKED']],
    ['https://app.localhost/', ['URL_BLOCKED']],
    ['https://printer.local/', ['URL_BLOCKED']],
    ['https://service.internal/', ['URL_BLOCKED']],
    ['https://router.home/', ['URL_BLOCKED']],
    ['https://box.lan/', ['URL_BLOCKED']],
    ['https://127.0.0.1/', ['URL_BLOCKED']],
    ['https://10.0.0.5/', ['URL_BLOCKED']],
    ['https://172.16.4.2/', ['URL_BLOCKED']],
    ['https://192.168.1.30/', ['URL_BLOCKED']],
    ['https://169.254.169.254/latest/meta-data/', ['URL_BLOCKED']],
    ['https://100.64.0.1/', ['URL_BLOCKED']],
    ['https://[::1]/', ['URL_BLOCKED']],
    ['https://[fc00::1]/', ['URL_BLOCKED']],
    ['https://[fe80::1]/', ['URL_BLOCKED']],
    ['https://[2001:db8::1]/', ['URL_BLOCKED']],
    ['https://[::ffff:127.0.0.1]/', ['URL_BLOCKED']],
    ['https://2130706433/', ['URL_BLOCKED']],
  ]
  for (const [url, codes] of blocked) {
    await assert.rejects(fetcher.fetchPage(url, signal()), error => {
      expectFetchError(error, codes)
      return true
    })
  }
  assert.equal(fetchCalls, 0)
  assert.equal(resolveCalls, 0)
})

test('DNS with any non-public answer is rejected before the HTTP request', async () => {
  let fetchCalls = 0
  const fetcher = createWebFetcher({
    fetch: async () => {
      fetchCalls++
      return new Response('unexpected')
    },
    resolve: async () => [
      { address: '93.184.216.34', family: 4 },
      { address: '10.1.2.3', family: 4 },
    ],
  })
  await assert.rejects(fetcher.fetchPage('https://example.com/', signal()), error => {
    expectFetchError(error, 'URL_BLOCKED')
    return true
  })
  assert.equal(fetchCalls, 0)

  const ipv6Fetcher = createWebFetcher({
    fetch: async () => new Response('unexpected'),
    resolve: async () => [
      { address: '2606:4700:4700::1111', family: 6 },
      { address: 'fd00::1', family: 6 },
    ],
  })
  await assert.rejects(ipv6Fetcher.fetchPage('https://example.com/', signal()), error => {
    expectFetchError(error, 'URL_BLOCKED')
    return true
  })
})

test('three redirects succeed, a fourth is rejected and a redirect to a private address is blocked after validation', async () => {
  const visited = []
  const resolveHosts = []
  const chain = new Map([
    ['https://a.example/', ['302', 'https://b.example/']],
    ['https://b.example/', ['301', 'https://c.example/']],
    ['https://c.example/', ['307', 'https://d.example/final']],
    ['https://d.example/final', ['200', null]],
    ['https://r1.example/', ['302', 'https://r2.example/']],
    ['https://r2.example/', ['302', 'https://r3.example/']],
    ['https://r3.example/', ['302', 'https://r4.example/']],
    ['https://r4.example/', ['302', 'https://r5.example/']],
    ['https://r5.example/', ['200', null]],
  ])
  const fetcher = createWebFetcher({
    fetch: async url => {
      visited.push(url)
      const entry = chain.get(url)
      assert.ok(entry, `unexpected fetch ${url}`)
      if (entry[0] === '200') return new Response('done', { status: 200, headers: { 'content-type': 'text/plain' } })
      return new Response(null, { status: Number(entry[0]), headers: { location: entry[1] } })
    },
    resolve: async hostname => {
      resolveHosts.push(hostname)
      return publicDns()
    },
  })

  const page = await fetcher.fetchPage('https://a.example/', signal())
  assert.equal(page.url, 'https://a.example/')
  assert.equal(page.finalUrl, 'https://d.example/final')
  assert.equal(page.text, 'done')
  assert.deepEqual(visited, [
    'https://a.example/',
    'https://b.example/',
    'https://c.example/',
    'https://d.example/final',
  ])
  assert.deepEqual(resolveHosts, ['a.example', 'b.example', 'c.example', 'd.example'])

  visited.length = 0
  await assert.rejects(fetcher.fetchPage('https://r1.example/', signal()), error => {
    expectFetchError(error, 'URL_REDIRECT_LIMIT')
    return true
  })
  assert.deepEqual(visited, [
    'https://r1.example/',
    'https://r2.example/',
    'https://r3.example/',
    'https://r4.example/',
  ])

  let privateRedirectFetches = 0
  const redirectToPrivate = createWebFetcher({
    fetch: async url => {
      privateRedirectFetches++
      if (url === 'https://a.example/')
        return new Response(null, { status: 302, headers: { location: 'https://127.0.0.1/secret' } })
      return new Response('unexpected')
    },
    resolve: publicDns,
  })
  await assert.rejects(redirectToPrivate.fetchPage('https://a.example/', signal()), error => {
    expectFetchError(error, 'URL_BLOCKED')
    return true
  })
  assert.equal(privateRedirectFetches, 1)

  const redirectToHttp = createWebFetcher({
    fetch: async () => new Response(null, { status: 302, headers: { location: 'http://example.com/' } }),
    resolve: publicDns,
  })
  await assert.rejects(redirectToHttp.fetchPage('https://a.example/', signal()), error => {
    expectFetchError(error, 'URL_INVALID')
    return true
  })
})

test('HTML is sanitized, extracted text is capped at 64 KiB and downloads above 2 MiB are rejected', async () => {
  const htmlFetcher = createWebFetcher({
    fetch: async () =>
      new Response(
        '<html><head><title>Test &amp; Title</title><style>body{color:red}</style></head><body>' +
          '<script>alert(1)</script><noscript>ignored</noscript><svg><text>vector</text></svg><!-- hidden -->' +
          '<p>Hello&nbsp;<b>world</b> &lt;tag&gt;</p><div>Second &#39;line&#39;</div></body></html>',
        { headers: { 'content-type': 'text/html; charset=utf-8' } },
      ),
    resolve: publicDns,
  })
  const html = await htmlFetcher.fetchPage('https://example.com/page', signal())
  assert.equal(html.title, 'Test & Title')
  assert.equal(html.contentType, 'text/html')
  assert.equal(html.truncated, false)
  assert.ok(html.text.includes('Hello world <tag>'))
  assert.ok(html.text.includes("Second 'line'"))
  for (const hidden of ['alert(1)', 'color:red', 'ignored', 'vector', 'hidden']) {
    assert.equal(html.text.includes(hidden), false, `leaked ${hidden}`)
  }
  assert.match(html.fingerprint, /^[a-f0-9]{64}$/)
  assert.equal(html.retrievedAt.length > 0, true)

  const largeText = 'x'.repeat(70_000)
  const textFetcher = createWebFetcher({
    fetch: async () => new Response(largeText, { headers: { 'content-type': 'text/plain' } }),
    resolve: publicDns,
  })
  const capped = await textFetcher.fetchPage('https://example.com/large', signal())
  assert.equal(capped.text.length, 65_536)
  assert.equal(capped.truncated, true)

  const tooLarge = 'a'.repeat(2 * 1024 * 1024 + 1)
  const oversized = createWebFetcher({
    fetch: async () => new Response(tooLarge, { headers: { 'content-type': 'text/html' } }),
    resolve: publicDns,
  })
  await assert.rejects(oversized.fetchPage('https://example.com/huge', signal()), error => {
    expectFetchError(error, 'URL_TOO_LARGE')
    return true
  })

  const declaredLength = createWebFetcher({
    fetch: async () =>
      new Response('a', {
        headers: { 'content-type': 'text/html', 'content-length': String(2 * 1024 * 1024 + 1) },
      }),
    resolve: publicDns,
  })
  await assert.rejects(declaredLength.fetchPage('https://example.com/declared', signal()), error => {
    expectFetchError(error, 'URL_TOO_LARGE')
    return true
  })

  const httpError = createWebFetcher({
    fetch: async () => new Response('nope', { status: 404 }),
    resolve: publicDns,
  })
  await assert.rejects(httpError.fetchPage('https://example.com/missing', signal()), error => {
    expectFetchError(error, 'URL_HTTP_ERROR')
    return true
  })

  const hanging = createWebFetcher({
    fetch: () => new Promise(() => {}),
    resolve: publicDns,
  })
  await assert.rejects(hanging.fetchPage('https://example.com/slow', AbortSignal.timeout(20)), error => {
    expectFetchError(error, 'URL_TIMEOUT')
    return true
  })
})

test('PDF text uses the AttachmentParser while binary responses are unsupported', async t => {
  const bytes = await readFile(fixture('plain.pdf'))
  const parser = new AttachmentParser()
  t.after(() => parser.close())
  const pdfFetcher = createWebFetcher({
    fetch: async () => new Response(bytes, { headers: { 'content-type': 'application/pdf' } }),
    resolve: publicDns,
    parser,
    now: () => '2026-01-01T00:00:00.000Z',
  })
  const pdf = await pdfFetcher.fetchPage('https://example.com/report.pdf', signal())
  assert.equal(pdf.contentType, 'application/pdf')
  assert.equal(pdf.retrievedAt, '2026-01-01T00:00:00.000Z')
  assert.match(pdf.text, /Page 1 evidence/)

  const noParser = createWebFetcher({
    fetch: async () => new Response(bytes, { headers: { 'content-type': 'application/pdf' } }),
    resolve: publicDns,
  })
  await assert.rejects(noParser.fetchPage('https://example.com/report.pdf', signal()), error => {
    expectFetchError(error, 'URL_UNSUPPORTED_TYPE')
    return true
  })

  for (const contentType of ['application/octet-stream', 'image/png', 'application/x-msdownload']) {
    const binary = createWebFetcher({
      fetch: async () => new Response(new Uint8Array([1, 2, 3]), { headers: { 'content-type': contentType } }),
      resolve: publicDns,
    })
    await assert.rejects(binary.fetchPage('https://example.com/file.bin', signal()), error => {
      expectFetchError(error, 'URL_UNSUPPORTED_TYPE')
      return true
    })
  }

  const pdfTooLarge = createWebFetcher({
    fetch: async () =>
      new Response(new Uint8Array([1]), {
        headers: { 'content-type': 'application/pdf', 'content-length': String(5 * 1024 * 1024 + 1) },
      }),
    resolve: publicDns,
    parser,
  })
  await assert.rejects(pdfTooLarge.fetchPage('https://example.com/big.pdf', signal()), error => {
    expectFetchError(error, 'URL_TOO_LARGE')
    return true
  })
})
