import { useEffect, useState } from 'react'

/** The number of concurrent attachment uploads of one composer. */
export const parallelUploadConcurrency = 4

export type LocalUploadState = 'queued' | 'uploading' | 'failed'

/** One local file that the composer shows until its upload is done. */
export interface LocalUpload {
  readonly id: string
  readonly sessionId: string
  readonly name: string
  readonly byteSize: number
  readonly state: LocalUploadState
  readonly errorCode?: string
  readonly previewUrl?: string
}

export interface UploadOutcome {
  readonly attachmentId?: string
}

export type UploadRunner = (
  file: File,
  context: { readonly id: string; readonly retry: boolean },
) => Promise<UploadOutcome>

interface UploadBatch {
  readonly pending: Set<UploadRecord>
  readonly resolve: () => void
  resolved: boolean
}

interface UploadRecord {
  readonly id: string
  readonly sessionId: string
  readonly file: File
  readonly name: string
  readonly byteSize: number
  readonly runner: UploadRunner
  readonly batch: UploadBatch
  state: LocalUploadState
  errorCode: string | undefined
  previewUrl: string | undefined
  retry: boolean
  started: boolean
  removed: boolean
  settled: boolean
}

const imageExtension = /\.(?:avif|gif|jpe?g|png|svg|webp)$/i

function isImageFile(file: File): boolean {
  return file.type.startsWith('image/') || imageExtension.test(file.name)
}

function errorCodeOf(error: unknown): string {
  if (typeof error === 'object' && error !== null && 'code' in error && typeof error.code === 'string')
    return error.code
  return 'HOST_REQUEST_FAILED'
}

function createObjectUrl(file: File): string | undefined {
  if (typeof URL === 'undefined' || typeof URL.createObjectURL !== 'function') return undefined
  return URL.createObjectURL(file)
}

function revokeObjectUrl(url: string | undefined): void {
  if (!url) return
  if (typeof URL === 'undefined' || typeof URL.revokeObjectURL !== 'function') return
  URL.revokeObjectURL(url)
}

/**
 * The bounded concurrent upload queue of the composer. It keeps at most four HTTP uploads active, owns local preview
 * URLs for images and revokes each handle when its chip is removed, its attachment leaves the draft or the queue is
 * disposed.
 */
export class ParallelUploadQueue {
  private readonly records = new Map<string, UploadRecord>()
  private readonly batches = new Set<UploadBatch>()
  private readonly thumbnailsByAttachment = new Map<string, string>()
  private readonly filesByAttachment = new Map<string, File>()
  private listener: (() => void) | undefined
  private active = 0
  private sequence = 0
  private disposed = false

  setListener(listener: (() => void) | undefined): void {
    this.listener = listener
  }

  private notify(): void {
    this.listener?.()
  }

  private nextId(): string {
    this.sequence += 1
    if (typeof crypto !== 'undefined' && typeof crypto.randomUUID === 'function') return crypto.randomUUID()
    return `upload-${this.sequence}`
  }

  listFor(sessionId: string): readonly LocalUpload[] {
    return [...this.records.values()]
      .filter(record => record.sessionId === sessionId)
      .map(record => ({
        id: record.id,
        sessionId: record.sessionId,
        name: record.name,
        byteSize: record.byteSize,
        state: record.state,
        ...(record.errorCode === undefined ? {} : { errorCode: record.errorCode }),
        ...(record.previewUrl === undefined ? {} : { previewUrl: record.previewUrl }),
      }))
  }

  thumbnails(): ReadonlyMap<string, string> {
    return this.thumbnailsByAttachment
  }

  fileForAttachment(attachmentId: string): File | undefined {
    return this.filesByAttachment.get(attachmentId)
  }

  /** True while a file of this session waits or uploads. Failed chips do not hold the composer busy. */
  hasBusy(sessionId: string | undefined): boolean {
    if (!sessionId) return false
    for (const record of this.records.values()) {
      if (record.sessionId !== sessionId || record.removed) continue
      if (record.state === 'queued' || record.state === 'uploading') return true
    }
    return false
  }

  hasOtherPending(sessionId: string, id: string): boolean {
    for (const record of this.records.values()) {
      if (record.id === id || record.sessionId !== sessionId || record.removed) continue
      if (record.state === 'queued' || record.state === 'uploading') return true
    }
    return false
  }

  pendingCount(): number {
    let count = 0
    for (const record of this.records.values()) {
      if (!record.removed && (record.state === 'queued' || record.state === 'uploading')) count += 1
    }
    return count
  }

