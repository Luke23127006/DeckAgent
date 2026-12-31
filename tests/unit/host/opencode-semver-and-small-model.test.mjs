/**
 * Tests: OpenCode semver support probe, runtime availability detection, same-provider and dual-provider utility
 * model configuration with safe configuration audit, environment key isolation and secret redaction, and Azure
 * provider SDK mapping.
 * Environment: Node test runner against compiled Host modules; temporary folders and a fake OpenCode CLI script
 * passed through launcherArgs. No real CLI, provider, network or database runs.
 * Fault check: rejecting supported semver minors, mutating the pinned fake-CLI match, omitting the small provider,
 * leaking either key into encoded configuration or stderr, allowing an unexpected provider, or mapping Azure to
 * the wrong SDK makes the matching assertion fail.
 * Run: `pnpm build && node --test tests/unit/host/opencode-semver-and-small-model.test.mjs` or `pnpm test:unit`.
 * Expected values source: Wave 3 Task 03 OpenCode semver, Azure, and small_model requirements.
 */
import assert from 'node:assert/strict'
import { mkdtemp, readFile, rm, writeFile } from 'node:fs/promises'
import { tmpdir } from 'node:os'
import { join } from 'node:path'
import test from 'node:test'
import {
  encodeConfiguration,
  isSupportedOpenCodeVersion,
  isolatedEnvironment,
  runtimeConfiguration,
  safeConfiguration,
} from '../../../apps/host/lib/types/runtimes/opencode/config.js'
import { OpenCodeAgentRuntime } from '../../../apps/host/lib/types/runtimes/opencode/index.js'
import {
  UnsupportedProviderError,
  providerConfiguration,
} from '../../../apps/host/lib/types/runtimes/opencode/provider.js'
import { boundStderrTail, redactSecrets } from '../../../apps/host/lib/types/runtimes/opencode/redact.js'
import { createStreamTracker } from '../../../apps/host/lib/types/runtimes/opencode/stream-tracker.js'

const mainSettings = {
  provider: 'main',
  protocol: 'chat-completions',
  baseUrl: 'https://api.example.com/v1/',
  model: 'big-model',
  key: 'sk-main-secret-123456',
  capabilities: {
    contextWindow: 128_000,
    maxOutputTokens: 16_384,
    supportsVision: true,
    supportsReasoning: false,
  },
}

test('isSupportedOpenCodeVersion accepts 1.19+ minors below 2.0.0 and ignores prerelease or whitespace', () => {
  for (const value of ['1.19.0', '1.19.5', '1.20.0', '1.99.99', '1.19.0-beta.1', '  1.19.5\n', '1.19.0+build.7'])
    assert.equal(isSupportedOpenCodeVersion(value), true, value)
  for (const value of ['1.18.9', '1.18.99-rc.1', '2.0.0', '0.99.0', '', '   ', 'v1.19.5', '1.19', 'nonsense'])
    assert.equal(isSupportedOpenCodeVersion(value), false, value)
})

test('same-provider utility model adds models.small and keeps a single provider and key', () => {
  const utility = {
    ...mainSettings,
    baseUrl: 'https://api.example.com/v1',
    model: 'small-model',
  }
  const config = runtimeConfiguration({ ...mainSettings, utilityProvider: utility })
  assert.deepEqual(config.enabled_providers, ['deckagent'])
  assert.equal(config.model, 'deckagent/selected')
  assert.equal(config.small_model, 'deckagent/small')
  assert.deepEqual(Object.keys(config.provider), ['deckagent'])
  assert.equal(config.provider.deckagent.models.selected.id, 'big-model')
  assert.equal(config.provider.deckagent.models.small.id, 'small-model')
  assert.equal(config.provider.deckagent.options.apiKey.includes('sk-main-secret-123456'), false)

  const encoded = encodeConfiguration(config)
  assert.equal(encoded.includes('sk-main-secret-123456'), false)
  assert.ok(encoded.includes('"apiKey":"{env:DECKAGENT_PROVIDER_KEY}"'))
  assert.equal(encoded.includes('{env:DECKAGENT_SMALL_PROVIDER_KEY}'), false)
  const resolved = JSON.parse(encoded.replaceAll('{env:DECKAGENT_PROVIDER_KEY}', mainSettings.key))
  assert.equal(safeConfiguration(resolved, config), true)
  assert.equal(safeConfiguration({ ...resolved, small_model: 'deckagent/selected' }, config), false)
  assert.equal(safeConfiguration({ ...resolved, enabled_providers: ['deckagent', 'deckagent_small'] }, config), false)
})

