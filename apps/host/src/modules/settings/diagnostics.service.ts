import { lstat, readdir, realpath } from 'node:fs/promises'
import { isAbsolute, join, relative, sep } from 'node:path'
import type { SystemInfoResponse } from '@deckagent/host-contracts'
import { TextReader, Uint8ArrayWriter, ZipWriter } from '@zip.js/zip.js'
import type { RuntimeAvailability } from '../../runs/ports.ts'
import type { DiagnosticsLogBuffer, DiagnosticsLogLevel } from './diagnostics-log.ts'
import { runtimeView } from './settings.service.ts'

const maxBundleBytes = 2 * 1024 * 1024
const bundleHeadroomBytes = 16 * 1024
const maxScannedEntries = 100_000

export interface DiagnosticsProviderSummary {
  readonly id: string
  readonly protocol: string
  readonly modelCount: number
  readonly hasKey: boolean
  readonly keyAvailable: boolean
  readonly builtIn: boolean
}

export interface DiagnosticsResearchSummary {
  readonly provider: 'tavily'
  readonly configured: boolean
  readonly environmentKey: boolean
  readonly freeOnly: true
}

export interface DiagnosticsPreferencesSummary {
  readonly theme: string
  readonly background: string
  readonly sendKey: string
  readonly notifications: { readonly desktop: boolean; readonly sound: boolean }
  readonly onboardingDismissed: boolean
  readonly defaultModel: { readonly provider: string; readonly model: string } | null
}

export interface DiagnosticsSettingsSummary {
  readonly providers: readonly DiagnosticsProviderSummary[]
  readonly research?: DiagnosticsResearchSummary
  readonly preferences?: DiagnosticsPreferencesSummary
  readonly persistentKeys?: boolean
  readonly providersVersion?: number
  readonly preferencesVersion?: number
  readonly builtInsCount?: number
}

export interface DiagnosticsWorkspaceSummary {
  readonly id: string
  readonly name?: string
  readonly folderStatus: string
}

export interface DiagnosticsWorkspacesSummary {
  readonly workspaces: readonly DiagnosticsWorkspaceSummary[]
}

export interface DiagnosticsServiceOptions {
  readonly dataRoot: string
  readonly appVersion?: string
  readonly readSettingsSummary: () => DiagnosticsSettingsSummary | Promise<DiagnosticsSettingsSummary>
  readonly readWorkspacesSummary: () => DiagnosticsWorkspacesSummary | Promise<DiagnosticsWorkspacesSummary>
  readonly readRuntimeAvailability: () => Promise<RuntimeAvailability>
  readonly liveSecrets?: () => Promise<readonly (string | undefined)[]>
}

function finiteCount(value: unknown): number {
  return typeof value === 'number' && Number.isSafeInteger(value) && value >= 0 ? value : 0
}

function text(value: unknown, maxChars: number): string | undefined {
  if (typeof value !== 'string') return undefined
  const trimmed = value.trim()
  if (trimmed.length === 0) return undefined
  return trimmed.slice(0, maxChars)
}

function resolveAppVersion(override: string | undefined): string {
  const candidate = text(override, 100) ?? text(process.env.npm_package_version, 100)
  return candidate ?? '0.0.0'
}

function insideDirectory(root: string, candidate: string): boolean {
  const value = relative(root, candidate)
  return value === '' || (!isAbsolute(value) && value !== '..' && !value.startsWith(`..${sep}`))
}

