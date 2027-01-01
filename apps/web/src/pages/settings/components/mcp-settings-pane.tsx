import type {
  McpAuthMode,
  McpOAuthStatus,
  McpServerSaveBody,
  McpServerView,
  McpTemplate,
  McpTemplateField,
  McpTestResponse,
  McpTransport,
} from '@deckagent/host-contracts'
import { mcpAuthModes, mcpTransports } from '@deckagent/host-contracts'
import { Check, CircleAlert, Plus, X } from 'lucide-react'
import { useEffect, useLayoutEffect, useState } from 'react'
import { Button } from '../../../components/ui/button.tsx'
import { useConfirmDialog } from '../../../contexts/confirm-dialog-context.tsx'
import {
  useCompleteMcpOAuth,
  useDisconnectMcpOAuth,
  useMcpServers,
  useMcpTemplates,
  useRemoveMcpServer,
  useSaveMcpServer,
  useStartMcpOAuth,
  useTestMcpServer,
} from '../../../hooks/use-mcp.ts'
import { settingsError } from '../../../hooks/use-settings.ts'
import { errorText, mcpSettingsText as text } from '../../../text.ts'
import { KeyMark } from './provider-form.tsx'
import type { KeyState } from './provider-form.tsx'

const defaultTimeoutSeconds = 60
const minTimeoutSeconds = 5
const maxTimeoutSeconds = 300
const serverIdPattern = /^[a-z0-9][a-z0-9_-]{0,63}$/i
let rowSequence = 0

function nextRowId(): number {
  rowSequence += 1
  return rowSequence
}

interface KeyValueRow {
  readonly id: number
  readonly key: string
  readonly value: string
  readonly secret: boolean
  readonly saved: boolean
  readonly placeholder?: string
}

function oauthMarkState(status: McpOAuthStatus): KeyState {
  if (status === 'connected') return 'ok'
  if (status === 'expired' || status === 'error') return 'bad'
  return 'none'
}

function oauthBadge(status: McpOAuthStatus): string {
  return text.oauthBadges[status] ?? text.oauthStatuses[status] ?? status
}

function errorForCode(code: string | undefined): string | undefined {
  if (!code) return undefined
  return Object.entries(errorText).find(([key]) => key === code)?.[1]
}

/** The OAuth state of one server as a drawn mark with its label beside it. */
function OAuthStatus(props: { readonly status: McpOAuthStatus }) {
  return (
    <span
      className="inline-flex min-w-0 items-center gap-1.5 text-xs text-muted-foreground"
      data-oauth-status={props.status}
    >
      <KeyMark state={oauthMarkState(props.status)} />
      <span className="truncate">{oauthBadge(props.status)}</span>
    </span>
  )
}

function initialRows(
  fields: readonly McpTemplateField[] | undefined,
  keys: readonly string[] | undefined,
  secretKeys: readonly string[] | undefined,
  makeId: () => number,
): readonly KeyValueRow[] {
  if (fields && fields.length > 0) {
    return fields.map(field => ({
      id: makeId(),
      key: field.key,
      value: '',
      secret: field.secret,
      saved: false,
      ...(field.placeholder === undefined ? {} : { placeholder: field.placeholder }),
    }))
  }
  const rows: KeyValueRow[] = []
  for (const key of secretKeys ?? []) {
    rows.push({ id: makeId(), key, value: '', secret: true, saved: true, placeholder: text.savedSecretPlaceholder })
  }
  for (const key of keys ?? []) {
    if (rows.some(row => row.key === key)) continue
    rows.push({ id: makeId(), key, value: '', secret: false, saved: true, placeholder: text.savedSecretPlaceholder })
  }
  return rows
}

function enabledSaveBody(server: McpServerView, enabled: boolean, expectedVersion: number): McpServerSaveBody {
  const base = {
    label: server.label,
    enabled,
    timeoutMs: server.timeoutMs,
    expectedVersion,
  }
  if (server.transport === 'stdio') {
    return {
      ...base,
      transport: 'stdio',
      command: server.command ?? '',
      ...(server.args === undefined ? {} : { args: server.args }),
    }
  }
  return {
    ...base,
    transport: server.transport,
    url: server.url ?? '',
    authMode: server.authMode,
  }
}