test('dual-provider utility uses deckagent_small, its own key environment variable, and accepts only expected providers', () => {
  const utility = {
    provider: 'utility',
    protocol: 'anthropic-messages',
    baseUrl: 'https://utility.example.com/v1',
    model: 'small-model',
    key: 'sk-utility-secret-654321',
  }
  const config = runtimeConfiguration({ ...mainSettings, utilityProvider: utility })
  assert.deepEqual(config.enabled_providers, ['deckagent', 'deckagent_small'])
  assert.equal(config.model, 'deckagent/selected')
  assert.equal(config.small_model, 'deckagent_small/small')
  assert.deepEqual(Object.keys(config.provider), ['deckagent', 'deckagent_small'])
  assert.equal(config.provider.deckagent.models.selected.id, 'big-model')
  assert.equal(config.provider.deckagent_small.npm, '@ai-sdk/anthropic')
  assert.equal(config.provider.deckagent_small.models.small.id, 'small-model')
  assert.match(config.provider.deckagent_small.options.apiKey, /^__DECKAGENT_SMALL_KEY_[0-9a-f]{32}__$/)
  assert.equal(config.provider.deckagent_small.options.baseURL, 'https://utility.example.com/v1')

  const encoded = encodeConfiguration(config)
  assert.equal(encoded.includes(mainSettings.key), false)
  assert.equal(encoded.includes(utility.key), false)
  assert.ok(encoded.includes('"apiKey":"{env:DECKAGENT_PROVIDER_KEY}"'))
  assert.ok(encoded.includes('"apiKey":"{env:DECKAGENT_SMALL_PROVIDER_KEY}"'))
  const resolved = JSON.parse(
    encoded
      .replaceAll('{env:DECKAGENT_PROVIDER_KEY}', mainSettings.key)
      .replaceAll('{env:DECKAGENT_SMALL_PROVIDER_KEY}', utility.key),
  )
  assert.equal(safeConfiguration(resolved, config), true)
  assert.equal(safeConfiguration({ ...resolved, provider: { ...resolved.provider, extra: {} } }, config), false)
  assert.equal(safeConfiguration({ ...resolved, provider: { deckagent: resolved.provider.deckagent } }, config), false)
  assert.equal(safeConfiguration({ ...resolved, small_model: 'deckagent/selected' }, config), false)
  assert.equal(safeConfiguration(undefined, config), false)

  const differentKey = runtimeConfiguration({
    ...mainSettings,
    utilityProvider: { ...mainSettings, model: 'small-model', key: 'sk-other-secret-999999' },
  })
  assert.deepEqual(differentKey.enabled_providers, ['deckagent', 'deckagent_small'])
  assert.equal(differentKey.small_model, 'deckagent_small/small')

  const folders = { home: 'h', config: 'c', cache: 'k', data: 'd', state: 's', work: 'w' }
  const env = isolatedEnvironment(folders, encoded, mainSettings.key, 'mcp-token', utility.key)
  assert.equal(env.DECKAGENT_PROVIDER_KEY, mainSettings.key)
  assert.equal(env.DECKAGENT_SMALL_PROVIDER_KEY, utility.key)
  assert.equal(env.OPENCODE_CONFIG_CONTENT, encoded)
  assert.equal(env.DECKAGENT_MCP_TOKEN, 'mcp-token')
  assert.equal(isolatedEnvironment(folders, '{}', mainSettings.key).DECKAGENT_SMALL_PROVIDER_KEY, undefined)
})

