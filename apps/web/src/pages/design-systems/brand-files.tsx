import { FileText, Image, LoaderCircle, Type, TriangleAlert, Upload, X } from 'lucide-react'
import { useRef } from 'react'
import { Button } from '../../components/ui/button.tsx'
import { cn } from '../../components/ui/cn.ts'
import type { BrandFileUse } from '@deckagent/host-contracts'
import { type BrandFileRow, type BrandFiles, proposalError } from '../../hooks/use-design-systems.ts'
import { attachmentText, designSystemSetupText as text, errorText } from '../../text.ts'
import { InfoTip } from './info-tip.tsx'

const ACCEPT = '.txt,.md,.pdf,.docx,.pptx,.zip,.png,.jpg,.jpeg,.svg,.ttf,.otf,.woff2'

/** The same field look as the select of `Read with` in the setup. */
const field =
  'rounded-md border border-(--line) bg-(--card) px-2 py-1 text-(length:--t-sm) text-(--ink) focus-visible:outline-2 focus-visible:outline-(--ring)'

const imageUses = [{ value: 'logo', label: text.logoRole }] as const

const fontUses = [
  { value: 'font.heading', label: text.headingFontRole },
  { value: 'font.body', label: text.bodyFontRole },
] as const

function stateText(row: BrandFileRow): string {
  if (row.state === 'uploading') return text.fileAdding
  if (row.state === 'ready') return text.fileReady
  return errorText[proposalError(row.code)]
}

/** The use of a ready logo or font file: the logo, a font role or no use (FR-099.e). */
function UseSelect(props: { readonly row: BrandFileRow; readonly files: BrandFiles }) {
  const { row } = props
  const uses = row.kind === 'image' ? imageUses : fontUses
  return (
    <select
      aria-label={text.fileUseLabel(row.name)}
      className={cn(field, 'w-36')}
      value={row.use ?? ''}
      onChange={event => {
        const value = event.target.value
        props.files.setUse(row.key, value === '' ? null : (value as BrandFileUse))
      }}
    >
      {uses.map(choice => (
        <option key={choice.value} value={choice.value}>
          {choice.label}
        </option>
      ))}
      <option value="">{text.noUse}</option>
    </select>
  )
}

function RowIcon(props: { readonly row: BrandFileRow }) {
  const { row } = props
  const shared = { size: 16, strokeWidth: 1.75, 'aria-hidden': true, className: 'shrink-0 text-(--mut)' } as const
  if (row.state === 'uploading') return <LoaderCircle {...shared} />
  if (row.state === 'rejected' || row.state === 'failed')
    return <TriangleAlert {...shared} className="shrink-0 text-(--err)" />
  if (row.kind === 'font') return <Type {...shared} />
  return row.kind === 'image' ? <Image {...shared} /> : <FileText {...shared} />
}

/** The files that a setup reads: a drop zone and the list of the files with their state. */
export function BrandFilesArea(props: { readonly files: BrandFiles }) {
  const { files } = props
  const input = useRef<HTMLInputElement>(null)
  return (
    <section className="grid gap-2">
      <div className="flex items-center gap-1.5">
        <h3 className="m-0 text-(length:--t-sm) font-semibold">{text.brandFiles}</h3>
        <InfoTip text={text.brandFilesNote} />
      </div>
      <div
        className="flex flex-wrap items-center gap-3 rounded-2xl border border-dashed border-(--line-strong) bg-(--card) px-4 py-4"
        onDragOver={event => event.preventDefault()}
        onDrop={event => {
          event.preventDefault()
          files.add(Array.from(event.dataTransfer.files))
        }}
      >
        <Upload size={18} strokeWidth={1.75} aria-hidden className="shrink-0 text-(--mut)" />
        <span className="text-(length:--t-sm) font-medium">{text.dropFiles}</span>
        <Button type="button" variant="link" size="compact" onClick={() => input.current?.click()}>
          {text.browse}
        </Button>
        <input
          ref={input}
          type="file"
          multiple
          accept={ACCEPT}
          tabIndex={-1}
          aria-label={text.chooseFiles}
          className="sr-only"
          onChange={event => {
            files.add(Array.from(event.target.files ?? []))
            event.target.value = ''
          }}
        />
      </div>
      {files.rows.length > 0 && (
        <ul aria-label={text.filesLabel} aria-live="polite" className="m-0 grid list-none gap-1.5 p-0">
          {files.rows.map(row => (
            <li
              key={row.key}
              data-state={row.state}
              className="flex flex-wrap items-center gap-2.5 rounded-xl bg-(--fill) px-3 py-2 text-(length:--t-sm)"
            >
              <RowIcon row={row} />
              <span className="min-w-0 flex-1 wrap-anywhere">{row.name}</span>
              <small className="w-16 text-right text-xs text-(--mut) tabular-nums">
                {attachmentText.size(row.byteSize)}
              </small>
              <small className={cn('text-xs', (row.state === 'rejected' || row.state === 'failed') && 'text-(--err)')}>
                {stateText(row)}
              </small>
              {row.state === 'ready' &&
                (row.kind === 'image' || row.kind === 'font' ? (
                  <UseSelect row={row} files={files} />
                ) : (
                  <span aria-hidden className="w-36" />
                ))}
              <Button
                type="button"
                variant="ghost"
                size="compact"
                aria-label={text.removeFile(row.name)}
                disabled={row.state === 'uploading'}
                onClick={() => files.remove(row.key)}
              >
                <X size={14} strokeWidth={1.75} aria-hidden />
              </Button>
            </li>
          ))}
        </ul>
      )}
    </section>
  )
}