function collectRows(rows: readonly KeyValueRow[]): {
  readonly values: Readonly<Record<string, string>> | undefined
  readonly secretKeys: readonly string[]
} {
  const values: Record<string, string> = {}
  const secretKeys: string[] = []
  for (const row of rows) {
    const key = row.key.trim()
    if (!key) continue
    if (row.secret) secretKeys.push(key)
    if (row.value.length > 0 || (row.saved && !row.secret)) values[key] = row.value
  }
  return {
    values: Object.keys(values).length > 0 ? values : undefined,
    secretKeys,
  }
}

function timeoutText(server: McpServerView | undefined): string {
  if (!server) return String(defaultTimeoutSeconds)
  const seconds = server.timeoutMs / 1000
  return Number.isInteger(seconds) ? String(seconds) : String(seconds)
}

/**
 * One MCP server configuration: the transport fields, the secret-masked environment or headers, OAuth sign-in,
 * Test & List Tools and Delete.
 */
function McpServerForm(props: {
  readonly server: McpServerView | undefined
  readonly template: McpTemplate | undefined
  readonly version: number
  readonly onSaved: (id: string) => void
  readonly onRemoved: () => void
  readonly onDirty: (dirty: boolean) => void
  readonly onBusy: (busy: boolean) => void
}) {
  const { server, template, onBusy, onDirty } = props
  const [id, setId] = useState(server?.id ?? template?.id ?? '')
  const [label, setLabel] = useState(server?.label ?? template?.label ?? '')
  const [transport, setTransport] = useState<McpTransport>(server?.transport ?? template?.transport ?? 'http')
  const [enabled, setEnabled] = useState(server?.enabled ?? true)
  const [timeoutSeconds, setTimeoutSeconds] = useState(timeoutText(server))
  const [command, setCommand] = useState(server?.command ?? template?.command ?? '')
  const [argsText, setArgsText] = useState((server?.args ?? template?.args ?? []).join('\n'))
  const [url, setUrl] = useState(server?.url ?? template?.url ?? '')
  const [authMode, setAuthMode] = useState<McpAuthMode>(server?.authMode ?? template?.authMode ?? 'none')
  const [envRows, setEnvRows] = useState<readonly KeyValueRow[]>(() =>
    server?.transport === 'stdio'
      ? initialRows(undefined, server.envKeys, server.secretEnvKeys, nextRowId)
      : initialRows(template?.transport === 'stdio' ? template.envFields : undefined, undefined, undefined, nextRowId),
  )
  const [headerRows, setHeaderRows] = useState<readonly KeyValueRow[]>(() =>
    server && server.transport !== 'stdio'
      ? initialRows(undefined, server.headerKeys, server.secretHeaderKeys, nextRowId)
      : initialRows(
          template && template.transport !== 'stdio' ? template.headerFields : undefined,
          undefined,
          undefined,
          nextRowId,
        ),
  )
  const [dirty, setDirty] = useState(false)
  const [saving, setSaving] = useState(false)
  const [feedback, setFeedback] = useState('')
  const [failed, setFailed] = useState(false)
  const [testPending, setTestPending] = useState(false)
  const [testResult, setTestResult] = useState<McpTestResponse | undefined>()
  const [testError, setTestError] = useState('')
  const [oauthState, setOAuthState] = useState('')
  const [oauthCode, setOAuthCode] = useState('')
  const [manualOpen, setManualOpen] = useState(false)
  const [oauthPending, setOAuthPending] = useState(false)
  const { confirm } = useConfirmDialog()
  const save = useSaveMcpServer()
  const remove = useRemoveMcpServer()
  const test = useTestMcpServer()
  const startOAuth = useStartMcpOAuth()
  const completeOAuth = useCompleteMcpOAuth()
  const disconnectOAuth = useDisconnectMcpOAuth()

  useEffect(() => {
    onBusy(saving || remove.isPending || testPending || oauthPending)
    return () => onBusy(false)
  }, [onBusy, saving, remove.isPending, testPending, oauthPending])

  useLayoutEffect(() => {
    onDirty(dirty)
  }, [dirty, onDirty])

  const markDirty = () => {
    if (!dirty) setDirty(true)
    setFeedback('')
    setFailed(false)
  }

  const setRow = (
    setter: (next: readonly KeyValueRow[]) => void,
    rows: readonly KeyValueRow[],
    index: number,
    patch: Partial<KeyValueRow>,
  ) => {
    markDirty()
    setter(rows.map((row, rowIndex) => (rowIndex === index ? { ...row, ...patch } : row)))
  }

  const addRow = (setter: (next: readonly KeyValueRow[]) => void, rows: readonly KeyValueRow[]) => {
    markDirty()
    setter([...rows, { id: nextRowId(), key: '', value: '', secret: false, saved: false }])
  }

  const removeRow = (setter: (next: readonly KeyValueRow[]) => void, rows: readonly KeyValueRow[], index: number) => {
    markDirty()
    setter(rows.filter((_, rowIndex) => rowIndex !== index))
  }

  function buildBody(expectedVersion: number): McpServerSaveBody | undefined {
    const trimmedLabel = label.trim()
    if (!trimmedLabel) return undefined
    const seconds = Number(timeoutSeconds)
    if (!Number.isFinite(seconds) || seconds < minTimeoutSeconds || seconds > maxTimeoutSeconds) return undefined
    const timeoutMs = Math.round(seconds * 1000)
    const templateId = server?.templateId ?? template?.id
    const base = {
      label: trimmedLabel,
      ...(templateId === undefined ? {} : { templateId }),
      enabled,
      timeoutMs,
      expectedVersion,
    }
    if (transport === 'stdio') {
      const trimmedCommand = command.trim()
      if (!trimmedCommand) return undefined
      const args = argsText
        .split(/\r?\n/)
        .map(line => line.trim())
        .filter(Boolean)
      const env = collectRows(envRows)
      return {
        ...base,
        transport: 'stdio',
        command: trimmedCommand,
        ...(args.length > 0 ? { args } : {}),
        ...(env.values === undefined ? {} : { env: env.values }),
        ...(env.secretKeys.length > 0 ? { secretEnvKeys: env.secretKeys } : {}),
      }
    }
    const trimmedUrl = url.trim()
    if (!trimmedUrl) return undefined
    const headers = collectRows(headerRows)
    return {
      ...base,
      transport,
      url: trimmedUrl,
      authMode,
      ...(headers.values === undefined ? {} : { headers: headers.values }),
      ...(headers.secretKeys.length > 0 ? { secretHeaderKeys: headers.secretKeys } : {}),
    }
  }

  async function saveServer() {
    if (saving || remove.isPending) return
    const trimmedId = id.trim()
    const body = buildBody(props.version)
    if (!body || !serverIdPattern.test(trimmedId)) {
      setFailed(true)
      setFeedback(
        !serverIdPattern.test(trimmedId) || !label.trim()
          ? text.savedFailed
          : Number(timeoutSeconds) < minTimeoutSeconds || Number(timeoutSeconds) > maxTimeoutSeconds
            ? text.invalidTimeout
            : text.savedFailed,
      )
      return
    }
    setSaving(true)
    setFeedback('')
    setFailed(false)
    try {
      await save.mutateAsync({ id: trimmedId, body })
      setDirty(false)
      setFeedback(text.saved)
      props.onSaved(trimmedId)
    } catch (error) {
      setFailed(true)
      setFeedback(`${text.savedFailed} ${errorText[settingsError(error)]}`)
    } finally {
      setSaving(false)
    }
  }

  async function removeServer() {
    if (!server || remove.isPending) return
    const ok = await confirm({
      title: text.removeConfirmTitle,
      description: text.removeConfirmDescription,
      confirmLabel: text.removeConfirmLabel,
      destructive: true,
    })
    if (!ok) return
    setSaving(true)
    try {
      await remove.mutateAsync({ id: server.id, expectedVersion: props.version })
      props.onRemoved()
    } catch (error) {
      setFailed(true)
      setFeedback(errorText[settingsError(error)])
    } finally {
      setSaving(false)
    }
  }

  async function runTest() {
    if (!server || testPending) return
    setTestPending(true)
    setTestResult(undefined)
    setTestError('')
    try {
      const result = await test.mutateAsync(server.id)
      setTestResult(result)
    } catch (error) {
      setTestError(errorText[settingsError(error)])
    } finally {
      setTestPending(false)
    }
  }

  async function connectOAuth() {
    if (!server || oauthPending) return
    setOAuthPending(true)
    setFeedback('')
    setFailed(false)
    try {
      const started = await startOAuth.mutateAsync(server.id)
      try {
        window.open(started.authorizeUrl, '_blank', 'noopener,noreferrer')
      } catch {
        /* The code can still be pasted back from another browser tab. */
      }
      setOAuthState(started.state)
      setManualOpen(true)
    } catch (error) {
      setFailed(true)
      setFeedback(errorText[settingsError(error)] ?? text.connectFailed)
    } finally {
      setOAuthPending(false)
    }
  }

  async function completeOAuthSignIn() {
    if (!server || !oauthState || !oauthCode.trim() || oauthPending) return
    setOAuthPending(true)
    setFeedback('')
    setFailed(false)
    try {
      await completeOAuth.mutateAsync({ id: server.id, body: { code: oauthCode.trim(), state: oauthState } })
      setOAuthCode('')
      setManualOpen(false)
      setOAuthState('')
    } catch (error) {
      setFailed(true)
      setFeedback(errorText[settingsError(error)] ?? text.completeFailed)
    } finally {
      setOAuthPending(false)
    }
  }

  async function disconnectOAuthServer() {
    if (!server || oauthPending) return
    setOAuthPending(true)
    setFeedback('')
    setFailed(false)
    try {
      await disconnectOAuth.mutateAsync(server.id)
    } catch (error) {
      setFailed(true)
      setFeedback(errorText[settingsError(error)])
    } finally {
      setOAuthPending(false)
    }
  }

  const busy = saving || remove.isPending || testPending || oauthPending
  const remote = transport !== 'stdio'

  return (
    <form
      className="settings-form"
      aria-label={server ? server.label : label || text.heading}
      onSubmit={event => {
        event.preventDefault()
        void saveServer()
      }}
    >
      <fieldset disabled={busy}>
        <div className="settings-scroll">
          <div className="settings-content">
            <div className="settings-title">
              <h3>{server?.label ?? (label || text.heading)}</h3>
              {server && (
                <p className="settings-state">
                  <OAuthStatus status={server.oauthStatus} />
                </p>
              )}
            </div>
            <label className="settings-field">
              <span className="settings-label">{text.labels.serverId}</span>
              <input
                aria-label={text.labels.serverId}
                className="settings-mono"
                required
                maxLength={64}
                pattern="[A-Za-z0-9_-]+"
                readOnly={!!server}
                value={id}
                onChange={event => {
                  setId(event.target.value)
                  markDirty()
                }}
              />
            </label>
            <label className="settings-field">
              <span className="settings-label">{text.labels.name}</span>
              <input
                aria-label={text.labels.name}
                required
                maxLength={200}
                value={label}
                onChange={event => {
                  setLabel(event.target.value)
                  markDirty()
                }}
              />
            </label>
            <div className="settings-pair">
              <label className="settings-field">
                <span className="settings-label">{text.labels.transport}</span>
                <select
                  aria-label={text.labels.transport}
                  value={transport}
                  onChange={event => {
                    const next = mcpTransports.find(item => item === event.target.value)
                    if (!next) return
                    setTransport(next)
                    markDirty()
                  }}
                >
                  {mcpTransports.map(item => (
                    <option key={item} value={item}>
                      {text.transports[item] ?? item}
                    </option>
                  ))}
                </select>
              </label>
              <label className="settings-field">
                <span className="settings-label">{text.labels.timeoutSeconds}</span>
                <input
                  aria-label={text.labels.timeoutSeconds}
                  type="number"
                  min={minTimeoutSeconds}
                  max={maxTimeoutSeconds}
                  step={1}
                  required
                  value={timeoutSeconds}
                  onChange={event => {
                    setTimeoutSeconds(event.target.value)
                    markDirty()
                  }}
                />
              </label>
            </div>
            <p className="settings-help">{text.timeoutHint}</p>
            <label className="settings-check">
              <input
                type="checkbox"
                checked={enabled}
                onChange={event => {
                  setEnabled(event.target.checked)
                  markDirty()
                }}
              />
              <span>{text.labels.enabled}</span>
            </label>
            {remote ? (
              <>
                <label className="settings-field">
                  <span className="settings-label">{text.labels.url}</span>
                  <input
                    aria-label={text.labels.url}
                    className="settings-mono"
                    type="url"
                    required
                    maxLength={2048}
                    value={url}
                    onChange={event => {
                      setUrl(event.target.value)
                      markDirty()
                    }}
                  />
                </label>
                <label className="settings-field">
                  <span className="settings-label">{text.labels.authMode}</span>
                  <select
                    aria-label={text.labels.authMode}
                    value={authMode}
                    onChange={event => {
                      const next = mcpAuthModes.find(item => item === event.target.value)
                      if (!next) return
                      setAuthMode(next)
                      markDirty()
                    }}
                  >
                    {mcpAuthModes.map(item => (
                      <option key={item} value={item}>
                        {text.authModeLabels[item] ?? item}
                      </option>
                    ))}
                  </select>
                </label>
                <KeyValueSection
                  heading={text.labels.headers}
                  keyLabel="header"
                  rows={headerRows}
                  onAdd={() => addRow(setHeaderRows, headerRows)}
                  onRemove={index => removeRow(setHeaderRows, headerRows, index)}
                  onChange={(index, patch) => setRow(setHeaderRows, headerRows, index, patch)}
                />
              </>
            ) : (
              <>
                <label className="settings-field">
                  <span className="settings-label">{text.labels.command}</span>
                  <input
                    aria-label={text.labels.command}
                    className="settings-mono"
                    required
                    maxLength={1024}
                    value={command}
                    onChange={event => {
                      setCommand(event.target.value)
                      markDirty()
                    }}
                  />
                </label>
                <label className="settings-field">
                  <span className="settings-label">{text.labels.args}</span>
                  <textarea
                    aria-label={text.labels.args}
                    className="box-border min-h-20 w-full min-w-0 rounded-lg border border-border bg-card p-2 font-mono text-xs text-foreground"
                    rows={3}
                    value={argsText}
                    onChange={event => {
                      setArgsText(event.target.value)
                      markDirty()
                    }}
                  />
                  <span className="settings-help">{text.argsHelp}</span>
                </label>
                <KeyValueSection
                  heading={text.labels.env}
                  keyLabel="variable"
                  rows={envRows}
                  onAdd={() => addRow(setEnvRows, envRows)}
                  onRemove={index => removeRow(setEnvRows, envRows, index)}
                  onChange={(index, patch) => setRow(setEnvRows, envRows, index, patch)}
                />
              </>
            )}
            {remote && authMode === 'oauth' && (
              <section className="settings-field" aria-label={text.authModes.oauth}>
                <span className="settings-label">{text.authModes.oauth}</span>
                {server ? (
                  <>
                    <div className="flex flex-wrap items-center gap-2">
                      <OAuthStatus status={server.oauthStatus} />
                      {server.oauthStatus !== 'connected' && (
                        <Button
                          type="button"
                          variant="primary"
                          size="compact"
                          disabled={busy}
                          onClick={() => void connectOAuth()}
                        >
                          {text.actions.connect}
                        </Button>
                      )}
                      {(server.oauthStatus === 'connected' || server.oauthStatus === 'expired') && (
                        <Button
                          type="button"
                          variant="ghost"
                          size="compact"
                          disabled={busy}
                          onClick={() => void disconnectOAuthServer()}
                        >
                          {text.actions.disconnect}
                        </Button>
                      )}
                    </div>
                    {server.oauthStatus === 'disconnected' && <p className="settings-help">{text.oauthIntro}</p>}
                    {manualOpen && oauthState && (
                      <details
                        open={manualOpen}
                        className="settings-connection"
                        onToggle={event => setManualOpen(event.currentTarget.open)}
                      >
                        <summary>{text.manualCode}</summary>
                        <div className="settings-field">
                          <label className="settings-label" htmlFor="mcp-oauth-code">
                            {text.oauthCode}
                          </label>
                          <input
                            id="mcp-oauth-code"
                            aria-label={text.oauthCode}
                            autoComplete="off"
                            spellCheck={false}
                            value={oauthCode}
                            onChange={event => setOAuthCode(event.target.value)}
                          />
                          <Button
                            type="button"
                            variant="default"
                            size="compact"
                            disabled={busy || !oauthCode.trim()}
                            onClick={() => void completeOAuthSignIn()}
                          >
                            {text.actions.complete}
                          </Button>
                        </div>
                      </details>
                    )}
                  </>
                ) : (
                  <p className="settings-help">{text.oauthIntro}</p>
                )}
              </section>
            )}
            {testResult && (
              <section className="settings-field" aria-live="polite">
                {testResult.ok ? (
                  <p className="settings-help inline-flex items-center gap-1.5" role="status">
                    <Check size={14} strokeWidth={1.75} aria-hidden className="text-(--ok)" />
                    {text.testOk(testResult.latencyMs, testResult.tools.length)}
                  </p>
                ) : (
                  <p className="settings-error" role="alert">
                    <CircleAlert size={14} strokeWidth={1.75} aria-hidden />
                    <span>
                      {text.testFailed(
                        testResult.latencyMs,
                        (testResult.errorCode ? errorForCode(testResult.errorCode) : undefined) ??
                          testResult.detail ??
                          text.testFailedFallback,
                      )}
                    </span>
                  </p>
                )}
                {testResult.authRequired && <p className="settings-help">{text.authRequired}</p>}
                {testResult.tools.length > 0 && (
                  <ul
                    className="m-0 grid max-h-56 list-none gap-1.5 overflow-auto p-0"
                    aria-label={text.toolCount(testResult.tools.length)}
                  >
                    {testResult.tools.map(tool => (
                      <li key={tool.name} className="grid gap-0.5 rounded-md bg-muted p-2">
                        <span className="flex items-center gap-2">
                          <span className="font-mono text-xs text-foreground">{tool.name}</span>
                          {tool.readOnlyHint === true && (
                            <span className="rounded-full border border-border bg-card px-1.5 py-0.5 text-xs text-muted-foreground">
                              {text.readOnly}
                            </span>
                          )}
                        </span>
                        {tool.description && <span className="text-xs text-muted-foreground">{tool.description}</span>}
                      </li>
                    ))}
                  </ul>
                )}
              </section>
            )}
            {testError && (
              <p className="settings-error" role="alert">
                <CircleAlert size={14} strokeWidth={1.75} aria-hidden />
                {testError}
              </p>
            )}
          </div>
        </div>
        <footer className="settings-footer">
          {server && (
            <Button
              type="button"
              variant="destructive"
              size="compact"
              disabled={busy}
              onClick={() => void removeServer()}
            >
              {text.actions.remove}
            </Button>
          )}
          <Button
            type="button"
            variant="default"
            size="compact"
            disabled={!server || busy}
            title={server ? undefined : text.testNeedsSave}
            onClick={() => void runTest()}
          >
            {testPending ? text.actions.testing : text.actions.test}
          </Button>
          {feedback ? <p role={failed ? 'alert' : 'status'}>{feedback}</p> : <span className="settings-spacer" />}
          <Button type="submit" variant="primary" size="compact" disabled={busy}>
            {text.actions.save}
          </Button>
        </footer>
      </fieldset>
    </form>
  )
}

