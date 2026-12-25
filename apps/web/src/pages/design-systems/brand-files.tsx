import { FileText, Image, LoaderCircle, Type, TriangleAlert, Upload, X } from 'lucide-react'
import { useRef } from 'react'
import { Button } from '../../components/ui/button.tsx'
import { cn } from '../../components/ui/cn.ts'
import type { BrandFileUse } from '@deckagent/host-contracts'
import { type BrandFileRow, type BrandFiles, proposalError } from '../../hooks/use-design-systems.ts'
import { attachmentText, designSystemSetupText as text, errorText } from '../../text.ts'
import { InfoTip } from './info-tip.tsx'

const documents = '.txt,.md,.pdf,.docx,.pptx,.zip'
const assets = '.png,.jpg,.jpeg,.svg,.ttf,.otf,.woff2'

/** The same field look as the select of `Read with` in the setup. */
const field =
  'rounded-md border border-(--line) bg-(--card) px-2 py-1 text-(length:--t-sm) text-(--ink) focus-visible:outline-2 focus-visible:outline-(--ring)'

/** A logo file can be up to 256 KiB (BR-017.V15). */
const LOGO_MAX_BYTES = 262144

const fontUses = [
  { value: 'font.heading', label: text.headingFontRole },
  { value: 'font.body', label: text.bodyFontRole },
] as const

function stateText(row: BrandFileRow): string {
  if (row.state === 'uploading') return text.fileAdding
  if (row.state === 'ready') return text.fileReady
  return errorText[proposalError(row.code)]
}

/** The use of a ready image or font file: the logo, a style reference, a font role or no use (FR-099.e, FR-170). */
function UseSelect(props: { readonly row: BrandFileRow; readonly files: BrandFiles }) {
  const { row } = props
  const uses =
    row.kind === 'image'
      ? [
          ...(row.byteSize <= LOGO_MAX_BYTES ? [{ value: 'logo', label: text.logoRole }] : []),
          { value: 'reference', label: text.reference },
        ]
      : fontUses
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

function FileSource(props: {
  readonly files: BrandFiles
  readonly label: string
  readonly choose: string
  readonly accept: string
}) {
  const input = useRef<HTMLInputElement>(null)
  return (
    <div className="min-w-0">
      <Button type="button" variant="upload" aria-label={props.label} onClick={() => input.current?.click()}>
        <Upload size={15} strokeWidth={1.75} aria-hidden className="shrink-0 text-(--mut)" />
        <span>{props.label}</span>
      </Button>
      <input
        ref={input}
        type="file"
        multiple
        accept={props.accept}
        tabIndex={-1}
        aria-label={props.choose}
        hidden
        onChange={event => {
          props.files.add(Array.from(event.target.files ?? []))
          event.target.value = ''
        }}
      />
    </div>
  )
}

export function BrandFilesArea(props: { readonly files: BrandFiles }) {
  const { files } = props
  return (
    <section
      className="grid min-w-0 gap-2.5 border-t border-border pt-4"
      onDragOver={event => event.preventDefault()}
      onDrop={event => {
        event.preventDefault()
        files.add(Array.from(event.dataTransfer.files))
      }}
    >
      <div>
        <div className="flex items-center gap-1.5">
          <h3 className="m-0 text-base font-semibold">{text.brandFiles}</h3>
          <span className="text-sm text-(--mut)">{text.optional}</span>
          <InfoTip text={text.brandFilesNote} />
        </div>
        <p className="m-0 mt-1 text-sm text-(--mut)">{text.filesIntro}</p>
      </div>
      <div className="grid min-w-0 gap-2">
        <FileSource files={files} label={text.references} choose={text.chooseFiles} accept={documents} />
        <FileSource files={files} label={text.assets} choose={text.chooseAssets} accept={assets} />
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
              <span className="min-w-24 flex-1 wrap-anywhere">{row.name}</span>
              <small className="w-16 text-right text-xs text-(--mut) tabular-nums">
                {attachmentText.size(row.byteSize)}
              </small>
              <small className={cn('text-xs', (row.state === 'rejected' || row.state === 'failed') && 'text-(--err)')}>
                {stateText(row)}
              </small>
              {row.state === 'ready' &&
                (row.kind === 'image' || row.kind === 'font' ? <UseSelect row={row} files={files} /> : null)}
              {row.state === 'ready' && row.use !== null && row.useSource === 'file' && (
                <small className="text-xs text-muted-foreground">{text.automaticUse}</small>
              )}
              {row.actionError && <small className="text-xs text-(--err)">{errorText[row.actionError]}</small>}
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
