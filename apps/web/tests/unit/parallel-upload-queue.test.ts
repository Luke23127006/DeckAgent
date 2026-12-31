// Checks the bounded parallel upload queue batch completion when a failed upload is retried or removed.
// Runs in Vitest with jsdom. The test gives the queue real File objects and controlled runner promises; no HTTP runs.
// Run: corepack pnpm@11.28.5 --filter @deckagent/local-web exec vitest run --configLoader native tests/unit/parallel-upload-queue.test.ts
// Expected values: retrying or removing a failed chip must not resolve the batch while another upload is still pending.
import { expect, it } from 'vitest'
import { ParallelUploadQueue } from '../../src/hooks/use-parallel-uploads.ts'
import type { UploadOutcome } from '../../src/hooks/use-parallel-uploads.ts'

function deferred<T>() {
  let resolve: (value: T) => void = () => {}
  let reject: (error: unknown) => void = () => {}
  const promise = new Promise<T>((done, fail) => {
    resolve = done
    reject = fail
  })
  return { promise, resolve, reject }
}

async function flush(): Promise<void> {
  for (let index = 0; index < 20; index++) await Promise.resolve()
}

function files(count: number): File[] {
  return Array.from({ length: count }, (_, index) => new File(['x'], `file-${index + 1}.txt`, { type: 'text/plain' }))
}

it('does not resolve the batch early when a failed upload is retried while other uploads are pending', async () => {
  const queue = new ParallelUploadQueue()
  const calls: {
    readonly id: string
    readonly retry: boolean
    readonly gate: ReturnType<typeof deferred<UploadOutcome>>
  }[] = []
  const done = queue.enqueue('chat-1', files(3), (_file, context) => {
    const gate = deferred<UploadOutcome>()
    calls.push({ id: context.id, retry: context.retry, gate })
    return gate.promise
  })
  let resolved = false
  void done.then(() => {
    resolved = true
  })
  expect(calls).toHaveLength(3)

  calls[0]!.gate.reject(new Error('upload failed'))
  await flush()
  const failed = queue.listFor('chat-1').find(item => item.state === 'failed')
  expect(failed).toBeDefined()
  queue.retry(failed!.id)
  expect(calls).toHaveLength(4)
  expect(calls[3]!.retry).toBe(true)

  calls[1]!.gate.resolve({ attachmentId: 'att-1' })
  calls[3]!.gate.resolve({ attachmentId: 'att-2' })
  await flush()
  expect(resolved).toBe(false)

  calls[2]!.gate.resolve({ attachmentId: 'att-3' })
  await done
  expect(resolved).toBe(true)
  queue.dispose()
})

it('does not resolve the batch early when a failed upload is removed while other uploads are pending', async () => {
  const queue = new ParallelUploadQueue()
  const calls: ReturnType<typeof deferred<UploadOutcome>>[] = []
  const done = queue.enqueue('chat-1', files(3), () => {
    const gate = deferred<UploadOutcome>()
    calls.push(gate)
    return gate.promise
  })
  let resolved = false
  void done.then(() => {
    resolved = true
  })
  expect(calls).toHaveLength(3)

  calls[0]!.reject(new Error('upload failed'))
  await flush()
  const failed = queue.listFor('chat-1').find(item => item.state === 'failed')
  expect(failed).toBeDefined()
  queue.remove(failed!.id)
  await flush()
  expect(resolved).toBe(false)

  calls[1]!.resolve({ attachmentId: 'att-1' })
  await flush()
  expect(resolved).toBe(false)

  calls[2]!.resolve({ attachmentId: 'att-2' })
  await done
  expect(resolved).toBe(true)
  queue.dispose()
})