function KeyValueSection(props: {
  readonly heading: string
  readonly keyLabel: string
  readonly rows: readonly KeyValueRow[]
  readonly onAdd: () => void
  readonly onRemove: (index: number) => void
  readonly onChange: (index: number, patch: Partial<KeyValueRow>) => void
}) {
  return (
    <div className="settings-field">
      <div className="settings-label-row">
        <span className="settings-label">{props.heading}</span>
        <Button type="button" variant="ghost" size="compact" onClick={props.onAdd}>
          <Plus size={14} strokeWidth={1.75} aria-hidden />
          {text.actions.addRow}
        </Button>
      </div>
      {props.rows.length > 0 && (
        <ul className="m-0 grid list-none gap-2 p-0">
          {props.rows.map((row, index) => (
            <li key={row.id} className="grid gap-1.5 rounded-md bg-muted p-2">
              <div className="flex items-center gap-1.5">
                <input
                  aria-label={`${props.heading} ${props.keyLabel} ${index + 1}`}
                  className="settings-mono min-w-0 flex-1"
                  autoComplete="off"
                  spellCheck={false}
                  placeholder="KEY"
                  value={row.key}
                  onChange={event => props.onChange(index, { key: event.target.value })}
                />
                <input
                  aria-label={`${props.heading} value ${index + 1}`}
                  className="settings-mono min-w-0 flex-1"
                  type={row.secret ? 'password' : 'text'}
                  autoComplete="new-password"
                  spellCheck={false}
                  placeholder={row.saved ? text.savedSecretPlaceholder : (row.placeholder ?? 'value')}
                  value={row.value}
                  onChange={event => props.onChange(index, { value: event.target.value })}
                />
                <Button
                  type="button"
                  variant="ghost"
                  size="icon"
                  aria-label={text.actions.removeRow}
                  title={text.actions.removeRow}
                  onClick={() => props.onRemove(index)}
                >
                  <X size={14} strokeWidth={1.75} aria-hidden />
                </Button>
              </div>
              <label className="settings-check">
                <input
                  type="checkbox"
                  checked={row.secret}
                  onChange={event => props.onChange(index, { secret: event.target.checked })}
                />
                <span>{text.labels.secret}</span>
              </label>
            </li>
          ))}
        </ul>
      )}
    </div>
  )
}

