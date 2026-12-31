import type { ApprovalOperation, ComposerMode, PermissionMode, SessionGrantView } from '@deckagent/host-contracts'
import { permissionModes } from '@deckagent/host-contracts'
import { Lock, ShieldCheck } from 'lucide-react'
import { useEffect, useRef, useState } from 'react'
import { usePatchChat, useRevokeSessionGrant, useSessionGrants } from '../hooks/use-chats.ts'
import { useRevokeWorkspaceGrant, useWorkspaceGrants } from '../hooks/use-workspaces.ts'
import { permissionModeText as text } from '../text.ts'
import { Button } from './ui/button.tsx'

interface GrantRowProps {
  readonly operation: ApprovalOperation
  readonly scopeKey: string
  readonly busy: boolean
  readonly onRevoke: () => void
}

function GrantRow(props: GrantRowProps) {
  return (
    <li className="flex min-w-0 items-center justify-between gap-2 rounded-lg bg-muted px-2 py-1">
      <span
        className="min-w-0 truncate font-mono text-xs text-foreground"
        title={`${props.operation} ${props.scopeKey}`}
      >
        {props.operation} · {props.scopeKey}
      </span>
      <Button type="button" variant="ghost" size="compact" disabled={props.busy} onClick={props.onRevoke}>
        {text.revoke}
      </Button>
    </li>
  )
}

function GrantList(props: {
  readonly title: string
  readonly grants: readonly SessionGrantView[] | undefined
  readonly loading: boolean
  readonly busy: boolean
  readonly onRevoke: (grantId: string) => void
}) {
  return (
    <section className="grid gap-1.5" aria-label={props.title}>
      <h3 className="m-0 text-xs font-semibold text-muted-foreground">{props.title}</h3>
      {props.loading ? (
        <p className="m-0 text-xs text-muted-foreground" role="status">
          {text.loadingGrants}
        </p>
      ) : !props.grants || props.grants.length === 0 ? (
        <p className="m-0 text-xs text-muted-foreground">{text.noGrants}</p>
      ) : (
        <ul className="m-0 grid list-none gap-1 p-0">
          {props.grants.map(grant => (
            <GrantRow
              key={grant.id}
              operation={grant.operation}
              scopeKey={grant.scopeKey}
              busy={props.busy}
              onRevoke={() => props.onRevoke(grant.id)}
            />
          ))}
        </ul>
      )}
    </section>
  )
}

/**
 * The permission mode of the open chat, the Plan read-only badge and the compact Grants popover with one-click
 * revocation of the saved chat and workspace grants.
 */
