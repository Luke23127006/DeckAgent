import type { ResearchSource } from '@deckagent/host-contracts'
import { useImperativeHandle, useRef, useState } from 'react'
import type { Ref } from 'react'
import { researchErrorCode, useResearchActions } from '../hooks/use-research.ts'
import { researchText } from '../text.ts'

/** The command that opens the found sources of the chat. */
export interface ResearchDialogHandle {
  openSources(): void
}

/**
 * The found sources of a chat: the passages that public research gave DeckAgent. An excerpt enters a text node only.
 * The Tavily key is in the settings, like the key of a model provider.
 */
export function ResearchDialog(props: {
  readonly ref: Ref<ResearchDialogHandle>
  readonly chatId: string | undefined
}) {
  const { ref: handle } = props
  const dialog = useRef<HTMLDialogElement>(null)
  const [status, setStatus] = useState('')
  const [sources, setSources] = useState<readonly ResearchSource[]>([])
  const actions = useResearchActions()

  useImperativeHandle(handle, () => ({
    openSources: () => {
      const id = props.chatId
      if (!id || dialog.current?.open) return

      setSources([])
      setStatus(researchText.reading)
      dialog.current?.showModal()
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
    <dialog ref={dialog} className="research-dialog" aria-label={researchText.sources}>
      <h2>{researchText.sources}</h2>
      <p role="status">{status}</p>
      <section>
        {sources.map(item => (
          <section key={`${item.sourceId}/${item.url}`}>
            <a href={item.url} target="_blank" rel="noopener noreferrer">
              {item.title || item.url}
            </a>
            <small>{` ${item.sourceId} - ${item.retrievedAt}`}</small>
            <pre>{item.content}</pre>
          </section>
        ))}
      </section>
      <button type="button" onClick={() => dialog.current?.close()}>
        {researchText.close}
      </button>
    </dialog>
  )
}
