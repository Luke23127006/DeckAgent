import { createContext, type ReactNode, useContext, useState } from 'react'
import { DesignSample } from '../../../components/design-sample.tsx'
import { Button } from '../../../components/ui/button.tsx'
import { cn } from '../../../components/ui/cn.ts'
import { designSystemSetupText as text, themeName } from '../../../text.ts'
import { DesignPreview, type PreviewDesign } from './design-preview.tsx'

const PreviewContext = createContext<readonly [boolean, (content: boolean) => void] | null>(null)

export function PreviewSession({ children }: { readonly children: ReactNode }) {
  const selection = useState(false)
  return <PreviewContext value={selection}>{children}</PreviewContext>
}

const colors = ['color.accent', 'color.accent2', 'color.accent3', 'color.text', 'color.background'] as const

function StyleSummary({ design }: { readonly design: PreviewDesign }) {
  const { theme, brandAssets } = design
  return (
    <div className="grid min-w-0 gap-5 border-t border-border pt-4 @md/preview:grid-cols-[2fr_3fr]">
      <div className="grid content-start gap-2.5">
        <h3 className="m-0 text-sm font-semibold">{text.palette}</h3>
        <ul className="m-0 grid grid-cols-5 list-none overflow-hidden rounded-sm border border-border p-0">
          {colors.map(role => (
            <li
              key={role}
              title={themeName(role) + ' · ' + theme[role]}
              className="h-8"
              style={{ backgroundColor: theme[role] }}
            >
              <span className="sr-only">
                {themeName(role)} {theme[role]}
              </span>
            </li>
          ))}
        </ul>
      </div>
      <div className="grid min-w-0 gap-2">
        <h3 className="m-0 text-sm font-semibold">{text.fontSample}</h3>
        <div className="grid min-w-0 grid-cols-2 gap-3">
          {(['font.heading', 'font.body'] as const).map(role => {
            // A brand font has an internal family name, so the summary shows the name of its file.
            const file = brandAssets.find(asset => asset.kind === 'font' && asset.role === role)?.name
            const name = file ? file.replace(/\.[^.]+$/, '') : theme[role].split(',')[0]?.replace(/['"]/g, '').trim()
            return (
              <div key={role} className="flex min-w-0 items-center gap-2">
                <span
                  aria-hidden
                  className={cn('text-2xl', role === 'font.heading' && 'font-semibold')}
                  style={{ fontFamily: theme[role] }}
                >
                  {text.typeSample}
                </span>
                <div className="min-w-0 text-xs text-muted-foreground">
                  <div>{role === 'font.heading' ? text.headingSample : text.bodySample}</div>
                  <div className="truncate text-sm text-foreground" title={theme[role]}>
                    {name === 'system-ui' ? text.defaultFont : name}
                  </div>
                </div>
              </div>
            )
          })}
        </div>
      </div>
    </div>
  )
}

/** Keep the same slide and controls in view while the user changes the draft. */
export function DesignWorkspace(props: {
  readonly design: PreviewDesign
  readonly label: string
  readonly children: ReactNode
  readonly previewFirst?: boolean
  readonly logoFields?: ReactNode
}) {
  const selection = useContext(PreviewContext)
  if (!selection) throw new Error('DesignWorkspace requires a PreviewSession')
  const [content, setContent] = selection
  const { design } = props
  return (
    <div className="grid min-w-0 items-start gap-6 @3xl/studio:grid-cols-[minmax(312px,2fr)_minmax(0,3fr)] @3xl/studio:gap-8">
      <div className="grid min-w-0 gap-5">{props.children}</div>
      <section
        aria-label={props.label}
        className={cn(
          '@container/preview grid min-w-0 gap-4 @3xl/studio:col-start-2 @3xl/studio:row-start-1 @3xl/studio:sticky @3xl/studio:top-5',
          props.previewFirst && 'order-first @3xl/studio:order-none',
        )}
      >
        <div className="flex min-w-0 flex-wrap items-center justify-between gap-2">
          <h3 className="m-0 min-w-0 truncate text-base font-semibold">{props.label}</h3>
          <div
            role="group"
            aria-label={text.previewMode}
            className="flex items-center gap-0.5 rounded-md bg-muted p-0.5"
          >
            <Button
              type="button"
              variant="ghost"
              size="compact"
              aria-pressed={!content}
              onClick={() => setContent(false)}
            >
              {text.coverPreview}
            </Button>
            <Button
              type="button"
              variant="ghost"
              size="compact"
              aria-pressed={content}
              onClick={() => setContent(true)}
            >
              {text.contentPreview}
            </Button>
          </div>
        </div>
        <figure className="m-0 min-w-0 overflow-hidden rounded-md shadow-lift">
          <DesignSample
            theme={design.theme}
            size="cover"
            assets={design.brandAssets}
            frame={design.frame}
            logoSlots={!!props.logoFields}
          >
            {content ? <DesignPreview proposal={design} /> : undefined}
          </DesignSample>
          <figcaption className="sr-only">{text.sampleCaption}</figcaption>
        </figure>
        {props.logoFields}
        <StyleSummary design={design} />
      </section>
    </div>
  )
}
