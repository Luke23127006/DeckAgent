import type {
  BrandFileKind,
  BrandFileList,
  BrandFileUse,
  DesignReviewPatch,
  DesignChangeRequest,
  DesignSystemProposalStart,
  DesignSystemSaveBody,
  DesignSystemView,
  ModelSelection,
  WebSession,
  WebSettings,
} from '@deckagent/host-contracts'
import { useMutation, useQuery, useQueryClient } from '@tanstack/react-query'
import { createContext, type ReactNode, useCallback, useContext, useMemo, useRef, useState } from 'react'
import { ApiClientError, CLIENT_ERROR_CODES, type ClientErrorCode } from '../api/client.ts'
import { changeDeckDesignSystem } from '../api/deck.ts'
import {
  clearBrandFiles,
  editProposal,
  deleteDesignSystem,
  designSystemKeys,
  readBrandFiles,
  readDeckStarts,
  readDesignSystemProposal,
  readDesignSystems,
  readDesignReport,
  removeBrandFile,
  removeProposalAsset,
  removeProposalFrame,
  removeProposalSlideLayout,
  removeProposalPreference,
  saveDesignSystem,
  setBrandFileUse,
  startDesignSystemProposal,
  stopDesignSystemProposal,
  uploadBrandFile,
} from '../api/design-systems.ts'
import { deckText } from '../text.ts'

/** The design systems that ChatScreen loaded. A part of the chat reads them without a query, so its tests need no QueryClient. */
export const DesignSystemsContext = createContext<readonly DesignSystemView[] | undefined>(undefined)

/**
 * The page of the design systems, while its route is open. ChatScreen shows it in place of the conversation, so its
 * navigation stays and the chat and its draft stay mounted. `leave` closes the page and shows the screen that opened it.
 */
export interface LibrarySlot {
  readonly page: ReactNode
  readonly leave: () => void
}

export const LibrarySlotContext = createContext<LibrarySlot | undefined>(undefined)

/** Reads the list of design systems from the Host. */
export function useDesignSystems() {
  return useQuery({ queryKey: designSystemKeys.list, queryFn: ({ signal }) => readDesignSystems(signal) })
}

/** Reads the decks that a setup can start from (UC-010.A11, FR-097.h). */
export function useDeckStarts() {
  return useQuery({ queryKey: designSystemKeys.decks, queryFn: ({ signal }) => readDeckStarts(signal) })
}

/** Reads the design systems that ChatScreen loaded. */
export function useDesignSystemList(): readonly DesignSystemView[] | undefined {
  return useContext(DesignSystemsContext)
}

/** Deletes a custom design system and puts the returned list into the cache. */
export function useDeleteDesignSystem() {
  const client = useQueryClient()
  return useMutation({
    mutationFn: (input: { readonly id: string; readonly expectedVersion: number }) =>
      deleteDesignSystem(input.id, input.expectedVersion),
    onSuccess: list => client.setQueryData(designSystemKeys.list, list),
  })
}

/** Reads a reading of brand rules, again every 750 ms while it runs. */
export function useDesignSystemProposal(requestId: string | undefined) {
  return useQuery({
    queryKey: designSystemKeys.proposal(requestId ?? ''),
    queryFn: ({ signal }) => readDesignSystemProposal(requestId ?? '', signal),
    enabled: requestId !== undefined,
    refetchInterval: query => (query.state.data?.status === 'reading' ? 750 : false),
  })
}

/** Starts a reading of brand rules and puts the first view into the cache. */
export function useStartDesignSystemProposal() {
  const client = useQueryClient()
  return useMutation({
    mutationFn: (body: DesignSystemProposalStart) => startDesignSystemProposal(body),
    onSuccess: view => client.setQueryData(designSystemKeys.proposal(view.requestId), view),
  })
}

