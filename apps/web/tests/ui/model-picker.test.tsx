// What this file checks: the model picker searches models across providers by ID and label, shows capability pills,
// warns about an unusable saved key with a Settings action, and shows the reasoning effort selector only for a model
// that supports reasoning.
// Environment: Vitest with jsdom and Testing Library. There is no network, no HTTP fake and no fake clock.
// How to run: corepack pnpm@11.28.5 --filter @deckagent/local-web exec vitest run --configLoader native tests/ui/model-picker.test.tsx
// Expected result: all tests pass. Expected values come from the Wave 1 Task 06 behavior for the model picker.
import '@testing-library/jest-dom/vitest'
import type { ModelSelection, ProviderSettings, WebSettings } from '@deckagent/host-contracts'
import { cleanup, render, screen, within } from '@testing-library/react'
import userEvent from '@testing-library/user-event'
import { useState } from 'react'
import { afterEach, expect, it, vi } from 'vitest'
import { ModelPicker } from '../../src/components/model-picker.tsx'

afterEach(() => cleanup())

const provider = (overrides: Partial<ProviderSettings> = {}): ProviderSettings => ({
  id: 'openai',
  displayName: 'OpenAI',
  protocol: 'responses',
  baseUrl: 'https://api.openai.com/v1',
  models: ['gpt-4o'],
  modelDescriptors: [
    {
      id: 'gpt-4o',
      capabilities: { contextWindow: 128_000, supportsVision: true, supportsReasoning: false },
    },
  ],
  hasKey: true,
  keyAvailable: true,
  builtIn: false,
  ...overrides,
})

const settings = (providers: readonly ProviderSettings[]): WebSettings => ({
  providers,
  providersVersion: 3,
  preferencesVersion: 2,
  persistentKeys: true,
  builtIns: [],
  runtime: { available: true },
})

function PickerHarness(props: {
  readonly settings: WebSettings
  readonly initial?: ModelSelection | undefined
  readonly onChoose?: (selection: ModelSelection) => void
  readonly onManage?: () => void
}) {
  const [selection, setSelection] = useState<ModelSelection | undefined>(props.initial)
  return (
    <ModelPicker
      settings={props.settings}
      selection={selection}
      disabled={false}
      running={false}
      chatId="chat-1"
      onChoose={next => {
        props.onChoose?.(next)
        setSelection(next)
      }}
      onManage={props.onManage ?? (() => {})}
      onAdd={() => {}}
    />
  )
}

it('searches models across providers by ID and label and shows capability pills', async () => {
  const openai = provider({
    models: ['gpt-4o', 'o3'],
    modelDescriptors: [
      { id: 'gpt-4o', capabilities: { contextWindow: 128_000, supportsVision: true } },
      {
        id: 'o3',
        label: 'o3 Reasoning',
        capabilities: {
          contextWindow: 200_000,
          supportsReasoning: true,
          reasoningOptions: ['default', 'low', 'medium', 'high'],
        },
      },
    ],
  })
  const anthropic = provider({
    id: 'anthropic',
    displayName: 'Anthropic',
    protocol: 'anthropic-messages',
    baseUrl: 'https://api.anthropic.com/v1',
    models: ['claude-3-5'],
    modelDescriptors: [{ id: 'claude-3-5', label: 'Sonnet 3.5' }],
  })
  const user = userEvent.setup()
  render(
    <PickerHarness settings={settings([openai, anthropic])} initial={{ provider: 'anthropic', model: 'claude-3-5' }} />,
  )
  await user.click(screen.getByRole('button', { name: 'Select model' }))
  const search = screen.getByRole('searchbox', { name: 'Search models' })
  await user.type(search, 'o3')
  const option = screen.getByRole('button', { name: /o3/ })
  expect(within(option).getByText('OpenAI')).toBeVisible()
  expect(within(option).getByText('Reasoning')).toBeVisible()
  expect(within(option).getByText('200K')).toBeVisible()
  expect(screen.queryByRole('button', { name: /Sonnet 3.5/ })).toBeNull()
  expect(screen.queryByRole('button', { name: /gpt-4o/ })).toBeNull()
  await user.clear(search)
  await user.type(search, 'sonnet')
  expect(screen.getByRole('button', { name: /Sonnet 3.5/ })).toBeVisible()
  expect(screen.queryByRole('button', { name: /o3/ })).toBeNull()
  await user.clear(search)
  await user.type(search, 'nothing-matches')
  expect(screen.getByText('No models match the search.')).toBeVisible()
})

