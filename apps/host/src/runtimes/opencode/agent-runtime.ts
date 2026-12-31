import { createHash } from 'node:crypto'
import { lstat, mkdir, readdir, rm } from 'node:fs/promises'
import { delimiter, join } from 'node:path'
import type { ModelSelection } from '@deckagent/host-contracts'
import type {
  AgentRuntime,
  RunError,
  RunInput,
  RunResult,
  RunSink,
  RunUsage,
  RuntimeAvailability,
} from '../../runs/ports.ts'
import { runOwnerKey } from '../../runs/ports.ts'
import {
  encodeConfiguration,
  isolatedEnvironment,
  isSupportedOpenCodeVersion,
  pinnedVersion,
  runtimeConfiguration,
  safeConfiguration,
  toolBoundary,
  type RuntimeFolders,
} from './config.ts'
import { seedConversationPrompt } from './history.ts'
import { openToolBridge } from './mcp-bridge.ts'
import { runProcess } from './process.ts'
import { UnsupportedProviderError, providerKey, selector } from './provider.ts'
import { createAttemptTimer, createStreamTracker, type ClassifiedAttempt } from './stream-tracker.ts'

export interface OpenCodeOptions {
  /** Absolute developer override. Absent: use app resources, the installed platform runtime, then PATH. */
  readonly executable?: string
  /** Prepared release resources. App startup defaults to its own resources/opencode directory. */
  readonly resourceDir?: string
  /** Version the CLI must report. Tests with a fake CLI may set their own. */
  readonly version?: string
  /** Longest a request may run before it is ended as not finished. */
  readonly timeoutMs?: number
  /** Arguments placed before every OpenCode argument, for a launcher such as `node cli.mjs` (developer checks). */
  readonly launcherArgs?: readonly string[]
}

export interface OwnerRuntimeBinding {
  readonly ownerKey: string
  readonly nativeSessionId: string
  readonly selection: ModelSelection
  readonly context: string
  readonly lastRequestId: string
}

export interface OwnerBindingStore {
  binding(ownerKey: string): OwnerRuntimeBinding | undefined
  bind(binding: OwnerRuntimeBinding): void
  unbind(ownerKey: string): void
  lastCompletedRequestId(ownerKey: string, currentRequestId: string): string | undefined
}

export interface OpenCodeAgentRuntimeOptions {
  readonly version?: string
  readonly timeoutMs?: number
  readonly launcherArgs?: readonly string[]
  /** Finds the CLI again on rescan when the executable was absent or changed at startup. */
  readonly locateExecutable?: () => string | undefined | Promise<string | undefined>
  /** Places the runtime check looked for the CLI; used only for safe diagnostics. */
  readonly searchedLocations?: readonly string[] | (() => readonly string[])
}

const runtimeUnavailable: RunError = { category: 'runtime-unavailable', code: 'RUNTIME_UNAVAILABLE' }
const runtimeIncomplete: RunError = { category: 'runtime-incomplete', code: 'RUNTIME_INCOMPLETE' }
const providerUnsupported: RunError = { category: 'runtime-config', code: 'PROVIDER_UNSUPPORTED' }
const configurationUnsafe: RunError = { category: 'runtime-config', code: 'RUNTIME_CONFIG_UNSAFE' }
const runtimeFailed: RunError = { category: 'runtime-failed', code: 'RUNTIME_FAILED' }
const timeout: RunError = { category: 'timeout', code: 'REQUEST_TIMEOUT' }
const stopped: RunError = { category: 'stopped', code: 'STOPPED' }
const noUsage: RunUsage = { modelCalls: 0 }

function failed(error: RunError, usage: RunUsage = noUsage, noWork = true): ClassifiedAttempt {
  return {
    runResult: { status: 'failed', usage, error },
    noWork,
  }
}

function normalizedLoopbackUrl(value: string): string {
  try {
    const url = new URL(value)
    if (
      url.hostname === '127.0.0.1' ||
      url.hostname === 'localhost' ||
      url.hostname === '::1' ||
      url.hostname === '[::1]'
    )
      url.port = ''
    return url.toString()
  } catch {
    return value
  }
}

export class OpenCodeAgentRuntime implements AgentRuntime {
  readonly name = 'opencode'
  readonly kind = 'byok' as const
  readonly label = 'OpenCode (API Keys)'
  private versionCheck: Promise<boolean> | undefined
  private detectedVersion: string | undefined
  private readonly auditedConfigurations = new Set<string>()

