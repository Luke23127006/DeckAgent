import { execFile } from 'node:child_process'
import { randomUUID } from 'node:crypto'
import { mkdir, readFile, rename, rm, writeFile } from 'node:fs/promises'
import { join } from 'node:path'

/**
 * Where DeckAgent keeps provider keys (ADR-0006, NFR-006). SQLite keeps only an opaque reference.
 * The Host reads a key back for a run; the browser never can.
 */
export interface CredentialStore {
  /** False when this computer offers no protected store: saving a key is refused, never written in plain text. */
  readonly persistent: boolean
  /** Saves the key under a new reference and returns it. */
  save(secret: string): Promise<string>
  /** Throws `CredentialError('CREDENTIAL_UNAVAILABLE')` when the key cannot be read on this account. */
  read(reference: string): Promise<string>
  /** Reads several keys, omitting unreadable references instead of failing the whole batch. */
  readMany?(references: readonly string[]): Promise<ReadonlyMap<string, string>>
  remove(reference: string): Promise<void>
  clearCache?(): void
}

export type CredentialErrorCode = 'CREDENTIAL_STORE_UNAVAILABLE' | 'CREDENTIAL_UNAVAILABLE' | 'CREDENTIAL_NOT_SAVED'

/** The message never holds a key, a path or a system error text. */
export class CredentialError extends Error {
  constructor(readonly code: CredentialErrorCode) {
    super(
      code === 'CREDENTIAL_STORE_UNAVAILABLE'
        ? 'This computer has no supported protected key store'
        : code === 'CREDENTIAL_UNAVAILABLE'
          ? 'The saved key cannot be read on this computer account'
          : 'The key could not be saved',
    )
    this.name = 'CredentialError'
  }
}

const reference = /^cred-[0-9a-z-]{1,64}$/i

function decodeSecret(bytes: Buffer): string | undefined {
  try {
    const secret = new TextDecoder('utf-8', { fatal: true }).decode(bytes)
    return secret.length > 0 ? secret : undefined
  } catch {
    return undefined
  }
}

function decodeStoredBytes(storedText: string): Buffer | undefined {
  const stored = storedText.trim()
  const bytes = Buffer.from(stored, 'base64')
  if (!bytes.length || bytes.toString('base64') !== stored) return undefined
  return bytes
}

/** Windows CurrentUser DPAPI. Secret bytes travel on stdin, never in command arguments, and no output is kept. */
export function windowsDataProtection(operation: 'Protect' | 'Unprotect', bytes: Buffer): Promise<Buffer> {
  const script = `$ErrorActionPreference = 'Stop'
Add-Type -AssemblyName System.Security
$bytes = [Convert]::FromBase64String([Console]::In.ReadToEnd())
$result = [Security.Cryptography.ProtectedData]::${operation}($bytes, $null, [Security.Cryptography.DataProtectionScope]::CurrentUser)
[Console]::Write([Convert]::ToBase64String($result))`
  const deadline = AbortSignal.timeout(30_000)
  const system = process.env.SystemRoot ?? 'C:\\Windows'
  return new Promise((resolve, reject) => {
    const child = execFile(
      join(system, 'System32', 'WindowsPowerShell', 'v1.0', 'powershell.exe'),
      ['-NoProfile', '-NonInteractive', '-EncodedCommand', Buffer.from(script, 'utf16le').toString('base64')],
      { windowsHide: true, signal: deadline, maxBuffer: 65536, encoding: 'utf8' },
      (error, stdout) => {
        if (error) {
          reject(new CredentialError(operation === 'Protect' ? 'CREDENTIAL_NOT_SAVED' : 'CREDENTIAL_UNAVAILABLE'))
          return
        }
        const encoded = stdout.trim()
        const result = Buffer.from(encoded, 'base64')
        if (!result.length || result.toString('base64') !== encoded)
          reject(new CredentialError(operation === 'Protect' ? 'CREDENTIAL_NOT_SAVED' : 'CREDENTIAL_UNAVAILABLE'))
        else resolve(result)
      },
    )
    // Pipe diagnostics could echo the input; they are ignored.
    child.stdin?.on('error', () => {})
    child.stdin?.end(bytes.toString('base64'))
  })
}

/**
 * Unprotects several CurrentUser DPAPI payloads in one PowerShell process. Each entry reports its own outcome, so
 * one corrupted item does not discard the readable keys.
 */
