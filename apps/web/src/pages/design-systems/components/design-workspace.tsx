import { ChevronLeft, ChevronRight, Columns2, Info, Maximize2, X } from 'lucide-react'
import { createContext, memo, type ReactNode, useCallback, useContext, useEffect, useState } from 'react'
import { DesignSample } from '../../../components/design-sample.tsx'
import { Button } from '../../../components/ui/button.tsx'
import { cn } from '../../../components/ui/cn.ts'
import { Dialog } from '../../../components/ui/dialog.tsx'
import { designSystemSetupText as text, themeName } from '../../../text.ts'
import {
  DesignPreview,
  type PreviewDesign,
  SAMPLE_SLIDES,
  type SampleSlideId,
  ThumbnailSlide,
  sampleSlideLabel,
} from './design-preview.tsx'

const PreviewSlideContext = createContext<SampleSlideId | null>(null)
const SetPreviewSlideContext = createContext<((slide: SampleSlideId) => void) | null>(null)

export function PreviewSession({ children }: { readonly children: ReactNode }) {
  const [slideId, setSlideId] = useState<SampleSlideId>('cover')
  return (
    <SetPreviewSlideContext value={setSlideId}>
      <PreviewSlideContext value={slideId}>{children}</PreviewSlideContext>
    </SetPreviewSlideContext>
  )
}

export function usePreviewSlide() {
  const slideId = useContext(PreviewSlideContext)
  const setSlideId = useContext(SetPreviewSlideContext)
  if (!slideId || !setSlideId) throw new Error('DesignStage requires a PreviewSession')
  return [slideId, setSlideId] as const
}

/** Gives only the stable setter so parent screens never re-render when the active sample slide changes. */
export function useSetPreviewSlide() {
  const setSlideId = useContext(SetPreviewSlideContext)
  if (!setSlideId) throw new Error('useSetPreviewSlide requires a PreviewSession')
  return setSlideId
}

const colors = ['color.accent', 'color.accent2', 'color.accent3', 'color.text', 'color.background'] as const

type ColorSource = (role: (typeof colors)[number]) => string

function SlideCanvas(props: {
  readonly design: PreviewDesign
  readonly kind: SampleSlideId
  readonly logoSlots?: boolean
}) {
  const isCover = props.kind === 'cover'
  const resolved = props.design.preview?.[isCover ? 'cover' : 'content'] ?? props.design
  const coverStyle = isCover ? resolved.slideLayout?.cover : undefined
  return (
    <DesignSample
      theme={resolved.theme}
      size="cover"
      assets={props.design.brandAssets}
      frame={resolved.frame}
      hasFrame={props.design.frame.length > 0}
      cover={coverStyle}
      slideLayout={resolved.slideLayout}
      logoSlots={!!props.logoSlots}
    >
      {isCover ? undefined : <DesignPreview proposal={{ ...props.design, ...resolved }} kind={props.kind} />}
    </DesignSample>
  )
}

