import { spawn } from 'node:child_process'
import type { PickFolderResponse } from '@deckagent/host-contracts'
import { WorkspaceError } from './workspaces.errors.ts'

export interface FolderPicker {
  pick(initialDir?: string, signal?: AbortSignal): Promise<PickFolderResponse>
  close?(): void
}

export interface FolderDialogRequest {
  readonly executable: string
  readonly args: readonly string[]
  readonly script: string
  readonly initialDir?: string
  readonly signal?: AbortSignal
}

export interface FolderDialogResult {
  readonly stdout: string
  readonly exitCode?: number | null
}

export interface FolderDialogProcess {
  readonly result: Promise<FolderDialogResult>
  kill(): void
}

export type FolderDialogRunProcess = (
  request: FolderDialogRequest,
) => FolderDialogProcess | FolderDialogResult | Promise<FolderDialogResult>

export interface WindowsFolderPickerOptions {
  readonly timeoutMs?: number
  readonly platform?: NodeJS.Platform
  readonly runProcess?: FolderDialogRunProcess
}

const pickFolderTimeoutMs = 300_000
const dialogArgs = ['-NoProfile', '-NonInteractive', '-STA', '-Command', '-'] as const

const dialogScript = String.raw`
$ErrorActionPreference = 'Stop'
[Console]::OutputEncoding = [System.Text.Encoding]::UTF8
$code = @'
using System;
using System.Runtime.InteropServices;

public static class DeckAgentFolderPicker {
  private const uint FOS_PICKFOLDERS = 0x20u;
  private const uint FOS_FORCEFILESYSTEM = 0x40u;
  private const uint FOS_PATHMUSTEXIST = 0x800u;
  private const uint FOS_NOCHANGEDIR = 0x8u;
  [ComImport, Guid("42f85136-db7e-439c-85f1-e4075d135fc8"), InterfaceType(ComInterfaceType.InterfaceIsIUnknown)]
  public interface IFileOpenDialog {
    [PreserveSig] int Show(IntPtr parent);
    void SetFileTypes(uint cFileTypes, IntPtr rgFilterSpec);
    void SetFileTypeIndex(uint iFileType);
    void GetFileTypeIndex(out uint piFileType);
    void Advise(IntPtr pfde, out uint pdwCookie);
    void Unadvise(uint dwCookie);
    void SetOptions(uint fos);
    void GetOptions(out uint pfos);
    void SetDefaultFolder(IntPtr psi);
    void SetFolder(IntPtr psi);
    void GetFolder(out IntPtr ppsi);
    void GetCurrentSelection(out IntPtr ppsi);
    void SetFileName([MarshalAs(UnmanagedType.LPWStr)] string pszName);
    void GetFileName([MarshalAs(UnmanagedType.LPWStr)] out string pszName);
    void SetTitle([MarshalAs(UnmanagedType.LPWStr)] string pszTitle);
    void SetOkButtonLabel([MarshalAs(UnmanagedType.LPWStr)] string pszText);
    void SetFileNameLabel([MarshalAs(UnmanagedType.LPWStr)] string pszLabel);
    void GetResult(out IntPtr ppsi);
    void AddPlace(IntPtr psi, int fdap);
    void SetDefaultExtension([MarshalAs(UnmanagedType.LPWStr)] string pszDefaultExtension);
    void Close(int hr);
    void SetClientGuid(ref Guid guid);
    void ClearClientData();
    void SetFilter(IntPtr pFilter);
  }
  [ComImport, Guid("43826d1e-e718-42ee-bc55-a1e261c37bfe"), InterfaceType(ComInterfaceType.InterfaceIsIUnknown)]
  public interface IShellItem {
    void BindToHandler(IntPtr pbc, ref Guid bhid, ref Guid riid, out IntPtr ppv);
    void GetParent(out IntPtr ppsi);
    void GetDisplayName(uint sigdnName, [MarshalAs(UnmanagedType.LPWStr)] out string ppszName);
    void GetAttributes(uint sfgaoMask, out uint psfgaoAttribs);
    void Compare(IntPtr psi, uint hint, out int piOrder);
  }
  [DllImport("shell32.dll", CharSet = CharSet.Unicode, PreserveSig = false)]
  private static extern void SHCreateItemFromParsingName(string pszPath, IntPtr pbc, ref Guid riid, [MarshalAs(UnmanagedType.Interface)] out IShellItem ppv);
  public static string Pick(string initialPath) {
    object shell = Activator.CreateInstance(Type.GetTypeFromCLSID(new Guid("DC1C5A9C-E88A-4dde-A5A1-60F82A20AEF7")));
    IFileOpenDialog dialog = (IFileOpenDialog)shell;
    uint options;
    dialog.GetOptions(out options);
    dialog.SetOptions(options | FOS_PICKFOLDERS | FOS_FORCEFILESYSTEM | FOS_PATHMUSTEXIST | FOS_NOCHANGEDIR);
    dialog.SetTitle("Select a project folder");
    if (!string.IsNullOrEmpty(initialPath)) {
      Guid riid = new Guid("43826d1e-e718-42ee-bc55-a1e261c37bfe");
      IShellItem folder;
      SHCreateItemFromParsingName(initialPath, IntPtr.Zero, ref riid, out folder);
      dialog.SetFolder(folder);
    }
    int hr = dialog.Show(IntPtr.Zero);
    if (hr == 0x800704C7) return null;
    if (hr != 0) Marshal.ThrowExceptionForHR(hr);
    IntPtr itemPtr;
    dialog.GetResult(out itemPtr);
    IShellItem item = (IShellItem)Marshal.GetObjectForIUnknown(itemPtr);
    string path;
    item.GetDisplayName(0x80058000u, out path);
    return path;
  }
}
'@
try {
  Add-Type -TypeDefinition $code -Language CSharp
  $picked = [DeckAgentFolderPicker]::Pick([Environment]::GetEnvironmentVariable('DECKAGENT_INITIAL_DIR'))
  if ($picked) { [Console]::Out.Write($picked) }
} catch {
  Add-Type -AssemblyName System.Windows.Forms
  $dialog = New-Object System.Windows.Forms.FolderBrowserDialog
  $dialog.ShowNewFolderButton = $true
  $initial = [Environment]::GetEnvironmentVariable('DECKAGENT_INITIAL_DIR')
  if ($initial -and (Test-Path -LiteralPath $initial)) { $dialog.SelectedPath = $initial }
  if ($dialog.ShowDialog() -eq [System.Windows.Forms.DialogResult]::OK) { [Console]::Out.Write($dialog.SelectedPath) }
}
`