export function windowsDataProtectionBatch(payloads: readonly Buffer[]): Promise<readonly (Buffer | undefined)[]> {
  if (!payloads.length) return Promise.resolve([])
  const script = `$ErrorActionPreference = 'Stop'
Add-Type -AssemblyName System.Security
$items = ConvertFrom-Json ([Console]::In.ReadToEnd())
$out = @()
foreach ($item in @($items)) {
  try {
    $bytes = [Convert]::FromBase64String([string]$item)
    $plain = [Security.Cryptography.ProtectedData]::Unprotect($bytes, $null, [Security.Cryptography.DataProtectionScope]::CurrentUser)
    $out += '{"ok":true,"data":"' + [Convert]::ToBase64String($plain) + '"}'
  } catch {
    $out += '{"ok":false}'
  }
}
[Console]::Write('[' + ($out -join ',') + ']')`
  const deadline = AbortSignal.timeout(30_000)
  const system = process.env.SystemRoot ?? 'C:\\Windows'
  return new Promise((resolve, reject) => {
    const child = execFile(
      join(system, 'System32', 'WindowsPowerShell', 'v1.0', 'powershell.exe'),
      ['-NoProfile', '-NonInteractive', '-Command', script],
      { windowsHide: true, signal: deadline, maxBuffer: 4 * 1024 * 1024, encoding: 'utf8' },
      (error, stdout) => {
        if (error) {
          reject(new CredentialError('CREDENTIAL_UNAVAILABLE'))
          return
        }
        let parsed: unknown
        try {
          parsed = JSON.parse(stdout.trim())
        } catch {
          reject(new CredentialError('CREDENTIAL_UNAVAILABLE'))
          return
        }
        if (!Array.isArray(parsed) || parsed.length !== payloads.length) {
          reject(new CredentialError('CREDENTIAL_UNAVAILABLE'))
          return
        }
        const results: (Buffer | undefined)[] = []
        for (const entry of parsed) {
          if (
            entry !== null &&
            typeof entry === 'object' &&
            'ok' in entry &&
            entry.ok === true &&
            'data' in entry &&
            typeof entry.data === 'string'
          ) {
            const bytes = Buffer.from(entry.data, 'base64')
            if (bytes.length && bytes.toString('base64') === entry.data) {
              results.push(bytes)
              continue
            }
          }
          results.push(undefined)
        }
        resolve(results)
      },
    )
    // Pipe diagnostics could echo the input; they are ignored.
    child.stdin?.on('error', () => {})
    child.stdin?.end(JSON.stringify(payloads.map(payload => payload.toString('base64'))))
  })
}

export interface ProtectedCredentialStoreOptions {
  readonly protect: (bytes: Buffer) => Promise<Buffer>
  readonly unprotect: (bytes: Buffer) => Promise<Buffer>
  readonly unprotectBatch?: (payloads: readonly Buffer[]) => Promise<readonly (Buffer | undefined)[]>
}

/**
 * One file per key in the `credentials` folder of Application Storage, holding only protected bytes.
 * The folder is never a project folder, a chat artifact or an export.
 */
export class ProtectedFileCredentialStore implements CredentialStore {
  readonly persistent = true
  private readonly cache = new Map<string, string>()
  private cacheEpoch = 0
  private readonly refEpochs = new Map<string, number>()
  private readonly protect: (bytes: Buffer) => Promise<Buffer>
  private readonly unprotect: (bytes: Buffer) => Promise<Buffer>

  private readonly unprotectBatch:
    | ((payloads: readonly Buffer[]) => Promise<readonly (Buffer | undefined)[]>)
    | undefined

  constructor(
    private readonly folder: string,
    protectOrOptions: ((bytes: Buffer) => Promise<Buffer>) | ProtectedCredentialStoreOptions,
    unprotect?: (bytes: Buffer) => Promise<Buffer>,
    extra?: { readonly unprotectBatch?: (payloads: readonly Buffer[]) => Promise<readonly (Buffer | undefined)[]> },
  ) {
    if (typeof protectOrOptions === 'function') {
      if (!unprotect) throw new CredentialError('CREDENTIAL_STORE_UNAVAILABLE')
      this.protect = protectOrOptions
      this.unprotect = unprotect
      this.unprotectBatch = extra?.unprotectBatch
      return
    }
    this.protect = protectOrOptions.protect
    this.unprotect = protectOrOptions.unprotect
    this.unprotectBatch = protectOrOptions.unprotectBatch
  }

  async save(secret: string): Promise<string> {
    const name = `cred-${randomUUID()}`
    const protectedBytes = await this.protect(Buffer.from(secret, 'utf8'))
    try {
      await mkdir(this.folder, { recursive: true, mode: 0o700 })
      const temporary = join(this.folder, `${name}.tmp`)
      await writeFile(temporary, protectedBytes.toString('base64'), { flag: 'wx', mode: 0o600 })
      await rename(temporary, join(this.folder, `${name}.key`))
    } catch {
      await rm(join(this.folder, `${name}.tmp`), { force: true }).catch(() => {})
      throw new CredentialError('CREDENTIAL_NOT_SAVED')
    }
    this.bumpRefEpoch(name)
    if (secret.length > 0) this.cache.set(name, secret)
    return name
  }

  private refEpoch(name: string): number {
    return this.refEpochs.get(name) ?? 0
  }

  private bumpRefEpoch(name: string): void {
    this.refEpochs.set(name, this.refEpoch(name) + 1)
  }