export function PermissionModeControl(props: {
  readonly sessionId?: string | undefined
  readonly workspaceId?: string | undefined
  readonly mode: ComposerMode
  readonly permissionMode: PermissionMode
  readonly busy?: boolean
  readonly onPermissionModeChange?: ((mode: PermissionMode) => Promise<void> | void) | undefined
}) {
  const [pending, setPending] = useState<{
    readonly from: PermissionMode
    readonly value: PermissionMode
  }>()
  const [saveFailed, setSaveFailed] = useState(false)
  const [grantsOpen, setGrantsOpen] = useState(false)
  const popoverRef = useRef<HTMLDivElement>(null)
  const patchChat = usePatchChat()
  const sessionGrants = useSessionGrants(props.sessionId ?? '', grantsOpen && !!props.sessionId)
  const workspaceGrants = useWorkspaceGrants(props.workspaceId ?? '', grantsOpen && !!props.workspaceId)
  const revokeSession = useRevokeSessionGrant()
  const revokeWorkspace = useRevokeWorkspaceGrant()
  const selected = pending && pending.from === props.permissionMode ? pending.value : props.permissionMode

  useEffect(() => {
    if (!grantsOpen) return
    const onKey = (event: KeyboardEvent) => {
      if (event.key === 'Escape') setGrantsOpen(false)
    }
    const onPointer = (event: PointerEvent) => {
      const target = event.target
      if (target instanceof Node && !popoverRef.current?.contains(target)) setGrantsOpen(false)
    }
    document.addEventListener('keydown', onKey)
    document.addEventListener('pointerdown', onPointer)
    return () => {
      document.removeEventListener('keydown', onKey)
      document.removeEventListener('pointerdown', onPointer)
    }
  }, [grantsOpen])

  async function changeMode(next: PermissionMode) {
    if (next === selected || props.busy) return
    setPending({ from: props.permissionMode, value: next })
    setSaveFailed(false)
    try {
      if (props.onPermissionModeChange) await props.onPermissionModeChange(next)
      else if (props.sessionId)
        await patchChat.mutateAsync({ sessionId: props.sessionId, patch: { permissionMode: next } })
    } catch {
      setPending(undefined)
      setSaveFailed(true)
    }
  }

  return (
    <div className="flex flex-wrap items-center gap-2">
      {props.mode === 'plan' && (
        <span
          role="status"
          data-plan-read-only=""
          title={text.planHint}
          className="inline-flex items-center gap-1 rounded-full border border-border bg-muted px-2 py-0.5 text-xs font-medium text-foreground"
        >
          <Lock size={12} strokeWidth={1.75} aria-hidden className="shrink-0" />
          <span>{text.planBadge}</span>
        </span>
      )}
      <label className="inline-flex items-center gap-1.5 text-xs text-muted-foreground">
        <span>{text.label}</span>
        <select
          aria-label={text.label}
          className="h-7 rounded-sm border border-border bg-card px-1.5 text-xs text-foreground"
          value={selected}
          disabled={props.busy || !props.sessionId}
          title={text.modes[selected].hint}
          onChange={event => {
            const next = permissionModes.find(item => item === event.target.value)
            if (next) void changeMode(next)
          }}
        >
          {permissionModes.map(mode => (
            <option key={mode} value={mode}>
              {text.short[mode] ?? text.modes[mode].label}
            </option>
          ))}
        </select>
      </label>
      {(props.sessionId || props.workspaceId) && (
        <div ref={popoverRef} className="relative">
          <Button
            type="button"
            variant="ghost"
            size="compact"
            aria-haspopup="dialog"
            aria-expanded={grantsOpen}
            onClick={() => setGrantsOpen(open => !open)}
          >
            <ShieldCheck size={13} strokeWidth={1.75} aria-hidden />
            {text.grants}
          </Button>
          {grantsOpen && (
            <div
              role="dialog"
              aria-label={text.grants}
              className="absolute top-full right-0 z-50 mt-1 grid w-80 max-w-[calc(100vw-32px)] gap-3 rounded-xl border border-edge bg-card p-2.5 text-sm text-foreground shadow-pop"
            >
              {props.sessionId ? (
                <GrantList
                  title={text.chatGrants}
                  grants={sessionGrants.data?.grants}
                  loading={sessionGrants.isPending}
                  busy={revokeSession.isPending}
                  onRevoke={grantId => props.sessionId && revokeSession.mutate({ sessionId: props.sessionId, grantId })}
                />
              ) : (
                <section className="grid gap-1.5" aria-label={text.chatGrants}>
                  <h3 className="m-0 text-xs font-semibold text-muted-foreground">{text.chatGrants}</h3>
                  <p className="m-0 text-xs text-muted-foreground">{text.noGrants}</p>
                </section>
              )}
              {props.workspaceId && (
                <GrantList
                  title={text.workspaceGrants}
                  grants={workspaceGrants.data?.grants}
                  loading={workspaceGrants.isPending}
                  busy={revokeWorkspace.isPending}
                  onRevoke={grantId =>
                    props.workspaceId && revokeWorkspace.mutate({ workspaceId: props.workspaceId, grantId })
                  }
                />
              )}
            </div>
          )}
        </div>
      )}
      {saveFailed && (
        <span role="alert" className="text-xs text-destructive">
          {text.saveFailed}
        </span>
      )}
    </div>
  )
}
