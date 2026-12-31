import { constants } from 'node:fs'
import { access, stat } from 'node:fs/promises'
import { delimiter, isAbsolute, join } from 'node:path'
import type { ModelCapabilities, ModelDescriptor } from '@deckagent/host-contracts'

const codexCapabilities: ModelCapabilities = {
  contextWindow: 200_000,
  maxOutputTokens: 32_768,
  supportsReasoning: true,
  reasoningOptions: ['default', 'off', 'minimal', 'low', 'medium', 'high', 'xhigh'],
}

const curatedCodexModels: readonly ModelDescriptor[] = [
  { id: 'default', label: 'Codex default', capabilities: codexCapabilities },
  { id: 'gpt-5.4', label: 'GPT-5.4', capabilities: codexCapabilities },
  { id: 'gpt-5.4-mini', label: 'GPT-5.4 mini', capabilities: codexCapabilities },
  { id: 'gpt-5.3-codex', label: 'GPT-5.3 Codex', capabilities: codexCapabilities },
  { id: 'gpt-5.1', label: 'GPT-5.1', capabilities: codexCapabilities },
  { id: 'gpt-5-codex', label: 'GPT-5 Codex', capabilities: codexCapabilities },
  { id: 'o3', label: 'o3', capabilities: codexCapabilities },
  { id: 'o4-mini', label: 'o4-mini', capabilities: codexCapabilities },
]

/** Curated fallback subscription models of Codex CLI when `debug models` is unavailable. */
export function codexModels(): readonly ModelDescriptor[] {
  return curatedCodexModels
}

function pathNames(): readonly string[] {
  return process.platform === 'win32' ? ['codex.exe', 'codex.cmd', 'codex'] : ['codex']
}

/** Candidate locations for the Codex CLI, in the order the runtime checks them. */
export function codexSearchLocations(env: NodeJS.ProcessEnv = process.env, configured?: string): readonly string[] {
  const locations: string[] = []
  const configuredValue = configured?.trim() || env.DECKAGENT_CODEX?.trim()
  if (configuredValue) locations.push(configuredValue)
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

/** Finds Codex from an override, DECKAGENT_CODEX or PATH. */
export async function findCodexExecutable(
  configured?: string,
  env: NodeJS.ProcessEnv = process.env,
): Promise<string | undefined> {
  for (const candidate of codexSearchLocations(env, configured)) if (await isExecutableFile(candidate)) return candidate
  return undefined
}