  /** Keeps protected bytes produced by an earlier version unchanged (no plain key is ever handled here). */
  async adopt(protectedBase64: string): Promise<string> {
    const name = `cred-${randomUUID()}`
    await mkdir(this.folder, { recursive: true, mode: 0o700 })
    await writeFile(join(this.folder, `${name}.key`), protectedBase64, { flag: 'wx', mode: 0o600 })
    return name
  }

  async read(name: string): Promise<string> {
    if (!reference.test(name)) throw new CredentialError('CREDENTIAL_UNAVAILABLE')
    const cached = this.cache.get(name)
    if (cached !== undefined) return cached
    const epoch = this.cacheEpoch
    const refEpoch = this.refEpoch(name)

    let stored: string
    try {
      stored = await readFile(join(this.folder, `${name}.key`), 'utf8')
    } catch {
      throw new CredentialError('CREDENTIAL_UNAVAILABLE')
    }
    const bytes = decodeStoredBytes(stored)
    if (!bytes) throw new CredentialError('CREDENTIAL_UNAVAILABLE')

    let secret: string | undefined
    try {
      secret = decodeSecret(await this.unprotect(bytes))
    } catch {
      throw new CredentialError('CREDENTIAL_UNAVAILABLE')
    }
    if (!secret) throw new CredentialError('CREDENTIAL_UNAVAILABLE')
    if (this.cacheEpoch === epoch && this.refEpoch(name) === refEpoch) this.cache.set(name, secret)
    return secret
  }

  async readMany(references: readonly string[]): Promise<ReadonlyMap<string, string>> {
    const unique: string[] = []
    const seen = new Set<string>()
    const resolved = new Map<string, string>()
    const missing: {
      readonly name: string
      readonly bytes: Buffer
      readonly epoch: number
      readonly refEpoch: number
    }[] = []

    for (const name of references) {
      if (seen.has(name)) continue
      seen.add(name)
      if (!reference.test(name)) continue
      unique.push(name)
      const cached = this.cache.get(name)
      if (cached !== undefined) {
        resolved.set(name, cached)
        continue
      }
      const epoch = this.cacheEpoch
      const refEpoch = this.refEpoch(name)
      let stored: string
      try {
        stored = await readFile(join(this.folder, `${name}.key`), 'utf8')
      } catch {
        continue
      }
      const bytes = decodeStoredBytes(stored)
      if (!bytes) continue
      missing.push({ name, bytes, epoch, refEpoch })
    }

    if (missing.length > 0) {
      let plain: readonly (Buffer | undefined)[]
      if (this.unprotectBatch) {
        try {
          plain = await this.unprotectBatch(missing.map(item => item.bytes))
        } catch {
          plain = await Promise.all(
            missing.map(async item => {
              try {
                return await this.unprotect(item.bytes)
              } catch {
                return undefined
              }
            }),
          )
        }
      } else {
        plain = await Promise.all(
          missing.map(async item => {
            try {
              return await this.unprotect(item.bytes)
            } catch {
              return undefined
            }
          }),
        )
      }
      for (let index = 0; index < missing.length; index++) {
        const item = missing[index]
        const bytes = plain[index]
        if (!item || !bytes || !bytes.length) continue
        const secret = decodeSecret(bytes)
        if (secret === undefined) continue
        if (this.cacheEpoch === item.epoch && this.refEpoch(item.name) === item.refEpoch)
          this.cache.set(item.name, secret)
        resolved.set(item.name, secret)
      }
    }

    const result = new Map<string, string>()
    for (const name of unique) {
      const secret = resolved.get(name)
      if (secret !== undefined) result.set(name, secret)
    }
    return result
  }

  async remove(name: string): Promise<void> {
    if (!reference.test(name)) return
    this.bumpRefEpoch(name)
    this.cache.delete(name)
    await rm(join(this.folder, `${name}.key`), { force: true })
  }

  clearCache(): void {
    this.cacheEpoch += 1
    this.cache.clear()
  }
}

/** No protected store on this computer: keys are refused instead of kept in plain text. */
export class UnavailableCredentialStore implements CredentialStore {
  readonly persistent = false

  async save(): Promise<string> {
    throw new CredentialError('CREDENTIAL_STORE_UNAVAILABLE')
  }

  async read(): Promise<string> {
    throw new CredentialError('CREDENTIAL_UNAVAILABLE')
  }

  async readMany(): Promise<ReadonlyMap<string, string>> {
    return new Map()
  }

  async remove(): Promise<void> {}

  clearCache(): void {}
}

/**
 * The supported store of this OS. Windows: DPAPI (CurrentUser) files under Application Storage.
 * Other systems are not supported yet (B08 ships only platforms with evidence), so their keys are refused.
 */
export function defaultCredentialStore(root: string, platform: NodeJS.Platform = process.platform): CredentialStore {
  if (platform === 'win32')
    return new ProtectedFileCredentialStore(join(root, 'credentials'), {
      protect: bytes => windowsDataProtection('Protect', bytes),
      unprotect: bytes => windowsDataProtection('Unprotect', bytes),
      unprotectBatch: payloads => windowsDataProtectionBatch(payloads),
    })
  return new UnavailableCredentialStore()
}