/** Saves a proposal and puts the returned list into the cache. */
export function useSaveDesignSystem() {
  const client = useQueryClient()
  return useMutation({
    mutationFn: (body: DesignSystemSaveBody) => saveDesignSystem(body),
    onSuccess: result => client.setQueryData(designSystemKeys.list, result.list),
  })
}

/** The ID of the design system that has the name of a refused save, else `undefined`. */
export function nameTakenBy(error: unknown): string | undefined {
  if (!(error instanceof ApiClientError) || error.code !== 'DESIGN_SYSTEM_NAME_TAKEN') return undefined
  const id = error.detail.designSystemId
  return typeof id === 'string' ? id : undefined
}

/** Stops a reading of brand rules. */
/** Takes away a logo or a font of a proposal, and puts the view that the Host gives back into the cache. */
export function useRemoveProposalAsset(requestId: string) {
  const queryClient = useQueryClient()
  return useMutation({
    mutationFn: (assetId: string) => removeProposalAsset(requestId, assetId),
    onSuccess: view => queryClient.setQueryData(designSystemKeys.proposal(requestId), view),
  })
}

export function useRemoveProposalFrame(requestId: string) {
  const queryClient = useQueryClient()
  return useMutation({
    mutationFn: () => removeProposalFrame(requestId),
    onSuccess: view => queryClient.setQueryData(designSystemKeys.proposal(requestId), view),
  })
}

/** Takes away the slide layout of a proposal. Only the proposal changes (FR-096.h). */
export function useRemoveProposalSlideLayout(requestId: string) {
  const queryClient = useQueryClient()
  return useMutation({
    mutationFn: () => removeProposalSlideLayout(requestId),
    onSuccess: view => queryClient.setQueryData(designSystemKeys.proposal(requestId), view),
  })
}

export function useStopDesignSystemProposal() {
  return useMutation({ mutationFn: (requestId: string) => stopDesignSystemProposal(requestId) })
}

/** The client error code of a failed reading. A code that the Browser does not know gives `HOST_REQUEST_FAILED`. */
export function proposalError(code: string | null): ClientErrorCode {
  return CLIENT_ERROR_CODES.find(item => item === code) ?? 'HOST_REQUEST_FAILED'
}

/**
 * The model that reads the brand rules at first: the model of the chat behind the dialog when a provider still has
 * it, else the first model of the first provider that has a model.
 */
export function readerSelection(
  settings: Pick<WebSettings, 'providers'> | undefined,
  chats: readonly WebSession[] | undefined,
  background: string,
): ModelSelection | undefined {
  const providers = settings?.providers ?? []
  const chatId = /^\/chats\/([^/]+)/.exec(background)?.[1]
  const selection = chats?.find(chat => chat.sessionId === chatId)?.selection
  if (
    selection &&
    providers.some(provider => provider.id === selection.provider && provider.models.includes(selection.model))
  )
    return selection
  const first = providers.find(provider => provider.models.length > 0)
  const model = first?.models[0]
  return first && model !== undefined ? { provider: first.id, model } : undefined
}

/** Gives the name of a design system: from the list, else from the built-in names, else the ID. */
export function designSystemName(id: string, list: readonly DesignSystemView[] | undefined): string {
  return list?.find(item => item.id === id)?.name ?? deckText.brief.designSystemNames[id] ?? id
}

/** The error code that the Host answered with, or `undefined` when no answer came, as with a lost connection. */
export function hostAnswer(error: unknown): ClientErrorCode | undefined {
  return error instanceof ApiClientError ? error.code : undefined
}

/** The error code of a failed read or delete of the design systems. */
export function designSystemsError(error: unknown) {
  return hostAnswer(error) ?? 'HOST_REQUEST_FAILED'
}

/** Sends a change of the design system of a deck, and tells while the change runs. */
export function useDeckDesignChange() {
  const [running, setRunning] = useState(false)
  const change = useCallback(async (sessionId: string, body: DesignChangeRequest) => {
    setRunning(true)
    try {
      return await changeDeckDesignSystem(sessionId, body)
    } finally {
      setRunning(false)
    }
  }, [])
  return { running, change }
}