function spawnDialog(request: FolderDialogRequest): FolderDialogProcess {
  const env: NodeJS.ProcessEnv = { ...process.env }
  if (request.initialDir === undefined) delete env.DECKAGENT_INITIAL_DIR
  else env.DECKAGENT_INITIAL_DIR = request.initialDir
  let child: ReturnType<typeof spawn>
  try {
    child = spawn(request.executable, [...request.args], {
      env,
      windowsHide: true,
      stdio: ['pipe', 'pipe', 'ignore'],
    })
  } catch (error) {
    return { result: Promise.reject(error), kill: () => {} }
  }
  let killed = false
  const kill = () => {
    if (killed) return
    killed = true
    child.kill()
  }
  const result = new Promise<FolderDialogResult>((resolve, reject) => {
    let stdout = ''
    child.stdout?.setEncoding('utf8')
    child.stdout?.on('data', chunk => {
      stdout += String(chunk)
    })
    child.once('error', reject)
    child.once('close', exitCode => resolve({ stdout, exitCode }))
    child.stdin?.on('error', () => {})
    child.stdin?.end(request.script, 'utf8')
  })
  return { result, kill }
}

function isRecord(value: unknown): value is Record<string, unknown> {
  return !!value && typeof value === 'object' && !Array.isArray(value)
}

function isPromiseLike(value: unknown): value is PromiseLike<unknown> {
  return isRecord(value) && typeof value.then === 'function'
}

function processPromise(value: Record<string, unknown>): PromiseLike<unknown> | undefined {
  for (const key of ['result', 'promise', 'completion', 'done', 'wait']) {
    const candidate = value[key]
    if (isPromiseLike(candidate)) return candidate
  }
  return undefined
}

function normalizeResult(value: unknown): FolderDialogResult {
  if (typeof value === 'string') return { stdout: value }
  if (!isRecord(value) || typeof value.stdout !== 'string')
    throw new WorkspaceError('PICKER_UNAVAILABLE', 'The folder picker is not available')
  return {
    stdout: value.stdout,
    ...(typeof value.exitCode === 'number' || value.exitCode === null ? { exitCode: value.exitCode } : {}),
  }
}

