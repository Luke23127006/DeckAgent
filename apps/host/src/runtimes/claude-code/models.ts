import { constants } from 'node:fs'
import { access, stat } from 'node:fs/promises'
import { delimiter, isAbsolute, join } from 'node:path'
import type { ModelCapabilities, ModelDescriptor } from '@deckagent/host-contracts'

const claudeCapabilities: ModelCapabilities = {
  contextWindow: 200_000,
  maxOutputTokens: 64_000,
  supportsVision: true,
  supportsReasoning: true,
  reasoningOptions: ['default', 'low', 'medium', 'high', 'xhigh'],
}

const claudeModels: readonly ModelDescriptor[] = [
  { id: 'default', label: 'Claude Code default', capabilities: claudeCapabilities },
  { id: 'sonnet', label: 'Claude Sonnet', capabilities: claudeCapabilities },
  { id: 'opus', label: 'Claude Opus', capabilities: claudeCapabilities },
  { id: 'haiku', label: 'Claude Haiku', capabilities: claudeCapabilities },
  { id: 'claude-sonnet-4-5', label: 'Claude Sonnet 4.5', capabilities: claudeCapabilities },
  { id: 'claude-opus-4-5', label: 'Claude Opus 4.5', capabilities: claudeCapabilities },
  { id: 'claude-haiku-4-5', label: 'Claude Haiku 4.5', capabilities: claudeCapabilities },
]

/** Curated subscription models of Claude Code. Ids are stable CLI aliases or model names. */
export function claudeCodeModels(): readonly ModelDescriptor[] {
  return claudeModels
}

function pathNames(): readonly string[] {
  return process.platform === 'win32' ? ['claude.exe', 'claude.cmd', 'claude'] : ['claude']
}

/** Candidate locations for the Claude Code CLI, in the order the runtime checks them. */
export function claudeSearchLocations(env: NodeJS.ProcessEnv = process.env, configured?: string): readonly string[] {
  const locations: string[] = []
  const configuredValue = configured?.trim() || env.DECKAGENT_CLAUDE?.trim()
  if (configuredValue) locations.push(configuredValue)
  if (env.USERPROFILE) locations.push(join(env.USERPROFILE, '.local', 'bin', 'claude.exe'))
  const pathValue = env.PATH ?? env.Path ?? ''
  for (const folder of pathValue.split(delimiter).filter(Boolean))
    for (const name of pathNames()) locations.push(join(folder, name))
  return locations.length > 0 ? [...new Set(locations)] : ['PATH']
}

async function isExecutableFile(candidate: string): Promise<boolean> {
  if (!isAbsolute(candidate)) return false
  try {
    if (!(await stat(candidate)).isFile()) return false
    if (process.platform !== 'win32') await access(candidate, constants.X_OK)
    return true
  } catch {
    return false
  }
}

/** Finds Claude Code from an override, the environment, the native installer folder or PATH. */
export async function findClaudeExecutable(
  configured?: string,
  env: NodeJS.ProcessEnv = process.env,
): Promise<string | undefined> {
  for (const candidate of claudeSearchLocations(env, configured))
    if (await isExecutableFile(candidate)) return candidate
  return undefined
}