/** The MCP servers section of Settings: configured servers, templates and the server editor. */
export function McpSettingsPane(props: {
  readonly onDirty?: (dirty: boolean) => void
  readonly onBusy?: (busy: boolean) => void
}) {
  const servers = useMcpServers()
  const templates = useMcpTemplates()
  const save = useSaveMcpServer()
  const [selected, setSelected] = useState<string | undefined>()
  const [revision, setRevision] = useState(0)
  const [listError, setListError] = useState('')
  const data = servers.data
  const list = data?.servers ?? []
  const chosen = selected ?? list[0]?.id
  const selectedServer = list.find(server => server.id === chosen)
  const selectedTemplate =
    selected?.startsWith('template:') === true
      ? templates.data?.templates.find(template => `template:${template.id}` === selected)
      : undefined
  const version = data?.version ?? 0

  async function toggleEnabled(server: McpServerView) {
    if (save.isPending) return
    setListError('')
    try {
      await save.mutateAsync({
        id: server.id,
        body: enabledSaveBody(server, !server.enabled, version),
      })
    } catch (error) {
      setListError(errorText[settingsError(error)])
    }
  }

  const reportDirty = (dirty: boolean) => {
    props.onDirty?.(dirty)
  }
  const reportBusy = (busy: boolean) => {
    props.onBusy?.(busy)
  }

  return (
    <div className="settings-layout">
      <nav className="settings-nav" aria-label={text.listLabel}>
        <h3 className="settings-group">{text.heading}</h3>
        {servers.isPending && (
          <p className="settings-help px-2" role="status">
            {text.loading}
          </p>
        )}
        {servers.isError && (
          <p className="settings-error px-2" role="alert">
            <CircleAlert size={14} strokeWidth={1.75} aria-hidden />
            {text.loadFailed}
          </p>
        )}
        {data && list.length === 0 && <p className="settings-help px-2">{text.noServers}</p>}
        {list.map(server => (
          <div key={server.id} className="flex min-w-0 items-start gap-1">
            <Button
              type="button"
              variant="ghost"
              size="compact"
              className="min-w-0 flex-1 justify-start gap-2 rounded-lg px-2 py-1.5 text-left font-normal"
              aria-pressed={chosen === server.id}
              onClick={() => setSelected(server.id)}
            >
              <span className="grid min-w-0 flex-1 gap-0.5">
                <span className="truncate text-sm font-medium text-foreground">{server.label}</span>
                <span className="flex flex-wrap items-center gap-1.5 text-xs text-muted-foreground">
                  <span className="rounded-full border border-border bg-muted px-1.5 py-0.5 font-mono">
                    {text.transportPills[server.transport] ?? server.transport}
                  </span>
                  {server.toolCount !== undefined && (
                    <span className="rounded-full border border-border bg-muted px-1.5 py-0.5">
                      {text.toolCount(server.toolCount)}
                    </span>
                  )}
                  <OAuthStatus status={server.oauthStatus} />
                </span>
              </span>
            </Button>
            <Button
              type="button"
              variant="ghost"
              size="compact"
              className="shrink-0 text-xs text-muted-foreground"
              aria-pressed={server.enabled}
              aria-label={`${text.labels.enabled}: ${server.label}`}
              disabled={save.isPending}
              onClick={() => void toggleEnabled(server)}
            >
              {text.enabledState(server.enabled)}
            </Button>
          </div>
        ))}
        {listError && (
          <p className="settings-error px-2" role="alert">
            <CircleAlert size={14} strokeWidth={1.75} aria-hidden />
            {listError}
          </p>
        )}
        <h3 className="settings-group">{text.templatesHeading}</h3>
        {templates.isPending && (
          <p className="settings-help px-2" role="status">
            {text.loading}
          </p>
        )}
        {templates.data?.templates.map(template => (
          <Button
            key={template.id}
            type="button"
            variant="ghost"
            size="compact"
            className="w-full justify-start gap-2 rounded-lg px-2 py-1.5 text-left font-normal"
            aria-label={template.label}
            title={template.description}
            aria-pressed={selected === `template:${template.id}`}
            onClick={() => {
              setSelected(`template:${template.id}`)
              setRevision(value => value + 1)
            }}
          >
            <Plus size={15} strokeWidth={1.75} aria-hidden className="shrink-0 text-muted-foreground" />
            <span className="grid min-w-0 flex-1 gap-0.5">
              <span className="truncate text-sm font-medium text-foreground">{template.label}</span>
              <span className="truncate text-xs text-muted-foreground">
                {text.templateCategories[template.category] ?? template.category} ·{' '}
                {text.transportPills[template.transport] ?? template.transport}
              </span>
            </span>
          </Button>
        ))}
      </nav>
      <div className="grid min-h-0 min-w-0 grid-rows-[minmax(0,1fr)]">
        {selectedServer && (
          <McpServerForm
            key={`${selectedServer.id}:${revision}`}
            server={selectedServer}
            template={undefined}
            version={version}
            onSaved={id => {
              setSelected(id)
              reportDirty(false)
            }}
            onRemoved={() => {
              setSelected(undefined)
              reportDirty(false)
            }}
            onDirty={reportDirty}
            onBusy={reportBusy}
          />
        )}
        {selectedTemplate && !selectedServer && (
          <McpServerForm
            key={`template:${selectedTemplate.id}:${revision}`}
            server={undefined}
            template={selectedTemplate}
            version={version}
            onSaved={id => {
              setSelected(id)
              reportDirty(false)
            }}
            onRemoved={() => {
              setSelected(undefined)
              reportDirty(false)
            }}
            onDirty={reportDirty}
            onBusy={reportBusy}
          />
        )}
        {!selectedServer && !selectedTemplate && (
          <div className="settings-scroll">
            <div className="settings-content">
              <div className="settings-title">
                <h3>{text.heading}</h3>
                <p className="settings-help">{text.templatesHeading}</p>
              </div>
            </div>
          </div>
        )}
      </div>
    </div>
  )
}