function asProcess(value: unknown): FolderDialogProcess {
  if (isRecord(value)) {
    const kill = value.kill
    const result = processPromise(value)
    if (typeof kill === 'function' && result)
      return {
        result: Promise.resolve(result).then(normalizeResult),
        kill: () => {
          kill.call(value)
        },
      }
  }
  if (isPromiseLike(value))
    return {
      result: Promise.resolve(value).then(normalizeResult),
      kill: () => {},
    }
  return {
    result: Promise.resolve(normalizeResult(value)),
    kill: () => {},
  }
}

export function createWindowsFolderPicker(options: WindowsFolderPickerOptions = {}): FolderPicker {
  const timeoutMs =
    typeof options.timeoutMs === 'number' && Number.isFinite(options.timeoutMs) && options.timeoutMs > 0
      ? options.timeoutMs
      : pickFolderTimeoutMs
  const platform = options.platform ?? process.platform
  const runProcess = options.runProcess ?? spawnDialog
  let busy = false
  let closed = false
  let active: { readonly kill: () => void; readonly cancel: () => void } | undefined

  return {
    async pick(initialDir, signal): Promise<PickFolderResponse> {
      if (platform !== 'win32' || closed)
        throw new WorkspaceError('PICKER_UNAVAILABLE', 'The folder picker is not available')
      if (busy) throw new WorkspaceError('PICKER_BUSY', 'A folder picker is already open')
      if (signal?.aborted) return { cancelled: true }
      busy = true
      const controller = new AbortController()
      const request: FolderDialogRequest = {
        executable: 'powershell.exe',
        args: dialogArgs,
        script: dialogScript,
        signal: controller.signal,
        ...(initialDir === undefined ? {} : { initialDir }),
      }
      let child: FolderDialogProcess | undefined
      let cancelled = false
      let killCalled = false
      let settleCancel: (() => void) | undefined
      const cancellation = new Promise<{ readonly cancelled: true }>(resolve => {
        settleCancel = () => resolve({ cancelled: true })
      })
      const killChild = () => {
        if (!child || killCalled) return
        killCalled = true
        child.kill()
      }
      const cancel = () => {
        killChild()
        if (cancelled) return
        cancelled = true
        settleCancel?.()
      }
      const onAbort = () => {
        controller.abort()
      }
      signal?.addEventListener('abort', onAbort, { once: true })
      const timer = setTimeout(() => {
        controller.abort()
      }, timeoutMs)
      controller.signal.addEventListener('abort', cancel, { once: true })
      active = { kill: killChild, cancel }

      try {
        let started: unknown
        try {
          started = runProcess(request)
        } catch {
          throw new WorkspaceError('PICKER_UNAVAILABLE', 'The folder picker is not available')
        }
        child = asProcess(started)
        if (closed || controller.signal.aborted) cancel()
        const result = await Promise.race([
          child.result.then(value => ({ kind: 'result' as const, value })),
          cancellation.then(value => ({ kind: 'cancelled' as const, value })),
        ])
        if (result.kind === 'cancelled' || cancelled) return { cancelled: true }
        const normalized = normalizeResult(result.value)
        if (normalized.exitCode !== undefined && normalized.exitCode !== 0 && normalized.exitCode !== null)
          throw new WorkspaceError('PICKER_UNAVAILABLE', 'The folder picker is not available')
        const folder = normalized.stdout
          .replace(/^\uFEFF/, '')
          .replace(/[\r\n]+$/, '')
          .trim()
        if (!folder) return { cancelled: true }
        if (folder.length > 4096 || folder.includes('\0'))
          throw new WorkspaceError('PICKER_UNAVAILABLE', 'The folder picker is not available')
        return { cancelled: false, folder }
      } catch (error) {
        if (cancelled) return { cancelled: true }
        if (error instanceof WorkspaceError) throw error
        throw new WorkspaceError('PICKER_UNAVAILABLE', 'The folder picker is not available')
      } finally {
        clearTimeout(timer)
        signal?.removeEventListener('abort', onAbort)
        controller.signal.removeEventListener('abort', cancel)
        active = undefined
        busy = false
      }
    },
    close(): void {
      closed = true
      active?.kill()
      active?.cancel()
    },
  }
}
