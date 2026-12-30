import type { AgentRequest, QueueListResponse, QueuedRequestView, RequestSnapshot } from '@deckagent/host-contracts'
import { useMutation, useQuery, useQueryClient } from '@tanstack/react-query'
import {
  enqueueRequest,
  listQueue,
  removeQueuedRequest,
  reorderQueue,
  requestsKeys,
  sendQueuedNow,
  updateQueuedRequest,
} from '../api/requests.ts'

export { maxQueuedRequests } from '../api/requests.ts'

export interface RunQueueOptions {
  readonly enabled?: boolean
  /** Called after the Host starts a queued turn immediately. */
  readonly onSendNow?: (snapshot: RequestSnapshot) => void
}

export interface RunQueue {
  readonly items: readonly QueuedRequestView[]
  readonly isLoading: boolean
  readonly isError: boolean
  readonly pending: boolean
  readonly enqueue: (request: AgentRequest) => Promise<QueuedRequestView>
  readonly update: (requestId: string, input: string) => Promise<QueuedRequestView>
  readonly reorder: (requestIds: readonly string[]) => Promise<QueueListResponse>
  readonly remove: (requestId: string) => Promise<{ readonly deleted: true; readonly requestId: string }>
  readonly sendNow: (requestId: string) => Promise<RequestSnapshot>
}

function missingSession(): Promise<never> {
  return Promise.reject(new Error('SESSION_NOT_FOUND'))
}

/** Reads the queue of one chat and owns its enqueue, edit, reorder, remove and Send now mutations. */
export function useRunQueue(sessionId: string | undefined, options: RunQueueOptions = {}): RunQueue {
  const queryClient = useQueryClient()
  const enabled = options.enabled ?? true
  const sessionKey = sessionId ?? ''
  const queueKey = requestsKeys.queue(sessionKey)
  const query = useQuery({
    queryKey: queueKey,
    queryFn: () => {
      if (sessionId === undefined) return Promise.resolve<QueueListResponse>({ sessionId: '', items: [] })
      return listQueue(sessionId)
    },
    enabled: sessionId !== undefined && enabled,
    retry: false,
  })
  const invalidate = async (): Promise<void> => {
    if (sessionId === undefined) return
    await queryClient.invalidateQueries({ queryKey: requestsKeys.queue(sessionId) })
  }
  const enqueueMutation = useMutation({
    mutationFn: (request: AgentRequest) =>
      sessionId === undefined ? missingSession() : enqueueRequest(sessionId, request),
    onSuccess: invalidate,
  })
  const updateMutation = useMutation({
    mutationFn: (input: { readonly requestId: string; readonly value: string }) =>
      sessionId === undefined ? missingSession() : updateQueuedRequest(sessionId, input.requestId, input.value),
    onSuccess: invalidate,
  })
  const reorderMutation = useMutation({
    mutationFn: (requestIds: readonly string[]) =>
      sessionId === undefined ? missingSession() : reorderQueue(sessionId, requestIds),
    onSuccess: invalidate,
  })
  const removeMutation = useMutation({
    mutationFn: (requestId: string) =>
      sessionId === undefined ? missingSession() : removeQueuedRequest(sessionId, requestId),
    onSuccess: invalidate,
  })
  const sendNowMutation = useMutation({
    mutationFn: (requestId: string) =>
      sessionId === undefined ? missingSession() : sendQueuedNow(sessionId, requestId),
    onSuccess: async snapshot => {
      await invalidate()
      options.onSendNow?.(snapshot)
    },
  })

  return {
    items: query.data?.items ?? [],
    isLoading: query.isLoading,
    isError: query.isError,
    pending:
      enqueueMutation.isPending ||
      updateMutation.isPending ||
      reorderMutation.isPending ||
      removeMutation.isPending ||
      sendNowMutation.isPending,
    enqueue: enqueueMutation.mutateAsync,
    update: (requestId, input) => updateMutation.mutateAsync({ requestId, value: input }),
    reorder: reorderMutation.mutateAsync,
    remove: removeMutation.mutateAsync,
    sendNow: sendNowMutation.mutateAsync,
  }
}