  private get launcher(): readonly string[] {
    return this.options.launcherArgs ?? []
  }

  constructor(
    private executable: string | undefined,
    private readonly runtimeRoot: string,
    private readonly bindings: OwnerBindingStore,
    private readonly options: OpenCodeAgentRuntimeOptions = {},
  ) {}

  authProbe = async () => ({ status: 'not-applicable' as const })

  private currentVersion(): string {
    return this.options.version ?? this.detectedVersion ?? pinnedVersion
  }

  async availability(): Promise<RuntimeAvailability> {
    if (!this.executable)
      return {
        available: false,
        code: 'RUNTIME_UNAVAILABLE',
        detail: {
          searchedLocations: this.searchedLocations(),
          fixHint:
            'Install OpenCode or set DECKAGENT_OPENCODE to the executable path, then run the runtime check again.',
        },
      }
    if (!(await this.checkVersion(this.executable)))
      return {
        available: false,
        code: 'RUNTIME_VERSION_UNSUPPORTED',
        detail: {
          executablePath: this.executable,
          version: this.currentVersion(),
          fixHint: `Install OpenCode ${pinnedVersion} or set DECKAGENT_OPENCODE to a supported executable, then run the runtime check again.`,
        },
      }
    return {
      available: true,
      detail: { executablePath: this.executable, version: this.currentVersion() },
    }
  }

  async rescan(): Promise<RuntimeAvailability> {
    if (this.options.locateExecutable) this.executable = await this.options.locateExecutable()
    this.versionCheck = undefined
    this.detectedVersion = undefined
    return this.availability()
  }

  /** Removes the per-owner data folder and never touches the shared runtime folder. */
  async deleteOwnerData(ownerKey: string): Promise<void> {
    const folder = this.ownerFolder(ownerKey)
    const info = await lstat(folder).catch(() => undefined)
    if (!info) return
    if (info.isSymbolicLink()) {
      await rm(folder, { force: true })
      return
    }
    await rm(folder, { recursive: true, force: true })
  }

  /** Removes chat data folders whose owner key no longer exists; the shared folder is always kept. */
  async sweepOrphanOwnerDirs(activeOwnerKeys: Iterable<string>): Promise<number> {
    const keep = new Set<string>()
    for (const key of activeOwnerKeys) keep.add(this.ownerHash(key))
    const chatsRoot = join(this.runtimeRoot, 'chats')
    const entries = await readdir(chatsRoot, { withFileTypes: true }).catch(() => [])
    let removed = 0
    for (const entry of entries) {
      if (!entry.isDirectory() || !/^[a-f0-9]{32}$/.test(entry.name) || keep.has(entry.name)) continue
      const folder = join(chatsRoot, entry.name)
      const info = await lstat(folder).catch(() => undefined)
      if (!info || info.isSymbolicLink()) continue
      await rm(folder, { recursive: true, force: true })
      removed += 1
    }
    return removed
  }

  private ownerHash(ownerKey: string): string {
    return createHash('sha256').update(ownerKey).digest('hex').slice(0, 32)
  }

  private ownerFolder(ownerKey: string): string {
    return join(this.runtimeRoot, 'chats', this.ownerHash(ownerKey))
  }

  private searchedLocations(): readonly string[] {
    const configured = this.options.searchedLocations
    if (configured !== undefined) return typeof configured === 'function' ? configured() : configured
    const envConfigured = process.env.DECKAGENT_OPENCODE?.trim()
    if (envConfigured) return [envConfigured]
    const binary = process.platform === 'win32' ? 'opencode.exe' : 'opencode'
    return (process.env.PATH ?? process.env.Path ?? '')
      .split(delimiter)
      .filter(Boolean)
      .map(folder => join(folder, binary))
  }

