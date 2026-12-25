import { useState } from 'react'
import { usePricingStart } from '../../hooks/use-pricing.ts'
import { Button } from '../../components/ui/button.tsx'
import { Dialog } from '../../components/ui/dialog.tsx'
import { designSystemsError } from '../../hooks/use-design-systems.ts'
import { pricingText as text, errorText } from '../../text.ts'
import { field } from './components/setup-classes.ts'

export function PricingStart(props: { readonly version: number; readonly onStart: (id: string) => void }) {
  const [open, setOpen] = useState(false)
  const [name, setName] = useState('')
  const create = usePricingStart(props.version, props.onStart)
  return (
    <>
      <Button
        type="button"
        variant="ghost"
        onClick={() => {
          create.reset()
          setOpen(true)
        }}
      >
        {text.quick}
      </Button>
      {open && (
        <Dialog open onClose={() => setOpen(false)} aria-label={text.quickTitle}>
          <form
            className="grid gap-4 p-5"
            onSubmit={e => {
              e.preventDefault()
              if (name.trim() && !create.isPending) create.mutate(name.trim())
            }}
          >
            <h3 className="m-0 text-lg font-semibold">{text.quickTitle}</h3>
            <p className="m-0 text-sm text-muted-foreground">{text.quickNote}</p>
            <label className="grid gap-1 text-sm">
              {text.name}
              <input
                className={field}
                required
                maxLength={100}
                value={name}
                placeholder={text.quickPlaceholder}
                onChange={e => setName(e.target.value)}
              />
            </label>
            {create.error && (
              <p role="alert" className="text-sm text-(--err)">
                {errorText[designSystemsError(create.error)]}
              </p>
            )}
            <div className="flex flex-wrap justify-end gap-2">
              <Button type="button" disabled={create.isPending} onClick={() => setOpen(false)}>
                {text.cancel}
              </Button>
              <Button type="submit" variant="primary" disabled={!name.trim() || create.isPending}>
                {text.create}
              </Button>
            </div>
          </form>
        </Dialog>
      )}
    </>
  )
}