const BRAND_FILE_LIMIT = 10
const BRAND_FILE_MAX_BYTES = 20 * 1024 * 1024

export interface BrandFileRow {
  readonly key: string
  readonly name: string
  readonly byteSize: number
  readonly state: 'uploading' | 'ready' | 'rejected' | 'failed'
  readonly code: string | null
  readonly fileId: string | null
  readonly read: boolean
  readonly kind: BrandFileKind | null
  readonly use: BrandFileUse | null
  readonly useSource: 'words' | 'file' | null
  readonly actionError?: ClientErrorCode | null
}

export interface BrandFiles {
  readonly rows: readonly BrandFileRow[]
  readonly uploading: boolean
  readonly readable: boolean
  add(files: readonly File[]): void
  remove(key: string): void
  setUse(key: string, use: BrandFileUse | null): void
  discard(): void
}

/**
 * The brand files of one setup. A file over 20 MiB and an 11th file fail here, before a request. The uploads of one
 * `add` run one after the other, so the Host lists the files in the order of the user.
 */
export function useBrandFiles(setupId: string): BrandFiles {
  const [rows, setRows] = useState<readonly BrandFileRow[]>([])
  const current = useRef<readonly BrandFileRow[]>([])
  const queue = useRef<Promise<void>>(Promise.resolve())
  const counter = useRef(0)
  const uploaded = useRef(false)
  const generation = useRef(0)
  const [pending, setPending] = useState(0)

  const commit = useCallback((next: readonly BrandFileRow[]) => {
    current.current = next
    setRows(next)
  }, [])
  const patch = useCallback(
    (key: string, change: Partial<BrandFileRow>) =>
      commit(current.current.map(row => (row.key === key ? { ...row, ...change } : row))),
    [commit],
  )

  /**
   * Runs one change of the files after the changes before it. `uploading` stays true until the change takes effect.
   * A `discard` after the change stops it before it starts, so it cannot add a file to a cleared setup.
   */
  const enqueue = useCallback((job: () => Promise<void>) => {
    const from = generation.current
    setPending(count => count + 1)
    queue.current = queue.current
      .then(() => (generation.current === from ? job() : undefined))
      .finally(() => setPending(count => count - 1))
  }, [])

  /** The file ID of a row when a queued change starts. An earlier change can remove the row. */
  const fileOf = useCallback(
    (key: string, ready: boolean) =>
      current.current.find(item => item.key === key && (ready ? item.state === 'ready' : item.state !== 'uploading'))
        ?.fileId ?? null,
    [],
  )

  /** Copies the uses of a Host list to the ready rows with the same file ID. It never adds a row. */
  const apply = useCallback(
    (list: BrandFileList) => {
      const views = new Map(list.files.map(file => [file.fileId, file]))
      commit(
        current.current.map(item => {
          const view = item.state === 'ready' && item.fileId !== null ? views.get(item.fileId) : undefined
          return view ? { ...item, use: view.use, useSource: view.useSource ?? null, actionError: null } : item
        }),
      )
    },
    [commit],
  )

  const add = useCallback(
    (files: readonly File[]) => {
      let used = current.current.filter(row => row.state !== 'failed').length
      const fresh: BrandFileRow[] = []
      const jobs: { readonly key: string; readonly file: File }[] = []
      for (const file of files) {
        counter.current += 1
        const key = `file-${counter.current}`
        const row = {
          key,
          name: file.name,
          byteSize: file.size,
          code: null,
          fileId: null,
          read: false,
          kind: null,
          use: null,
          useSource: null,
        }
        if (used >= BRAND_FILE_LIMIT) fresh.push({ ...row, state: 'failed', code: 'BRAND_FILE_COUNT_EXCEEDED' })
        else if (file.size > BRAND_FILE_MAX_BYTES) fresh.push({ ...row, state: 'failed', code: 'ATTACHMENT_TOO_LARGE' })
        else {
          used += 1
          fresh.push({ ...row, state: 'uploading' })
          jobs.push({ key, file })
        }
      }
      commit([...current.current, ...fresh])
      for (const job of jobs)
        enqueue(async () => {
          let view: Awaited<ReturnType<typeof uploadBrandFile>>
          try {
            view = await uploadBrandFile(setupId, job.file)
          } catch (error) {
            patch(job.key, { state: 'failed', code: designSystemsError(error) })
            return
          }
          uploaded.current = true
          patch(job.key, {
            state: view.state,
            code: view.rejectionCode,
            fileId: view.fileId,
            read: view.read,
            kind: view.kind,
            use: view.use,
            useSource: view.useSource ?? null,
          })
          // A second ready file of the same kind can change the automatic use of the files before it.
          const kind = view.kind
          const shared =
            view.state === 'ready' &&
            (kind === 'image' || kind === 'font') &&
            current.current.some(row => row.key !== job.key && row.state === 'ready' && row.kind === kind)
          if (!shared) return
          try {
            apply(await readBrandFiles(setupId))
          } catch (error) {
            patch(job.key, { actionError: designSystemsError(error) })
          }
        })
    },
    [apply, commit, enqueue, patch, setupId],
  )

  const remove = useCallback(
    (key: string) => {
      const row = current.current.find(item => item.key === key)
      if (!row || row.state === 'uploading') return
      const drop = () => commit(current.current.filter(item => item.key !== key))
      if (row.fileId === null) {
        drop()
        return
      }
      enqueue(async () => {
        const fileId = fileOf(key, false)
        if (fileId === null) return
        try {
          const list = await removeBrandFile(setupId, fileId)
          drop()
          apply(list)
        } catch (error) {
          patch(key, { actionError: designSystemsError(error) })
        }
      })
    },
    [apply, commit, enqueue, fileOf, patch, setupId],
  )

  const setUse = useCallback(
    (key: string, use: BrandFileUse | null) => {
      if (fileOf(key, true) === null) return
      enqueue(async () => {
        const fileId = fileOf(key, true)
        if (fileId === null) return
        try {
          apply(await setBrandFileUse(setupId, fileId, use))
        } catch (error) {
          patch(key, { actionError: designSystemsError(error) })
        }
      })
    },
    [apply, enqueue, fileOf, patch, setupId],
  )

  /** Clears the setup after the change that runs now. The changes that wait do not run. */
  const discard = useCallback(() => {
    generation.current += 1
    queue.current = queue.current.then(() =>
      uploaded.current
        ? clearBrandFiles(setupId).then(
            () => {},
            () => {},
          )
        : undefined,
    )
  }, [setupId])

  const uploading = pending > 0 || rows.some(row => row.state === 'uploading')
  const readable = rows.some(row => row.state === 'ready' && row.read)

  return useMemo(
    () => ({
      rows,
      uploading,
      readable,
      add,
      remove,
      setUse,
      discard,
    }),
    [add, discard, readable, remove, rows, setUse, uploading],
  )
}

export function useDesignReport(id: string, version: number, enabled = true) {
  return useQuery({
    queryKey: designSystemKeys.report(id, version),
    queryFn: ({ signal }) => readDesignReport(id, signal),
    enabled,
  })
}

export function useRemovePreference(requestId: string) {
  const client = useQueryClient()
  return useMutation({
    mutationFn: (layout: string) => removeProposalPreference(requestId, layout),
    onSuccess: view => client.setQueryData(designSystemKeys.proposal(requestId), view),
  })
}

export function useEditProposal(requestId: string) {
  const client = useQueryClient()
  return useMutation({
    mutationFn: (patch: DesignReviewPatch) => editProposal(requestId, patch),
    onSuccess: view => client.setQueryData(designSystemKeys.proposal(requestId), view),
  })
}