  async run(input: RunInput, sink: RunSink): Promise<RunResult> {
    const executable = this.executable
    if (!executable) return failed(runtimeUnavailable).runResult

    const ownerKey = runOwnerKey(input.owner)
    const folders = await this.folders(ownerKey)
    const instructions = input.instructions.join('\n\n')
    const reasoningEffort = input.provider.reasoningEffort ?? 'default'
    const context = `${folders.work}|${toolBoundary}|${input.tools?.context ?? 'no-source-capability'}|${createHash('sha256').update(instructions).digest('hex')}|${reasoningEffort}`
    const binding = this.bindings.binding(ownerKey)
    const resumable =
      !!binding &&
      binding.lastRequestId === this.bindings.lastCompletedRequestId(ownerKey, input.requestId) &&
      binding.selection.provider === input.provider.provider &&
      binding.selection.model === input.provider.model &&
      (binding.selection.reasoningEffort ?? 'default') === reasoningEffort &&
      binding.context === context

    if (binding && !resumable) {
      this.bindings.unbind(ownerKey)
      await sink.emit({ kind: 'notice', code: 'NEW_RUNTIME_SESSION' })
    }

    const conversation = input.resources.find(resource => resource.kind === 'conversation')?.messages ?? []
    const request = conversation.at(-1)?.content ?? ''
    const fresh = () => seedConversationPrompt(conversation.slice(0, -1), request)
    const resumeSessionId = resumable && binding ? binding.nativeSessionId : undefined
    let attempt = await this.attempt(
      executable,
      input,
      sink,
      folders,
      resumeSessionId ? request : fresh(),
      resumeSessionId,
    )

    if (resumable && attempt.noWork && attempt.runResult.status === 'failed' && !input.signal.aborted) {
      this.bindings.unbind(ownerKey)
      await sink.emit({ kind: 'notice', code: 'NEW_RUNTIME_SESSION' })
      attempt = await this.attempt(executable, input, sink, folders, fresh(), undefined)
    }

    const bindSession = (nativeSessionId: string) => () =>
      this.bindings.bind({
        ownerKey,
        nativeSessionId,
        selection: {
          provider: input.provider.provider,
          model: input.provider.model,
          ...(input.provider.reasoningEffort === undefined ? {} : { reasoningEffort: input.provider.reasoningEffort }),
        },
        context,
        lastRequestId: input.requestId,
      })

    if (attempt.runResult.status === 'failed') {
      const nativeSessionId = attempt.nativeSessionId
      return nativeSessionId ? { ...attempt.runResult, commit: bindSession(nativeSessionId) } : attempt.runResult
    }

    const nativeSessionId = attempt.nativeSessionId
    if (!nativeSessionId) return failed(runtimeIncomplete, attempt.runResult.usage).runResult

    const commit = bindSession(nativeSessionId)

    if (attempt.runResult.status === 'paused') {
      return {
        status: 'paused',
        reason: attempt.runResult.reason,
        usage: attempt.runResult.usage,
        commit,
      }
    }

    return { status: 'completed', usage: attempt.runResult.usage, commit }
  }

  private checkVersion(executable: string): Promise<boolean> {
    if (this.versionCheck) return this.versionCheck
    const check = (async () => {
      const folder = join(this.runtimeRoot, 'shared', 'home')
      await mkdir(folder, { recursive: true })
      const result = await runProcess(executable, [...this.launcher, '--version'], {
        cwd: folder,
        env: {
          PATH: process.env.PATH ?? '',
          SystemRoot: process.env.SystemRoot ?? '',
          HOME: folder,
          USERPROFILE: folder,
        },
        signal: AbortSignal.timeout(30_000),
        collect: true,
        maxOutputBytes: 4096,
      })
      if (result.code !== 0) return false
      const output = result.stdout.trim().split(/\r?\n/, 1)[0]?.trim().slice(0, 200) ?? ''
      if (this.options.version !== undefined) {
        if (output !== this.options.version) return false
        this.detectedVersion = output
        return true
      }
      if (/^\d+\.\d+\.\d+/.test(output)) this.detectedVersion = output
      return isSupportedOpenCodeVersion(output)
    })().catch(() => false)
    this.versionCheck = check
    void check.then(ok => {
      if (!ok && this.versionCheck === check) this.versionCheck = undefined
    })
    return check
  }

  private async folders(ownerKey: string): Promise<RuntimeFolders> {
    const shared = join(this.runtimeRoot, 'shared')
    const owner = this.ownerFolder(ownerKey)
    const folders = {
      home: join(shared, 'home'),
      config: join(shared, 'config'),
      cache: join(shared, 'cache'),
      data: join(owner, 'data'),
      state: join(owner, 'state'),
      work: join(owner, 'work'),
    }
    for (const folder of Object.values(folders)) await mkdir(folder, { recursive: true })
    return folders
  }

