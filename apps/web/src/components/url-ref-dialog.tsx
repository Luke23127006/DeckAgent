import { useId, useState } from 'react'
import { urlRefText } from '../text.ts'
import { Button } from './ui/button.tsx'
import { Dialog } from './ui/dialog.tsx'

export interface UrlReference {
  readonly kind: 'url'
  readonly url: string
  readonly label?: string
}

function validHttpsUrl(value: string): boolean {
  if (!value) return false
  try {
    const parsed = new URL(value)
    return parsed.protocol === 'https:' && parsed.hostname.length > 0 && !parsed.username && !parsed.password
  } catch {
    return false
  }
}

/** Adds one public HTTPS URL as a context reference of the composer. */
export function UrlRefDialog(props: {
  readonly open: boolean
  readonly urlCount?: number
  readonly onClose: () => void
  readonly onAdd: (reference: UrlReference) => void
}) {
  const id = useId()
  const [url, setUrl] = useState('')
  const [label, setLabel] = useState('')
  const [error, setError] = useState('')

  function close() {
    setUrl('')
    setLabel('')
    setError('')
    props.onClose()
  }

  function submit() {
    const value = url.trim()
    if ((props.urlCount ?? 0) >= 5) {
      setError(urlRefText.max)
      return
    }
    if (!validHttpsUrl(value)) {
      setError(urlRefText.invalid)
      return
    }
    const trimmedLabel = label.trim()
    props.onAdd({ kind: 'url', url: value, ...(trimmedLabel ? { label: trimmedLabel } : {}) })
    close()
  }

  return (
    <Dialog open={props.open} onClose={close} aria-labelledby={`${id}-title`}>
      <div
        className="grid gap-4 p-5 narrow:p-4"
        onKeyDown={event => {
          if (event.key !== 'Enter' || !(event.target instanceof HTMLInputElement)) return
          event.preventDefault()
          event.stopPropagation()
          submit()
        }}
      >
        <div className="grid gap-1">
          <h2 id={`${id}-title`} className="m-0 text-base font-semibold">
            {urlRefText.title}
          </h2>
          <p className="m-0 text-xs leading-normal text-muted-foreground">{urlRefText.hint}</p>
        </div>
        <label className="grid gap-1.5">
          <span className="text-sm font-medium">{urlRefText.label}</span>
          <input
            aria-label={urlRefText.label}
            className="box-border min-h-8 w-full min-w-0 rounded-lg border border-border bg-card px-2.5 font-mono text-xs text-foreground"
            type="url"
            inputMode="url"
            autoComplete="off"
            spellCheck={false}
            placeholder={urlRefText.placeholder}
            aria-invalid={error === urlRefText.invalid || error === urlRefText.max}
            aria-describedby={error ? `${id}-error` : `${id}-hint`}
            value={url}
            onChange={event => {
              setUrl(event.target.value)
              setError('')
            }}
          />
        </label>
        <label className="grid gap-1.5">
          <span className="text-sm font-medium">{urlRefText.labelField}</span>
          <input
            aria-label={urlRefText.labelField}
            className="box-border min-h-8 w-full min-w-0 rounded-lg border border-border bg-card px-2.5 text-sm text-foreground"
            autoComplete="off"
            maxLength={200}
            placeholder={urlRefText.labelPlaceholder}
            value={label}
            onChange={event => setLabel(event.target.value)}
          />
        </label>
        <p id={`${id}-hint`} className="sr-only">
          {urlRefText.hint}
        </p>
        {error && (
          <p id={`${id}-error`} role="alert" className="m-0 text-xs text-destructive">
            {error}
          </p>
        )}
        <div className="flex justify-end gap-2">
          <Button type="button" variant="default" onClick={close}>
            {urlRefText.cancel}
          </Button>
          <Button type="button" variant="primary" onClick={submit}>
            {urlRefText.add}
          </Button>
        </div>
      </div>
    </Dialog>
  )
}