  enqueue(sessionId: string, files: readonly File[], runner: UploadRunner): Promise<void> {
    if (this.disposed || files.length === 0) return Promise.resolve()

    let resolveAll: () => void = () => {}
    const done = new Promise<void>(resolve => {
      resolveAll = resolve
    })
    const batch: UploadBatch = { pending: new Set(), resolve: resolveAll, resolved: false }
    this.batches.add(batch)

    for (const file of files) {
      const previewUrl = isImageFile(file) ? createObjectUrl(file) : undefined
      const record: UploadRecord = {
        id: this.nextId(),
        sessionId,
        file,
        name: file.name,
        byteSize: file.size,
        runner,
        batch,
        state: 'queued',
        previewUrl,
        errorCode: undefined,
        retry: false,
        started: false,
        removed: false,
        settled: false,
      }
      this.records.set(record.id, record)
      batch.pending.add(record)
    }

    this.notify()
    this.schedule()
    return done
  }

  retry(id: string): void {
    const record = this.records.get(id)
    if (!record || this.disposed || record.state !== 'failed') return
    record.state = 'queued'
    record.errorCode = undefined
    record.retry = true
    record.started = false
    if (record.settled) {
      record.settled = false
      record.batch.pending.add(record)
    }
    this.notify()
    this.schedule()
  }

  remove(id: string): void {
    const record = this.records.get(id)
    if (!record) return
    record.removed = true
    revokeObjectUrl(record.previewUrl)
    record.previewUrl = undefined
    this.records.delete(id)
    if (record.state !== 'uploading') this.settle(record)
    this.notify()
  }

  /** Revokes the local thumbnail and forgets the file of an attachment that left the draft. */
  release(attachmentId: string): void {
    const url = this.thumbnailsByAttachment.get(attachmentId)
    if (url !== undefined) {
      revokeObjectUrl(url)
      this.thumbnailsByAttachment.delete(attachmentId)
    }
    this.filesByAttachment.delete(attachmentId)
    this.notify()
  }

  dispose(): void {
    if (this.disposed) return
    this.disposed = true
    for (const record of this.records.values()) {
      revokeObjectUrl(record.previewUrl)
      record.previewUrl = undefined
      this.settle(record)
    }
    for (const batch of this.batches) {
      for (const record of batch.pending) this.settle(record)
    }
    this.batches.clear()
    this.records.clear()
    for (const url of this.thumbnailsByAttachment.values()) revokeObjectUrl(url)
    this.thumbnailsByAttachment.clear()
    this.filesByAttachment.clear()
    this.listener = undefined
  }

  private schedule(): void {
    if (this.disposed) return
    while (this.active < parallelUploadConcurrency) {
      let next: UploadRecord | undefined
      for (const record of this.records.values()) {
        if (record.removed || record.started || record.state !== 'queued') continue
        next = record
        break
      }
      if (!next) return
      this.start(next)
    }
  }

  private start(record: UploadRecord): void {
    record.state = 'uploading'
    record.started = true
    this.active += 1
    this.notify()

    let task: Promise<UploadOutcome>
    try {
      task = record.runner(record.file, { id: record.id, retry: record.retry })
    } catch (error) {
      task = Promise.reject(error)
    }
    void task.then(
      result => this.complete(record, result),
      error => this.fail(record, error),
    )
  }

  private settle(record: UploadRecord): void {
    if (record.settled) return
    record.settled = true
    const batch = record.batch
    batch.pending.delete(record)
    if (batch.pending.size === 0 && !batch.resolved) {
      batch.resolved = true
      this.batches.delete(batch)
      batch.resolve()
    }
  }

  private complete(record: UploadRecord, result: UploadOutcome): void {
    this.active -= 1
    if (this.disposed) {
      revokeObjectUrl(record.previewUrl)
      record.previewUrl = undefined
      this.settle(record)
      return
    }
    if (record.removed) {
      revokeObjectUrl(record.previewUrl)
      record.previewUrl = undefined
      this.settle(record)
      this.schedule()
      return
    }
    this.records.delete(record.id)
    const attachmentId = result.attachmentId
    if (attachmentId) {
      this.filesByAttachment.set(attachmentId, record.file)
      if (record.previewUrl) {
        this.thumbnailsByAttachment.set(attachmentId, record.previewUrl)
        record.previewUrl = undefined
      }
    } else {
      revokeObjectUrl(record.previewUrl)
      record.previewUrl = undefined
    }
    this.settle(record)
    this.notify()
    this.schedule()
  }

  private fail(record: UploadRecord, error: unknown): void {
    this.active -= 1
    if (this.disposed || record.removed) {
      revokeObjectUrl(record.previewUrl)
      record.previewUrl = undefined
      this.settle(record)
      if (!this.disposed) this.schedule()
      return
    }
    record.state = 'failed'
    record.errorCode = errorCodeOf(error)
    this.settle(record)
    this.notify()
    this.schedule()
  }
}

/** One upload queue per conversation screen. Its object URLs are revoked when the screen unmounts. */
export function useParallelUploads(): ParallelUploadQueue {
  const [queue] = useState(() => new ParallelUploadQueue())
  useEffect(() => () => queue.dispose(), [queue])
  return queue
}
