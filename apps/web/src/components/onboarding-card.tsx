import { Check, Circle, FolderPlus, Plus, RefreshCw, X } from 'lucide-react'
import { useState } from 'react'
import type { FormEvent, ReactNode } from 'react'
import { useLocation, useNavigate } from 'react-router'
import { useToast } from '../contexts/toast-context.tsx'
import { useChats } from '../hooks/use-chats.ts'
import { useRuntimeCheck } from '../hooks/use-diagnostics.ts'
import { usePreferences, usePreferencesMutation } from '../hooks/use-preferences.ts'
import { useSettings } from '../hooks/use-settings.ts'
import { useWorkspaceChange, useWorkspaces, workspaceFailure } from '../hooks/use-workspaces.ts'
import { onboardingText as text, workspaceErrorText } from '../text.ts'
import { Button } from './ui/button.tsx'
import { Dialog } from './ui/dialog.tsx'

export interface OnboardingCardProps {
  /** Puts the starter prompt into the Composer and focuses its text field. */
  readonly onStarterPrompt?: (prompt: string) => void
}

function screenBackground(pathname: string): string {
  return /^\/(chats\/[^/?#]+)?$/.test(pathname) ? pathname : '/'
}

/** One row of the first-run checklist: mark, label and live status, with an optional action. */
function ChecklistStep(props: {
  readonly id: string
  readonly label: string
  readonly status: string
  readonly done: boolean
  readonly children?: ReactNode
}) {
  return (
    <li
      data-onboarding-step={props.id}
      data-state={props.done ? 'done' : 'pending'}
      className="flex flex-wrap items-center gap-2 rounded-md border border-border bg-background px-3 py-2"
    >
      {props.done ? (
        <Check size={15} strokeWidth={1.75} aria-hidden className="shrink-0 text-(--ok)" />
      ) : (
        <Circle size={15} strokeWidth={1.75} aria-hidden className="shrink-0 text-muted-foreground" />
      )}
      <span className="min-w-0 flex-1 text-sm font-medium">{props.label}</span>
      <span className="text-xs text-muted-foreground">{props.status}</span>
      {props.children}
    </li>
  )
}

/**
 * The first-run onboarding card: a live checklist from the current settings and workspaces, plus the zero-state
 * starter prompt cards on an empty workspace. The user can dismiss it, and the Host keeps that choice.
 */
export function OnboardingCard(props: OnboardingCardProps) {
  const preferences = usePreferences()
  const settings = useSettings()
  const workspaces = useWorkspaces()
  const chats = useChats()
  const preferencesMutation = usePreferencesMutation()
  const runtimeCheck = useRuntimeCheck()
  const workspaceChange = useWorkspaceChange()
  const toast = useToast()
  const navigate = useNavigate()
  const location = useLocation()
  const [folderOpen, setFolderOpen] = useState(false)
  const [folder, setFolder] = useState('')

  const current = preferences.data
  const web = settings.data
  const list = workspaces.data
  const chatList = chats.data

  if (!current || !web || !list || !chatList) return null
  if (current.onboardingDismissed === true) return null

  const cliReady = (web.runtimes ?? []).some(
    runtime => runtime.kind === 'cli-subscription' && runtime.available && runtime.authStatus === 'ok',
  )
  const byokReady = web.providers.some(
    provider => provider.models.length > 0 && !(provider.hasKey && !provider.keyAvailable),
  )
  const runtimeReady = web.runtime.available || cliReady
  const providerReady = byokReady || cliReady
  const folderReady = list.workspaces.some(item => item.folder !== null && item.folder !== '')
  const emptyWorkspace = chatList.length === 0
  if (runtimeReady && providerReady && !emptyWorkspace) return null

  function dismiss() {
    if (!current) return
    preferencesMutation.mutate(
      { change: { onboardingDismissed: true }, version: current.version },
      {
        onError: () => {
          toast.push({ kind: 'error', title: text.dismissFailed })
        },
      },
    )
  }

  function openSettings(section: 'models') {
    navigate(
      { pathname: `/settings/${section}`, hash: location.hash },
      { state: { background: screenBackground(location.pathname) } },
    )
  }

  function startWithPrompt(prompt: string) {
    if (props.onStarterPrompt) {
      props.onStarterPrompt(prompt)
      return
    }
    const input = document.querySelector<HTMLTextAreaElement>('.composer textarea')
    if (!input) return
    input.value = prompt
    input.focus()
    input.dispatchEvent(new Event('input', { bubbles: true }))
  }

  async function addFolder(event: FormEvent<HTMLFormElement>) {
    event.preventDefault()
    if (!list) return
    const value = folder.trim()
    if (!value) return
    try {
      await workspaceChange.mutateAsync({ kind: 'add', folder: value, expectedVersion: list.version })
      setFolder('')
      setFolderOpen(false)
    } catch (error) {
      const failure = workspaceFailure(error)
      toast.push({ kind: 'error', title: workspaceErrorText(failure.code, failure.detail) })
    }
  }

  return (
    <section
      aria-labelledby="onboarding-title"
      data-slot="onboarding-card"
      className="mt-5 grid gap-3 rounded-lg border border-edge bg-card p-4 text-left shadow-pop"
    >
      <header className="flex items-start justify-between gap-3">
        <div className="grid gap-1">
          <h2 id="onboarding-title" className="m-0 text-base font-semibold">
            {text.heading}
          </h2>
          <p className="m-0 text-xs text-muted-foreground">{text.intro}</p>
        </div>
        <Button type="button" variant="ghost" size="compact" disabled={preferencesMutation.isPending} onClick={dismiss}>
          {text.dismiss}
        </Button>
      </header>
      <ol className="m-0 grid list-none gap-1.5 p-0">
        <ChecklistStep
          id="runtime"
          label={text.steps.runtime.label}
          status={runtimeReady ? text.steps.runtime.ready : text.steps.runtime.pending}
          done={runtimeReady}
        >
          {!runtimeReady && (
            <Button
              type="button"
              variant="default"
              size="compact"
              disabled={runtimeCheck.isPending}
              onClick={() => runtimeCheck.mutate()}
            >
              <RefreshCw size={13} strokeWidth={1.75} aria-hidden />
              {text.rescanRuntime}
            </Button>
          )}
        </ChecklistStep>
        <ChecklistStep
          id="provider"
          label={text.steps.provider.label}
          status={providerReady ? text.steps.provider.ready : text.steps.provider.pending}
          done={providerReady}
        >
          {!providerReady && (
            <Button type="button" variant="primary" size="compact" onClick={() => openSettings('models')}>
              <Plus size={13} strokeWidth={1.75} aria-hidden />
              {text.addProvider}
            </Button>
          )}
        </ChecklistStep>
        <ChecklistStep
          id="workspace"
          label={text.steps.workspace.label}
          status={folderReady ? text.steps.workspace.ready : text.steps.workspace.pending}
          done={folderReady}
        >
          {!folderReady && (
            <Button type="button" variant="default" size="compact" onClick={() => setFolderOpen(true)}>
              <FolderPlus size={13} strokeWidth={1.75} aria-hidden />
              {text.chooseFolder}
            </Button>
          )}
        </ChecklistStep>
      </ol>
      {emptyWorkspace && (
        <div className="grid gap-2">
          <h3 className="m-0 text-xs font-semibold text-muted-foreground">{text.startersHeading}</h3>
          <div className="grid grid-cols-2 gap-2 narrow:grid-cols-1" data-slot="starter-prompts">
            {text.starterPrompts.map(prompt => (
              <Button
                key={prompt}
                type="button"
                variant="default"
                className="h-auto min-h-9.5 justify-start py-2 text-left font-normal whitespace-normal"
                onClick={() => startWithPrompt(prompt)}
              >
                {prompt}
              </Button>
            ))}
          </div>
        </div>
      )}
      {folderOpen && (
        <Dialog
          open={true}
          onClose={() => setFolderOpen(false)}
          aria-labelledby="onboarding-folder-title"
          onCancel={event => {
            event.preventDefault()
            setFolderOpen(false)
          }}
        >
          <form className="grid gap-3 p-5 narrow:p-4" onSubmit={event => void addFolder(event)}>
            <header className="flex items-center justify-between gap-3">
              <h2 id="onboarding-folder-title" className="m-0 text-base font-semibold">
                {text.chooseFolderHeading}
              </h2>
              <Button
                type="button"
                variant="close"
                size="icon"
                aria-label={text.close}
                title={text.close}
                onClick={() => setFolderOpen(false)}
              >
                <X size={16} strokeWidth={1.5} aria-hidden />
              </Button>
            </header>
            <label className="grid gap-1.5 text-sm font-medium">
              <span>{text.folderLabel}</span>
              <input
                value={folder}
                onChange={event => setFolder(event.target.value)}
                placeholder={text.folderPlaceholder}
                autoComplete="off"
                spellCheck={false}
              />
            </label>
            <div className="flex justify-end gap-2">
              <Button type="button" variant="default" onClick={() => setFolderOpen(false)}>
                {text.cancel}
              </Button>
              <Button type="submit" variant="primary" disabled={workspaceChange.isPending || !folder.trim()}>
                {text.addFolder}
              </Button>
            </div>
          </form>
        </Dialog>
      )}
    </section>
  )
}
