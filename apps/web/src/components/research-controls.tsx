import type { ResearchSource } from '@deckagent/host-contracts'
import { X } from 'lucide-react'
import { useImperativeHandle, useState } from 'react'
import type { Ref } from 'react'
import { researchErrorCode, useResearchActions } from '../hooks/use-research.ts'
import { researchText } from '../text.ts'
import { Button } from './ui/button.tsx'
import { Dialog } from './ui/dialog.tsx'

/** The command that opens the found sources of the chat. */
export interface ResearchDialogHandle {
  openSources(): void
}

/**
 * The found sources of a chat: the passages that public research gave DeckAgent. An excerpt enters a text node only.
 * The search key is in the settings, like the key of a model provider.
 */
export function ResearchDialog(props: {
  readonly ref: Ref<ResearchDialogHandle>
  readonly chatId: string | undefined
}) {
  const { ref: handle } = props
  const [open, setOpen] = useState(false)
  const [status, setStatus] = useState('')
  const [sources, setSources] = useState<readonly ResearchSource[]>([])
  const actions = useResearchActions()

  useImperativeHandle(handle, () => ({
    openSources: () => {
      const id = props.chatId
      if (!id || open) return

      setSources([])
      setStatus(researchText.reading)
      setOpen(true)
      actions
        .sources(id)
        .then(values => {
          setSources(values)
          setStatus(values.length ? researchText.found : researchText.none)
        })
        .catch((error: unknown) => setStatus(researchText.errors[researchErrorCode(error)] ?? researchText.failed))
    },
  }))

  return (
    <Dialog
      open={open}
      onClose={() => setOpen(false)}
      className="research-dialog"
      aria-labelledby="research-dialog-title"
    >
      <div className="grid gap-3">
        <header className="flex items-start justify-between gap-3">
          <h2 id="research-dialog-title" className="m-0 text-base font-semibold">
            {researchText.sources}
          </h2>
          <Button
            type="button"
            variant="close"
            size="icon"
            aria-label={researchText.close}
            title={researchText.close}
            onClick={() => setOpen(false)}
          >
            <X size={16} strokeWidth={1.75} aria-hidden />
          </Button>
        </header>
        <p role="status" className="m-0 text-sm text-muted-foreground">
          {status}
        </p>
        <section className="grid gap-3">
          {sources.map(item => {
            const provider = item.provider ?? 'tavily'
            const providerLabel = researchText.sourceProviders[provider] ?? provider
            return (
              <section key={`${item.sourceId}/${item.url}`} className="grid gap-1.5">
                <div className="flex flex-wrap items-center gap-2">
                  <span
                    data-provider-badge={provider}
                    className="inline-flex items-center rounded-full border border-border bg-muted px-2 py-0.5 text-xs text-foreground"
                  >
                    {providerLabel}
                  </span>
                  <a
                    href={item.url}
                    target="_blank"
                    rel="noopener noreferrer"
                    className="min-w-0 break-all text-sm font-medium text-accent-foreground underline-offset-2 hover:underline"
                  >
                    {item.title || item.url}
                  </a>
                </div>
                <small className="text-xs text-muted-foreground">{`${item.sourceId} - ${item.retrievedAt}`}</small>
                <pre className="m-0 max-h-56 overflow-auto rounded-md bg-muted p-2.5 font-mono text-xs text-foreground">
                  {item.content}
                </pre>
              </section>
            )
          })}
        </section>
      </div>
    </Dialog>
  )
}