it('changes the reasoning effort and clears it when the user selects a model without reasoning', async () => {
  const openai = provider({
    models: ['o3', 'gpt-4o'],
    modelDescriptors: [
      {
        id: 'o3',
        capabilities: {
          contextWindow: 200_000,
          supportsVision: true,
          supportsReasoning: true,
          reasoningOptions: ['default', 'low', 'medium', 'high'],
        },
      },
      { id: 'gpt-4o', capabilities: { contextWindow: 128_000, supportsReasoning: false } },
    ],
  })
  const onChoose = vi.fn()
  const user = userEvent.setup()
  render(
    <PickerHarness settings={settings([openai])} initial={{ provider: 'openai', model: 'o3' }} onChoose={onChoose} />,
  )
  const effort = screen.getByRole('combobox', { name: 'Reasoning effort' })
  expect(effort).toHaveValue('default')
  expect(
    within(effort)
      .getAllByRole('option')
      .map(option => option.textContent),
  ).toEqual(['Default', 'Low', 'Medium', 'High'])
  await user.selectOptions(effort, 'high')
  expect(onChoose).toHaveBeenLastCalledWith({ provider: 'openai', model: 'o3', reasoningEffort: 'high' })
  await user.selectOptions(effort, 'default')
  const cleared = onChoose.mock.calls.at(-1)?.[0]
  expect(cleared).toEqual({ provider: 'openai', model: 'o3' })
  expect(Object.hasOwn(cleared as object, 'reasoningEffort')).toBe(false)
  await user.click(screen.getByRole('button', { name: 'Select model' }))
  await user.click(screen.getByRole('button', { name: /gpt-4o/ }))
  const last = onChoose.mock.calls.at(-1)?.[0]
  expect(last).toEqual({ provider: 'openai', model: 'gpt-4o' })
  expect(Object.hasOwn(last as object, 'reasoningEffort')).toBe(false)
  expect(screen.queryByRole('combobox', { name: 'Reasoning effort' })).toBeNull()
})

it('hides the reasoning effort selector for a model without reasoning support and uses default options', async () => {
  const openai = provider({
    models: ['o3'],
    modelDescriptors: [{ id: 'o3', capabilities: { contextWindow: 200_000, supportsReasoning: true } }],
  })
  render(<PickerHarness settings={settings([openai])} initial={{ provider: 'openai', model: 'o3' }} />)
  const effort = screen.getByRole('combobox', { name: 'Reasoning effort' })
  expect(
    within(effort)
      .getAllByRole('option')
      .map(option => option.textContent),
  ).toEqual(['Default', 'Low', 'Medium', 'High'])
  cleanup()
  render(<PickerHarness settings={settings([openai])} initial={{ provider: 'openai', model: 'gpt-4o' }} />)
  expect(screen.queryByRole('combobox', { name: 'Reasoning effort' })).toBeNull()
  expect(await screen.findByRole('button', { name: 'Select model' })).toBeVisible()
})

it('warns about a saved key that cannot be used and opens Settings from Fix key', async () => {
  const locked = provider({ models: ['model'], hasKey: true, keyAvailable: false })
  const onManage = vi.fn()
  const user = userEvent.setup()
  render(<PickerHarness settings={settings([locked])} onManage={onManage} />)
  await user.click(screen.getByRole('button', { name: 'Select model' }))
  expect(screen.getByText(/The saved key cannot be used/)).toBeVisible()
  await user.click(screen.getByRole('button', { name: 'Fix key' }))
  expect(onManage).toHaveBeenCalledTimes(1)
  expect(screen.queryByRole('dialog', { name: 'Providers and models' })).toBeNull()
})