async function directoryBytes(root: string, dataRoot: string): Promise<number> {
  let rootInfo
  try {
    rootInfo = await lstat(root)
  } catch {
    return 0
  }
  if (!rootInfo.isDirectory() || rootInfo.isSymbolicLink()) return 0
  let canonicalRoot: string
  let canonicalDataRoot: string
  try {
    canonicalRoot = await realpath(root)
    canonicalDataRoot = await realpath(dataRoot)
  } catch {
    return 0
  }
  if (!insideDirectory(canonicalDataRoot, canonicalRoot)) return 0

  let total = 0
  let visited = 0
  const pending = [canonicalRoot]
  while (pending.length > 0) {
    const directory = pending.pop()
    if (directory === undefined) break
    let entries
    try {
      entries = await readdir(directory, { withFileTypes: true })
    } catch {
      continue
    }
    for (const entry of entries) {
      if (visited >= maxScannedEntries) return total
      visited += 1
      if (entry.isSymbolicLink()) continue
      const fullPath = join(directory, entry.name)
      try {
        const info = await lstat(fullPath)
        if (info.isSymbolicLink()) continue
        if (info.isDirectory()) pending.push(fullPath)
        else if (info.isFile()) total += info.size
      } catch {
        // A file removed during the scan contributes nothing.
      }
    }
  }
  return total
}

function sanitizeSettingsSummary(summary: DiagnosticsSettingsSummary): DiagnosticsSettingsSummary {
  const providers: DiagnosticsProviderSummary[] = []
  for (const provider of summary.providers ?? []) {
    const id = text(provider.id, 100)
    const protocol = text(provider.protocol, 100)
    if (id === undefined || protocol === undefined) continue
    providers.push({
      id,
      protocol,
      modelCount: finiteCount(provider.modelCount),
      hasKey: provider.hasKey === true,
      keyAvailable: provider.keyAvailable === true,
      builtIn: provider.builtIn === true,
    })
  }
  const research = summary.research
  const preferences = summary.preferences
  return {
    providers,
    ...(research === undefined || research.provider !== 'tavily'
      ? {}
      : {
          research: {
            provider: 'tavily' as const,
            configured: research.configured === true,
            environmentKey: research.environmentKey === true,
            freeOnly: true as const,
          },
        }),
    ...(preferences === undefined
      ? {}
      : {
          preferences: {
            theme: text(preferences.theme, 100) ?? 'system',
            background: text(preferences.background, 100) ?? 'none',
            sendKey: text(preferences.sendKey, 100) ?? 'enter',
            notifications: {
              desktop: preferences.notifications?.desktop === true,
              sound: preferences.notifications?.sound === true,
            },
            onboardingDismissed: preferences.onboardingDismissed === true,
            defaultModel:
              preferences.defaultModel === null || preferences.defaultModel === undefined
                ? null
                : {
                    provider: text(preferences.defaultModel.provider, 100) ?? '',
                    model: text(preferences.defaultModel.model, 200) ?? '',
                  },
          },
        }),
    ...(typeof summary.persistentKeys === 'boolean' ? { persistentKeys: summary.persistentKeys } : {}),
    ...(typeof summary.providersVersion === 'number'
      ? { providersVersion: finiteCount(summary.providersVersion) }
      : {}),
    ...(typeof summary.preferencesVersion === 'number'
      ? { preferencesVersion: finiteCount(summary.preferencesVersion) }
      : {}),
    ...(typeof summary.builtInsCount === 'number' ? { builtInsCount: finiteCount(summary.builtInsCount) } : {}),
  }
}

function sanitizeWorkspacesSummary(summary: DiagnosticsWorkspacesSummary): {
  readonly count: number
  readonly statusCounts: Readonly<Record<string, number>>
  readonly workspaces: readonly DiagnosticsWorkspaceSummary[]
} {
  const workspaces: DiagnosticsWorkspaceSummary[] = []
  const statusCounts: Record<string, number> = {}
  for (const workspace of summary.workspaces ?? []) {
    const id = text(workspace.id, 100)
    if (id === undefined) continue
    const folderStatus = text(workspace.folderStatus, 100) ?? 'none'
    const name = text(workspace.name, 200)
    workspaces.push({
      id,
      ...(name === undefined ? {} : { name }),
      folderStatus,
    })
    statusCounts[folderStatus] = (statusCounts[folderStatus] ?? 0) + 1
  }
  return { count: workspaces.length, statusCounts, workspaces }
}

function jsonText(value: unknown): string {
  return `${JSON.stringify(value, null, 2)}\n`
}