  private async attempt(
    executable: string,
    input: RunInput,
    sink: RunSink,
    folders: RuntimeFolders,
    prompt: string,
    resume: string | undefined,
  ): Promise<ClassifiedAttempt> {
    const bridge = input.tools ? await openToolBridge({ tools: input.tools, signal: input.signal }) : undefined
    let config: ReturnType<typeof runtimeConfiguration>

    try {
      config = runtimeConfiguration(
        input.provider,
        bridge && input.tools ? { url: bridge.url, names: input.tools.schemas.map(tool => tool.name) } : undefined,
        input.instructions.join('\n\n'),
        input.stepLimit,
      )
    } catch (error) {
      await bridge?.close()
      return failed(error instanceof UnsupportedProviderError ? providerUnsupported : runtimeFailed, noUsage, false)
    }

    const apiKey = providerKey(input.provider)
    const utilityKey = input.provider.utilityProvider ? providerKey(input.provider.utilityProvider) : undefined
    const env = isolatedEnvironment(folders, encodeConfiguration(config), apiKey, bridge?.token, utilityKey)
    const timer = createAttemptTimer(this.options.timeoutMs ?? 600_000, input)
    const tracker = createStreamTracker(
      sink,
      () => timer.local.abort(),
      usage => sink.usage(usage),
      input.stepLimit,
      [apiKey, bridge?.token, utilityKey],
    )

    try {
      const audit = await this.auditConfiguration(executable, folders, env, timer.signal, config, timer.timedOut)
      if (audit) return audit
      const args = [
        'run',
        '--pure',
        '--agent',
        'deckagent',
        '--format',
        'json',
        '--model',
        selector,
        '--title',
        'DeckAgent chat',
        ...(resume ? ['--session', resume] : []),
      ]
      const result = await runProcess(executable, [...this.launcher, ...args], {
        cwd: folders.work,
        env,
        signal: timer.signal,
        input: input.tools
          ? `Current Host source manifest (data, not permissions):\n${input.tools.manifest}\n\n${prompt}`
          : prompt,
        onLine: value => {
          if (!timer.signal.aborted) tracker.onLine(value)
        },
      })
      await tracker.finalize(input.signal.aborted, timer.timedOut())
      return tracker.classify(result, input.signal.aborted, timer.timedOut(), timer.local.signal.aborted)
    } finally {
      timer.cleanup()
      bridge?.revoke()
      await bridge?.close()
    }
  }

  private auditKey(executable: string, config: ReturnType<typeof runtimeConfiguration>): string {
    const mcp = config.mcp
    const normalized = mcp
      ? {
          ...config,
          mcp: {
            ...mcp,
            deckagent: {
              ...mcp.deckagent,
              url: normalizedLoopbackUrl(mcp.deckagent.url),
            },
          },
        }
      : config
    const version = this.currentVersion()
    return createHash('sha256')
      .update(`${executable}\0${version}\0${JSON.stringify(normalized)}`)
      .digest('hex')
  }

  private async auditConfiguration(
    executable: string,
    folders: RuntimeFolders,
    env: NodeJS.ProcessEnv,
    signal: AbortSignal,
    config: ReturnType<typeof runtimeConfiguration>,
    expired: () => boolean,
  ): Promise<ClassifiedAttempt | undefined> {
    if (signal.aborted) return failed(expired() ? timeout : stopped)
    const key = this.auditKey(executable, config)
    if (this.auditedConfigurations.has(key)) return undefined

    const audit = await runProcess(executable, [...this.launcher, 'debug', 'config', '--pure'], {
      cwd: folders.work,
      env,
      signal,
      collect: true,
      maxOutputBytes: 4 * 1024 * 1024,
    })
    if (signal.aborted) return failed(expired() ? timeout : stopped)
    if (audit.startFailed) return failed(runtimeUnavailable)

    let resolved: unknown

    try {
      resolved = JSON.parse(audit.stdout)
    } catch {
      resolved = undefined
    }

    if (audit.code !== 0 || !safeConfiguration(resolved, config)) return failed(configurationUnsafe)
    this.auditedConfigurations.add(key)

    return undefined
  }
}
