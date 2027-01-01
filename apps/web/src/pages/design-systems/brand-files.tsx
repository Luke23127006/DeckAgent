import type { BrandFileUse } from '@deckagent/host-contracts'
import { FileText, Image, LoaderCircle, TriangleAlert, Type, Upload, X } from 'lucide-react'
import { memo, useRef, useState } from 'react'
import { Button } from '../../components/ui/button.tsx'
import { cn } from '../../components/ui/cn.ts'
import { type BrandFileRow, type BrandFiles, proposalError } from '../../hooks/use-design-systems.ts'
import { attachmentText, designSystemSetupText as text, errorText } from '../../text.ts'
import { InfoTip } from './info-tip.tsx'

const documents = '.txt,.md,.pdf,.docx,.pptx,.zip'
const assets = '.png,.jpg,.jpeg,.svg,.ttf,.otf,.woff2'

/** The same field look as the select of `Read with` in the setup. */
const field =
  'rounded-md border border-border bg-card px-2 py-1 text-sm text-foreground focus-visible:outline-2 focus-visible:outline-(--ring)'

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
  const shared = {
    size: 18,
    strokeWidth: 1.75,
    'aria-hidden': true,
    className: 'shrink-0 text-muted-foreground',
  } as const
  if (row.state === 'uploading')
    return <LoaderCircle {...shared} className="shrink-0 text-primary motion-safe:animate-spin" />
  if (row.state === 'rejected' || row.state === 'failed')
    return <TriangleAlert {...shared} className="shrink-0 text-destructive" />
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
  const Icon = props.accept === documents ? FileText : Image
  return (
    <>
      <Button type="button" variant="default" aria-label={props.label} onClick={() => input.current?.click()}>
        <Icon size={15} strokeWidth={1.75} aria-hidden className="shrink-0 text-muted-foreground" />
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
    </>
  )
}

export const BrandFilesArea = memo(function BrandFilesArea(props: { readonly files: BrandFiles }) {
  const { files } = props
  const [dragging, setDragging] = useState(false)
  return (
    <section
      className="grid min-w-0 gap-2.5"
      onDragOver={event => {
        event.preventDefault()
        setDragging(true)
      }}
      onDragLeave={event => {
        if (!event.currentTarget.contains(event.relatedTarget as Node | null)) setDragging(false)
      }}
      onDrop={event => {
        event.preventDefault()
        setDragging(false)
        files.add(Array.from(event.dataTransfer.files))
      }}
    >
      <div className="flex items-center gap-1.5">
        <h3 className="m-0 text-base font-semibold">{text.brandFiles}</h3>
        <span className="text-sm text-muted-foreground">{text.optional}</span>
        <InfoTip text={text.brandFilesNote} />
      </div>
      <div
        className={cn(
          'grid justify-items-center gap-3 rounded-xl border border-dashed border-(--line-strong) bg-card px-4 py-5 text-center transition-colors',
          dragging && 'border-primary bg-accent',
        )}
      >
        <div className="flex flex-wrap items-center justify-center gap-2.5 text-sm">
          <Upload size={20} strokeWidth={1.75} aria-hidden className="shrink-0 text-accent-foreground" />
          <p className="m-0 text-muted-foreground">{text.filesIntro}</p>
        </div>
        <div className="flex flex-wrap items-center justify-center gap-2">
          <FileSource files={files} label={text.references} choose={text.chooseFiles} accept={documents} />
          <FileSource files={files} label={text.assets} choose={text.chooseAssets} accept={assets} />
        </div>
      </div>
      {files.rows.some(row => row.use === 'logo') && <p className="m-0 text-sm leading-relaxed">{text.logoHint}</p>}
      {files.rows.length > 0 && (
        <ul aria-label={text.filesLabel} aria-live="polite" className="m-0 grid list-none gap-2 p-0">
          {files.rows.map(row => (
            <li
              key={row.key}
              data-state={row.state}
              className="flex flex-wrap items-center gap-2.5 rounded-xl border border-border bg-card px-3 py-2.5 text-sm shadow-lift"
            >
              <RowIcon row={row} />
              <span className="min-w-24 flex-1 font-medium wrap-anywhere">{row.name}</span>
              <small className="w-16 text-right text-xs text-muted-foreground tabular-nums">
                {attachmentText.size(row.byteSize)}
              </small>
              <small
                className={cn(
                  'text-xs text-muted-foreground',
                  (row.state === 'rejected' || row.state === 'failed') && 'text-destructive',
                )}
              >
                {stateText(row)}
              </small>
              {row.state === 'ready' &&
                (row.kind === 'image' || row.kind === 'font' ? <UseSelect row={row} files={files} /> : null)}
              {row.state === 'ready' && row.use !== null && row.useSource === 'file' && (
                <small className="rounded bg-muted px-1.5 py-0.5 text-xs text-muted-foreground">
                  {text.automaticUse}
                </small>
              )}
              {row.actionError && <small className="text-xs text-destructive">{errorText[row.actionError]}</small>}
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
              {(row.kind === 'image' || row.kind === 'font') &&
                row.state === 'ready' &&
                row.use === null &&
                row.useSource === null && (
                  <span className="w-full text-sm leading-relaxed text-muted-foreground">
                    {row.kind === 'font'
                      ? text.chooseFontUse
                      : row.byteSize <= LOGO_MAX_BYTES
                        ? text.chooseImageUse
                        : text.largeImageUse}
                  </span>
                )}
            </li>
          ))}
        </ul>
      )}
    </section>
  )
})