test('utility provider key is redacted from stream errors and bounded stderr tails', () => {
  const utilityKey = 'utilityKeySecret123456'
  const secrets = [mainSettings.key, utilityKey]
  const redacted = redactSecrets(
    `main=${mainSettings.key} utility=${utilityKey} Authorization: Bearer ${utilityKey}`,
    secrets,
  )
  assert.equal(redacted.includes(mainSettings.key), false)
  assert.equal(redacted.includes(utilityKey), false)
  assert.ok(redacted.includes('[REDACTED]'))

  const tail = boundStderrTail(`first ${mainSettings.key}\nsecond ${utilityKey}`, secrets)
  assert.equal(tail.includes(mainSettings.key), false)
  assert.equal(tail.includes(utilityKey), false)

  const tracker = createStreamTracker({ emit: async () => {} }, () => {}, undefined, undefined, secrets)
  tracker.onLine({ type: 'step_start', sessionID: 'ses_secret', part: { messageID: 'msg_1' } })
  tracker.onLine({
    type: 'error',
    sessionID: 'ses_secret',
    error: { name: utilityKey, data: { statusCode: 400, message: `bad ${mainSettings.key}` } },
  })
  const attempt = tracker.classify(
    { startFailed: false, code: 0, malformed: false, killed: false, stdout: '', stderr: `stderr ${utilityKey}` },
    false,
    false,
    false,
  )
  assert.equal(attempt.runResult.status, 'failed')
  assert.equal(attempt.runResult.error.detail.errorType, '[REDACTED]')
  const serialized = JSON.stringify(attempt.runResult)
  assert.equal(serialized.includes(mainSettings.key), false)
  assert.equal(serialized.includes(utilityKey), false)
  assert.ok(attempt.runResult.error.detail.stderrTail.includes('[REDACTED]'))
})

test('providerConfiguration maps Azure to @ai-sdk/azure with apiVersion and reasoning options', () => {
  const settings = {
    provider: 'azure',
    protocol: 'azure',
    baseUrl: 'https://resource.openai.azure.com/openai/',
    apiVersion: '2024-10-21',
    model: 'gpt-4o',
    key: 'sk-azure-key-123456',
    reasoningEffort: 'high',
    capabilities: {
      contextWindow: 128_000,
      maxOutputTokens: 16_384,
      supportsVision: true,
      supportsReasoning: true,
    },
  }
  const config = providerConfiguration(settings)
  assert.equal(config.deckagent.npm, '@ai-sdk/azure')
  assert.equal(config.deckagent.options.baseURL, 'https://resource.openai.azure.com/openai')
  assert.equal(config.deckagent.options.apiVersion, '2024-10-21')
  assert.equal(config.deckagent.models.selected.id, 'gpt-4o')
  assert.deepEqual(config.deckagent.models.selected.options, { reasoningEffort: 'high' })
  assert.equal(JSON.stringify(config).includes(settings.key), false)

  const noVersion = providerConfiguration({ ...settings, apiVersion: undefined })
  assert.equal(noVersion.deckagent.options.apiVersion, undefined)
  assert.equal(noVersion.deckagent.npm, '@ai-sdk/azure')
  assert.equal(runtimeConfiguration(settings).provider.deckagent.npm, '@ai-sdk/azure')
  assert.throws(
    () => providerConfiguration({ ...settings, key: undefined }),
    error => error instanceof UnsupportedProviderError,
  )
})

test('OpenCodeAgentRuntime probes semver, reports detectedVersion, and exposes BYOK metadata', async t => {
  const dir = await mkdtemp(join(tmpdir(), 'deckagent-opencode-semver-'))
  t.after(() => rm(dir, { recursive: true, force: true }))
  const script = join(dir, 'version-cli.mjs')
  const versionFile = join(dir, 'version.txt')
  await writeFile(
    script,
    [
      "import { readFileSync } from 'node:fs'",
      'const [versionFile] = process.argv.slice(2)',
      "if (process.argv.includes('--version')) {",
      "  process.stdout.write(readFileSync(versionFile, 'utf8'))",
      '  process.exit(0)',
      '}',
      'process.exit(64)',
    ].join('\n'),
  )
  const bindings = {
    binding: () => undefined,
    bind: () => {},
    unbind: () => {},
    lastCompletedRequestId: () => undefined,
  }
  const runtime = new OpenCodeAgentRuntime(process.execPath, join(dir, 'runtime'), bindings, {
    launcherArgs: [script, versionFile],
  })
  assert.equal(runtime.kind, 'byok')
  assert.equal(runtime.label, 'OpenCode (API Keys)')
  assert.deepEqual(await runtime.authProbe(), { status: 'not-applicable' })

  await writeFile(versionFile, '1.20.3\n')
  assert.deepEqual(await runtime.availability(), {
    available: true,
    detail: { executablePath: process.execPath, version: '1.20.3' },
  })

  await writeFile(versionFile, '1.18.9\n')
  const unsupported = await runtime.rescan()
  assert.equal(unsupported.available, false)
  assert.equal(unsupported.code, 'RUNTIME_VERSION_UNSUPPORTED')
  assert.equal(unsupported.detail.version, '1.18.9')
  assert.equal(typeof unsupported.detail.fixHint, 'string')

  await writeFile(versionFile, '2.0.0\n')
  const nextMajor = await runtime.rescan()
  assert.equal(nextMajor.available, false)
  assert.equal(nextMajor.code, 'RUNTIME_VERSION_UNSUPPORTED')
  assert.equal(nextMajor.detail.version, '2.0.0')
})

