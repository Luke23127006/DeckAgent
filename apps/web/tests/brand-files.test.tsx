// Checks the hook of the brand files of a setup: the rows, the limits in the Browser, the delete and the discard.
// Runs in Vitest and jsdom. MSW replaces only the Host HTTP boundary.
// Run: corepack pnpm@11.28.5 test:web
// Expected values source: docs/UCs/design-systems.md (BR-017.V3, BR-017.V4, BR-017.V5) and the Decisions of
// docs/build/feature/design-systems/plan/README.md.
import { act, renderHook, waitFor } from '@testing-library/react'
import { HttpResponse, http } from 'msw'
import { setupServer } from 'msw/node'
import { afterAll, afterEach, beforeAll, expect, it } from 'vitest'
import { configureApiClient } from '../src/api/client.ts'
import { useBrandFiles } from '../src/hooks/use-design-systems.ts'

const origin = 'http://localhost:4321'
const files = `${origin}/api/design-systems/setups/setup-1/files`

const server = setupServer()

beforeAll(() => {
  configureApiClient({ origin, token: 'test-token' })
  server.listen({ onUnhandledRequest: 'error' })
})

afterEach(() => server.resetHandlers())

afterAll(() => server.close())

const view = (name: string, extra: Record<string, unknown> = {}) => ({
  fileId: 'bf-' + name.split('.')[0],
  name,
  byteSize: 3,
  state: 'ready',
  rejectionCode: null,
  read: true,
  kind: extra.rejectionCode === 'ATTACHMENT_TYPE_UNSUPPORTED' ? null : 'text',
  use: null,
  ...extra,
})

/** Answers each upload with the next answer of the list and counts the requests. */
function answerUploads(answers: readonly unknown[]) {
  const seen = { count: 0 }
  server.use(
    http.post(files, () => {
      const answer = answers[seen.count] ?? answers.at(-1)
      seen.count += 1
      return HttpResponse.json(answer, { status: 201 })
    }),
  )
  return seen
}

const file = (name: string) => new File(['abc'], name)

it('adds files one after the other and shows the state of each file', async () => {
  answerUploads([
    view('a.md'),
    view('b.png', { read: false }),
    view('c.exe', { state: 'rejected', rejectionCode: 'ATTACHMENT_TYPE_UNSUPPORTED', read: false }),
  ])
  const { result } = renderHook(() => useBrandFiles('setup-1'))
  act(() => result.current.add([file('a.md'), file('b.png'), file('c.exe')]))
  expect(result.current.uploading).toBe(true)
  await waitFor(() => expect(result.current.uploading).toBe(false))
  expect(result.current.rows.map(row => [row.name, row.state, row.read, row.code])).toEqual([
    ['a.md', 'ready', true, null],
    ['b.png', 'ready', false, null],
    ['c.exe', 'rejected', false, 'ATTACHMENT_TYPE_UNSUPPORTED'],
  ])
  expect(result.current.readable).toBe(true)
})

it('fails a file over 20 MiB and an 11th file in the Browser without a request', async () => {
  const seen = answerUploads([view('a.md')])
  const { result } = renderHook(() => useBrandFiles('setup-1'))
  const big = file('big.pdf')
  Object.defineProperty(big, 'size', { value: 20 * 1024 * 1024 + 1 })
  act(() => result.current.add([big]))
  expect(result.current.rows[0]?.state).toBe('failed')
  expect(result.current.rows[0]?.code).toBe('ATTACHMENT_TOO_LARGE')
  expect(seen.count).toBe(0)
  act(() => result.current.add(Array.from({ length: 10 }, (_, index) => file(`f${index}.md`))))
  await waitFor(() => expect(result.current.uploading).toBe(false))
  act(() => result.current.add([file('eleventh.md')]))
  const last = result.current.rows.at(-1)
  expect([last?.state, last?.code]).toEqual(['failed', 'BRAND_FILE_COUNT_EXCEEDED'])
  expect(seen.count).toBe(10)
})

