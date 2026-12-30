import { X } from 'lucide-react'
import { Fragment } from 'react'
import { SHORTCUT_REGISTRY } from '../hooks/use-global-shortcuts.ts'
import { shortcutsText as text } from '../text.ts'
import { Button } from './ui/button.tsx'
import { Dialog } from './ui/dialog.tsx'

/** The keyboard shortcuts of the app: the keys at the right, what they do and where at the left. */
export function KeyboardShortcutsDialog(props: { readonly open: boolean; readonly onClose: () => void }) {
  return (
    <Dialog open={props.open} onClose={props.onClose} aria-labelledby="shortcuts-title">
      <div className="grid gap-3 p-5 narrow:p-4">
        <header className="flex items-center justify-between gap-3">
          <h2 id="shortcuts-title" className="m-0 text-base font-semibold">
            {text.title}
          </h2>
          <Button
            type="button"
            variant="close"
            size="icon"
            className="-mr-1.5"
            aria-label={text.close}
            title={text.close}
            onClick={props.onClose}
          >
            <X size={16} strokeWidth={1.5} aria-hidden />
          </Button>
        </header>
        <dl className="m-0 grid">
          {SHORTCUT_REGISTRY.map(shortcut => (
            <div
              key={shortcut.id}
              className="grid grid-cols-[minmax(0,1fr)_auto] items-center gap-4 border-b border-border py-2.5 last:border-b-0"
            >
              <dt className="col-start-2 row-start-1 flex items-center gap-1 text-xs text-muted-foreground">
                <span className="sr-only">{shortcut.keyName}</span>
                {shortcut.keys.map((key, index) => (
                  <Fragment key={key}>
                    {index > 0 && <span aria-hidden>{shortcut.separator}</span>}
                    <kbd
                      aria-hidden
                      className="inline-flex h-6 min-w-6 items-center justify-center rounded-sm bg-muted px-1.5 font-sans text-xs leading-none font-semibold text-foreground"
                    >
                      {key}
                    </kbd>
                  </Fragment>
                ))}
              </dt>
              <dd className="col-start-1 row-start-1 m-0 grid min-w-0 gap-0.5">
                <span className="text-sm font-medium">{shortcut.action}</span>
                <span className="text-xs text-muted-foreground">{shortcut.place}</span>
              </dd>
            </div>
          ))}
        </dl>
        <div className="flex justify-end">
          <Button type="button" onClick={props.onClose}>
            {text.close}
          </Button>
        </div>
      </div>
    </Dialog>
  )
}