function StyleSummary({
  design,
  sourceOf,
}: {
  readonly design: PreviewDesign
  readonly sourceOf?: ColorSource | undefined
}) {
  const { theme, brandAssets } = design
  const sources = sourceOf ? colors.map(sourceOf) : []
  const shared = new Set(sources).size === 1 ? sources[0] : undefined
  return (
    <div className="grid min-w-0 gap-4">
      <div className="grid min-w-0 gap-2">
        <div className="flex flex-wrap items-baseline gap-x-2">
          <h3 className="m-0 text-sm font-semibold">{text.palette}</h3>
          {shared && <span className="text-sm text-muted-foreground wrap-anywhere">{shared}</span>}
        </div>
        <ul
          aria-label={text.palette}
          className="m-0 grid grid-cols-[1fr_1fr_1fr_0.75fr_1.4fr] list-none gap-1 p-0 @md/preview:grid-cols-5 @md/preview:gap-3"
        >
          {colors.map((role, index) => (
            <li key={role} title={themeName(role) + ' · ' + theme[role]} className="grid min-w-0 content-start gap-1">
              <span className="h-7 rounded-sm border border-border" style={{ backgroundColor: theme[role] }} />
              <span className="text-xs font-medium wrap-anywhere @md/preview:text-sm">{text.colorRoles[index]}</span>
              {!shared && sources[index] && (
                <span className="text-xs text-muted-foreground wrap-anywhere">{sources[index]}</span>
              )}
            </li>
          ))}
        </ul>
      </div>
      <div className="grid min-w-0 items-center gap-2 border-t border-border pt-3 @md/preview:grid-cols-[1fr_3fr]">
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

const SlideStrip = memo(function SlideStrip(props: {
  readonly design: PreviewDesign
  readonly slideId: SampleSlideId
  readonly onSelect: (kind: SampleSlideId) => void
}) {
  return (
    <div
      role="group"
      aria-label={text.sampleSlidesLabel}
      className="grid grid-cols-3 gap-2.5 pt-0.5 @lg/preview:grid-cols-6"
    >
      {SAMPLE_SLIDES.map(kind => {
        const active = props.slideId === kind
        const label = sampleSlideLabel(kind)
        return (
          <Button
            key={kind}
            type="button"
            variant="thumbnail"
            aria-label={label}
            aria-pressed={active}
            className={cn(
              'grid w-full min-w-0 grid-cols-1 justify-items-stretch gap-1.5 text-center text-xs text-muted-foreground',
              active && 'font-semibold text-accent-foreground',
            )}
            onClick={() => props.onSelect(kind)}
          >
            <span
              className={cn(
                'block overflow-hidden rounded-md',
                active
                  ? 'outline-2 outline-offset-2 outline-primary'
                  : 'hover:outline-2 hover:outline-offset-1 hover:outline-border',
              )}
            >
              <ThumbnailSlide design={props.design} kind={kind} />
            </span>
            <span className="truncate">{label}</span>
          </Button>
        )
      })}
    </div>
  )
})

/** Multi-slide preview stage matching the studio prototype: preview bar, 16:9 canvas, caption, and thumbnail strip. */
export const DesignStage = memo(function DesignStage(props: {
  readonly design: PreviewDesign
  readonly label: string
  readonly startingStyle?: PreviewDesign | undefined
  readonly showLogoSlots?: boolean
  readonly showSummary?: boolean
  readonly sourceOf?: ColorSource | undefined
  readonly note?: string | undefined
  readonly footer?: ReactNode
  readonly className?: string
}) {
  const [slideId, setSlideId] = usePreviewSlide()
  const [comparing, setComparing] = useState(false)
  const [expanded, setExpanded] = useState(false)
  const currentIndex = SAMPLE_SLIDES.indexOf(slideId)
  const stepSlide = useCallback(
    (delta: number) => {
      const next = (currentIndex + delta + SAMPLE_SLIDES.length) % SAMPLE_SLIDES.length
      const target = SAMPLE_SLIDES[next]
      if (target) setSlideId(target)
    },
    [currentIndex, setSlideId],
  )

  useEffect(() => {
    const onKeyDown = (event: KeyboardEvent) => {
      if (event.key !== 'ArrowLeft' && event.key !== 'ArrowRight') return
      // With a modifier, the key belongs to the browser, as Alt and the left arrow to go back.
      if (event.altKey || event.ctrlKey || event.metaKey || event.shiftKey) return
      const target = event.target
      if (
        target instanceof HTMLElement &&
        target.matches('input, select, textarea, [contenteditable="true"], [contenteditable=""]')
      )
        return
      event.preventDefault()
      stepSlide(event.key === 'ArrowLeft' ? -1 : 1)
    }
    window.addEventListener('keydown', onKeyDown)
    return () => window.removeEventListener('keydown', onKeyDown)
  }, [stepSlide])

  const original = comparing ? props.startingStyle : undefined
  const activeDesign = original ?? props.design
  const activeLabel = original ? text.basePreview : props.label
  const activeSourceOf = original ? undefined : props.sourceOf
  const resolved = activeDesign.preview?.[slideId === 'cover' ? 'cover' : 'content'] ?? activeDesign
  const coverStyle = slideId === 'cover' ? resolved.slideLayout?.cover : undefined

  return (
    <section aria-label={activeLabel} className={cn('@container/preview grid min-w-0 gap-3', props.className)}>
      <div className="flex min-w-0 flex-wrap items-center justify-between gap-2">
        <div className="flex min-w-0 items-center gap-2">
          <h3 className="m-0 min-w-0 truncate text-base font-semibold text-wrap">
            {original ? text.basePreview : `${sampleSlideLabel(slideId)} preview`}
          </h3>
          {original && (
            <span role="status" className="hidden text-xs text-muted-foreground sm:inline">
              {text.comparing}
            </span>
          )}
        </div>
        <div className="ml-auto flex items-center gap-1">
          {props.startingStyle && (
            <Button
              type="button"
              variant={original ? 'chipActive' : 'default'}
              size="chip"
              aria-pressed={!!original}
              onClick={() => setComparing(value => !value)}
            >
              <Columns2 size={14} strokeWidth={1.75} aria-hidden />
              <span>{original ? text.showDraft : text.compare}</span>
            </Button>
          )}
          <Button
            type="button"
            variant="ghost"
            size="icon"
            aria-label={text.previousSample}
            title={text.previousSample}
            onClick={() => stepSlide(-1)}
          >
            <ChevronLeft size={17} strokeWidth={1.75} aria-hidden />
          </Button>
          <Button
            type="button"
            variant="ghost"
            size="icon"
            aria-label={text.nextSample}
            title={text.nextSample}
            onClick={() => stepSlide(1)}
          >
            <ChevronRight size={17} strokeWidth={1.75} aria-hidden />
          </Button>
          <Button
            type="button"
            variant="ghost"
            size="icon"
            aria-label={text.enlarge}
            title={text.enlarge}
            onClick={() => setExpanded(true)}
          >
            <Maximize2 size={16} strokeWidth={1.75} aria-hidden />
          </Button>
        </div>
      </div>

      <figure className="m-0 min-w-0 overflow-hidden rounded-xl shadow-lift [contain:layout_style]">
        <SlideCanvas design={activeDesign} kind={slideId} logoSlots={!original && !!props.showLogoSlots} />
        <figcaption className="sr-only">{text.sampleCaption}</figcaption>
      </figure>

      <div className="flex items-center gap-1.5 text-xs text-muted-foreground">
        <Info size={13} strokeWidth={1.75} aria-hidden className="shrink-0" />
        <span>{text.sampleCaptions[slideId]}</span>
      </div>

      <SlideStrip design={activeDesign} slideId={slideId} onSelect={setSlideId} />

      {props.note && <p className="m-0 text-sm leading-relaxed text-muted-foreground">{props.note}</p>}

      {props.showSummary && (
        <StyleSummary
          design={{ ...activeDesign, theme: resolved.theme }}
          sourceOf={
            activeSourceOf &&
            (role =>
              coverStyle && (role === 'color.background' || role === 'color.text')
                ? text.coverStyle
                : activeSourceOf(role))
          }
        />
      )}

      {props.footer}

      {expanded && (
        <Dialog
          open
          aria-label={text.previewMode}
          onClose={() => setExpanded(false)}
          className="w-[min(1280px,calc(100vw-32px),calc(177.78dvh-160px))]"
        >
          <div>
            <div className="flex items-center justify-between gap-3 px-4 py-2.5">
              <h3 className="m-0 text-base font-semibold">
                {activeLabel} · {sampleSlideLabel(slideId)}
              </h3>
              <Button
                type="button"
                variant="close"
                size="icon"
                aria-label={text.closePreview}
                onClick={event => event.currentTarget.closest('dialog')?.close()}
              >
                <X size={16} strokeWidth={1.75} aria-hidden />
              </Button>
            </div>
            <div className="px-4 pb-3">
              <div className="overflow-hidden rounded-xl shadow-lift">
                <SlideCanvas design={activeDesign} kind={slideId} logoSlots={!original && !!props.showLogoSlots} />
              </div>
              <div className="mt-3 flex items-center justify-between">
                <Button
                  type="button"
                  variant="ghost"
                  size="icon"
                  aria-label={text.previousSample}
                  onClick={() => stepSlide(-1)}
                >
                  <ChevronLeft size={17} strokeWidth={1.75} aria-hidden />
                </Button>
                <span className="text-xs text-muted-foreground">
                  {text.sampleSlideCount(currentIndex + 1, SAMPLE_SLIDES.length)}
                </span>
                <Button
                  type="button"
                  variant="ghost"
                  size="icon"
                  aria-label={text.nextSample}
                  onClick={() => stepSlide(1)}
                >
                  <ChevronRight size={17} strokeWidth={1.75} aria-hidden />
                </Button>
              </div>
            </div>
          </div>
        </Dialog>
      )}
    </section>
  )
})

/** Keep the same slide and controls in view while the user changes the draft. */
export function DesignWorkspace(props: {
  readonly design: PreviewDesign
  readonly label: string
  readonly children: ReactNode
  readonly previewFirst?: boolean
  readonly logoFields?: ReactNode
  readonly note?: string
  readonly startingStyle?: PreviewDesign | undefined
  readonly sourceOf?: ColorSource
  readonly stageFooter?: ReactNode
  readonly showSummary?: boolean
}) {
  return (
    <div className="grid min-w-0 items-start gap-6 @2xl/studio:grid-cols-[minmax(300px,364px)_minmax(0,1fr)] @3xl/studio:gap-8">
      <div className="grid min-w-0 gap-5">{props.children}</div>
      <div
        className={cn(
          'grid min-w-0 gap-4 @2xl/studio:col-start-2 @2xl/studio:row-start-1 @2xl/studio:sticky @2xl/studio:top-5',
          props.previewFirst && 'order-first @2xl/studio:order-none',
        )}
      >
        <DesignStage
          design={props.design}
          label={props.label}
          startingStyle={props.startingStyle}
          showLogoSlots={!!props.logoFields}
          showSummary={!!props.showSummary}
          sourceOf={props.sourceOf}
          note={props.note}
          footer={
            <>
              {props.logoFields}
              {props.stageFooter}
            </>
          }
        />
      </div>
    </div>
  )
}