test('OpenCodeAgentRuntime passes the utility key to the CLI environment and redacts it from failure stderr', async t => {
  const dir = await mkdtemp(join(tmpdir(), 'deckagent-opencode-small-'))
  t.after(() => rm(dir, { recursive: true, force: true }))
  const script = join(dir, 'small-cli.mjs')
  const log = join(dir, 'fixture.log')
  await writeFile(
    script,
    [
      "import { appendFileSync } from 'node:fs'",
      'const [logFile, ...args] = process.argv.slice(2)',
      'const log = entry => appendFileSync(logFile, JSON.stringify(entry) + "\\n")',
      "if (args[0] === '--version') { process.stdout.write('1.19.5\\n'); process.exit(0) }",
      "if (args[0] === 'debug' && args[1] === 'config') {",
      "  const content = process.env.OPENCODE_CONFIG_CONTENT ?? ''",
      "  const main = process.env.DECKAGENT_PROVIDER_KEY ?? ''",
      "  const small = process.env.DECKAGENT_SMALL_PROVIDER_KEY ?? ''",
      '  const resolved = JSON.parse(content.replaceAll("{env:DECKAGENT_PROVIDER_KEY}", main).replaceAll("{env:DECKAGENT_SMALL_PROVIDER_KEY}", small))',
      '  log({ command: "debug-config", hasMain: Boolean(main), hasSmall: Boolean(small) })',
      '  process.stdout.write(JSON.stringify(resolved))',
      '  process.exit(0)',
      '}',
      "if (args[0] === 'run') {",
      '  for await (const _chunk of process.stdin) {}',
      '  log({ command: "run", hasMain: Boolean(process.env.DECKAGENT_PROVIDER_KEY), hasSmall: Boolean(process.env.DECKAGENT_SMALL_PROVIDER_KEY) })',
      "  process.stderr.write('main=' + (process.env.DECKAGENT_PROVIDER_KEY ?? '') + '\\n')",
      "  process.stderr.write('utility=' + (process.env.DECKAGENT_SMALL_PROVIDER_KEY ?? '') + '\\n')",
      '  process.exit(2)',
      '}',
      'process.exit(64)',
    ].join('\n'),
  )
  const bindings = {
    binding: () => undefined,
    bind: () => {},
    unbind: () => {},
    lastCompletedRequestId: () => undefined,
  }
  const runtime = new OpenCodeAgentRuntime(process.execPath, join(dir, 'runtime'), bindings, {
    launcherArgs: [script, log],
  })
  const utilityKey = 'sk-utility-secret-654321'
  const input = {
    owner: { kind: 'chat', id: 'chat-1' },
    requestId: 'request-1',
    provider: {
      provider: 'main',
      protocol: 'chat-completions',
      baseUrl: 'http://127.0.0.1:9/v1',
      model: 'big-model',
      key: mainSettings.key,
      utilityProvider: {
        provider: 'utility',
        protocol: 'anthropic-messages',
        baseUrl: 'https://utility.example.com/v1',
        model: 'small-model',
        key: utilityKey,
      },
    },
    instructions: [],
    resources: [{ kind: 'conversation', messages: [{ role: 'user', content: 'hello' }] }],
    stepLimit: 4,
    signal: new AbortController().signal,
    onApprovalWait: () => () => {},
  }
  const result = await runtime.run(input, { emit: async () => {}, usage: () => {} })
  assert.equal(result.status, 'failed')
  assert.equal(result.error.code, 'RUNTIME_FAILED')
  assert.equal(result.error.detail.stderrTail.includes(mainSettings.key), false)
  assert.equal(result.error.detail.stderrTail.includes(utilityKey), false)
  assert.ok(result.error.detail.stderrTail.includes('[REDACTED]'))
  const entries = (await readFile(log, 'utf8'))
    .split('\n')
    .filter(Boolean)
    .map(line => JSON.parse(line))
  assert.deepEqual(entries, [
    { command: 'debug-config', hasMain: true, hasSmall: true },
    { command: 'run', hasMain: true, hasSmall: true },
  ])
})