async function zipEntries(entries: readonly (readonly [string, string])[]): Promise<Uint8Array> {
  const writer = new ZipWriter(new Uint8ArrayWriter(), { useWebWorkers: false })
  for (const [name, content] of entries) {
    await writer.add(name, new TextReader(content), { useWebWorkers: false })
  }
  return writer.close()
}

/** Builds system information and the redacted support bundle from narrow read-only snapshots. */
export class DiagnosticsService {
  constructor(
    private readonly log: DiagnosticsLogBuffer,
    private readonly options: DiagnosticsServiceOptions,
  ) {}

  record(level: DiagnosticsLogLevel, scope: string, message: string, detail?: string): void {
    this.log.push(level, scope, message, detail)
  }

  scrub(value: string, extraSecrets?: readonly (string | undefined)[] | string): string {
    return this.log.scrub(value, extraSecrets)
  }

  registerSecrets(secrets: readonly (string | undefined)[]): void {
    this.log.registerSecrets(secrets)
  }

  private async refreshSecrets(): Promise<void> {
    if (!this.options.liveSecrets) return
    try {
      this.log.registerSecrets(await this.options.liveSecrets())
    } catch {
      // Redaction patterns still apply when a credential cannot be read.
    }
  }

  async systemInfo(): Promise<SystemInfoResponse> {
    const root = this.options.dataRoot
    const [databases, attachments, decks, runtimeBytes, availability] = await Promise.all([
      directoryBytes(join(root, 'db'), root),
      directoryBytes(join(root, 'files', 'attachments'), root),
      directoryBytes(join(root, 'files', 'decks'), root),
      directoryBytes(join(root, 'files', 'runtime'), root),
      this.options.readRuntimeAvailability(),
    ])
    const total = databases + attachments + decks + runtimeBytes
    return {
      appVersion: resolveAppVersion(this.options.appVersion),
      nodeVersion: process.version,
      platform: process.platform,
      dataRoot: root,
      runtime: runtimeView(availability),
      storageBytes: { databases, attachments, decks, runtime: runtimeBytes, total },
    }
  }

  async exportBundle(): Promise<Uint8Array> {
    await this.refreshSecrets()
    const [info, settings, workspaces] = await Promise.all([
      this.systemInfo(),
      this.options.readSettingsSummary(),
      this.options.readWorkspacesSummary(),
    ])
    const baseEntries: readonly (readonly [string, string])[] = [
      ['system-info.json', this.log.scrub(jsonText(info))],
      ['settings-summary.json', this.log.scrub(jsonText(sanitizeSettingsSummary(settings)))],
      ['workspaces-summary.json', this.log.scrub(jsonText(sanitizeWorkspacesSummary(workspaces)))],
    ]
    let lines = this.log.entries().map(entry => {
      const safeEntry = {
        timestamp: entry.timestamp,
        level: entry.level,
        scope: this.log.scrub(entry.scope),
        message: this.log.scrub(entry.message),
        ...(entry.detail === undefined ? {} : { detail: this.log.scrub(entry.detail) }),
      }
      return this.log.scrub(JSON.stringify(safeEntry))
    })
    const maxPayload = maxBundleBytes - bundleHeadroomBytes
    let payloadBytes =
      baseEntries.reduce((sum, [, content]) => sum + Buffer.byteLength(content, 'utf8'), 0) +
      lines.reduce((sum, line) => sum + Buffer.byteLength(line, 'utf8'), 0)
    while (lines.length > 0 && payloadBytes > maxPayload) {
      const oldest = lines[0]
      if (oldest === undefined) break
      payloadBytes -= Buffer.byteLength(oldest, 'utf8')
      lines = lines.slice(1)
    }

    let bytes: Uint8Array = new Uint8Array()
    for (let attempt = 0; attempt < 12; attempt++) {
      const entries: (readonly [string, string])[] = [...baseEntries, ['logs.jsonl', lines.join('\n')]]
      bytes = await zipEntries(entries)
      if (bytes.length <= maxBundleBytes) return bytes
      if (lines.length === 0) return bytes
      const drop = Math.max(1, Math.floor(lines.length / 2))
      lines = lines.slice(drop)
    }
    return bytes
  }
}