it('keeps a row when the Host refuses an upload', async () => {
  server.use(
    http.post(files, () =>
      HttpResponse.json({ error: { code: 'BRAND_FILE_COUNT_EXCEEDED', message: 'full' } }, { status: 409 }),
    ),
  )
  const { result } = renderHook(() => useBrandFiles('setup-1'))
  act(() => result.current.add([file('a.md')]))
  await waitFor(() => expect(result.current.uploading).toBe(false))
  expect(result.current.rows.map(row => [row.name, row.state, row.code])).toEqual([
    ['a.md', 'failed', 'BRAND_FILE_COUNT_EXCEEDED'],
  ])
  expect(result.current.readable).toBe(false)
})

it('removes a file and keeps the row when the delete fails', async () => {
  answerUploads([view('a.md'), view('b.md')])
  let refuse = true
  server.use(
    http.delete(`${files}/bf-a`, () =>
      refuse
        ? HttpResponse.json({ error: { code: 'HOST_ERROR', message: 'no' } }, { status: 500 })
        : HttpResponse.json({ setupId: 'setup-1', files: [view('b.md')] }),
    ),
  )
  const { result } = renderHook(() => useBrandFiles('setup-1'))
  act(() => result.current.add([file('a.md'), file('b.md')]))
  await waitFor(() => expect(result.current.uploading).toBe(false))
  const key = result.current.rows[0]?.key ?? ''
  act(() => result.current.remove(key))
  await new Promise(resolve => setTimeout(resolve, 50))
  expect(result.current.rows).toHaveLength(2)
  refuse = false
  act(() => result.current.remove(key))
  await waitFor(() => expect(result.current.rows.map(row => row.name)).toEqual(['b.md']))
})

it('sends the delete of the setup only after an upload that succeeded', async () => {
  let deletes = 0
  server.use(
    http.delete(`${origin}/api/design-systems/setups/setup-1`, () => {
      deletes += 1
      return HttpResponse.json({ setupId: 'setup-1', files: [] })
    }),
  )
  answerUploads([view('a.md')])
  const { result } = renderHook(() => useBrandFiles('setup-1'))
  act(() => result.current.discard())
  await new Promise(resolve => setTimeout(resolve, 50))
  expect(deletes).toBe(0)
  act(() => result.current.add([file('a.md')]))
  await waitFor(() => expect(result.current.uploading).toBe(false))
  act(() => result.current.discard())
  await waitFor(() => expect(deletes).toBe(1))
})

it('sets the use of a file and keeps the uses of the Host list', async () => {
  answerUploads([
    view('a.ttf', { kind: 'font', use: 'font.heading' }),
    view('b.ttf', { kind: 'font', use: 'font.body' }),
  ])
  let refuse = false
  server.use(
    http.put(`${files}/bf-b/use`, () =>
      refuse
        ? HttpResponse.json({ error: { code: 'BRAND_FILE_USE_INVALID', message: 'no' } }, { status: 400 })
        : HttpResponse.json({
            setupId: 'setup-1',
            files: [view('a.ttf', { kind: 'font', use: null }), view('b.ttf', { kind: 'font', use: 'font.heading' })],
          }),
    ),
  )
  const { result } = renderHook(() => useBrandFiles('setup-1'))
  act(() => result.current.add([file('a.ttf'), file('b.ttf')]))
  await waitFor(() => expect(result.current.uploading).toBe(false))
  const key = result.current.rows[1]?.key ?? ''
  act(() => result.current.setUse(key, 'font.heading'))
  await waitFor(() => expect(result.current.rows.map(row => row.use)).toEqual([null, 'font.heading']))
  refuse = true
  act(() => result.current.setUse(key, 'font.body'))
  await new Promise(resolve => setTimeout(resolve, 50))
  expect(result.current.rows.map(row => row.use)).toEqual([null, 'font.heading'])
})
