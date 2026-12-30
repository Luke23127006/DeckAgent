import { Brain } from 'lucide-react'
import { useEffect, useId, useLayoutEffect, useRef, useState } from 'react'
import { thinkingText } from '../text.ts'
import { Button } from './ui/button.tsx'

const throttleMs = 100
const bottomThresholdPx = 48

/**
 * The collapsible thinking stream of one request. It starts open while the model thinks, shows its text in a short
 * scroll box that follows the bottom, and collapses when streaming ends unless the user changed the disclosure.
 */
export function ThinkingBlock(props: {
  readonly text: string
  readonly streaming: boolean
  readonly elapsedMs: number
}) {
  const { text, streaming, elapsedMs } = props
  const [initialNow] = useState(() => Date.now())
  const [userOpen, setUserOpen] = useState<boolean | undefined>(undefined)
  const [throttledText, setThrottledText] = useState(text)
  const lastUpdate = useRef(initialNow)
  const scrollRef = useRef<HTMLDivElement>(null)
  const stickToBottom = useRef(true)
  const contentId = useId()
  const open = userOpen ?? streaming
  const shownText = streaming ? throttledText : text
  const seconds = Math.max(0, Math.floor((Number.isFinite(elapsedMs) ? elapsedMs : 0) / 1000))

  useEffect(() => {
    if (!streaming) return
    const wait = Math.max(0, throttleMs - (Date.now() - lastUpdate.current))
    const timer = setTimeout(() => {
      lastUpdate.current = Date.now()
      setThrottledText(text)
    }, wait)
    return () => clearTimeout(timer)
  }, [text, streaming])

  useLayoutEffect(() => {
    const node = scrollRef.current
    if (node && stickToBottom.current && open && shownText) node.scrollTop = node.scrollHeight
  }, [shownText, open])

  const hasText = text.trim().length > 0
  const label = streaming ? thinkingText.streaming(seconds) : thinkingText.done(seconds)

  return (
    <section className="flex min-w-0 flex-col gap-1" data-thinking-streaming={streaming ? 'true' : 'false'}>
      <Button
        variant="ghost"
        size="compact"
        type="button"
        aria-expanded={open}
        aria-controls={contentId}
        onClick={() => setUserOpen(!open)}
        className="justify-start gap-1.5 px-1.5 font-normal text-muted-foreground"
      >
        <Brain size={14} strokeWidth={1.75} aria-hidden className="shrink-0" />
        <span>{label}</span>
      </Button>
      {open && streaming && !hasText && (
        <p id={contentId} className="px-1.5 text-xs text-muted-foreground">
          {thinkingText.waiting(seconds)}
        </p>
      )}
      {open && hasText && (
        <div
          id={contentId}
          ref={scrollRef}
          className="max-h-24 overflow-y-auto rounded-sm bg-muted px-2.5 py-2 text-sm leading-relaxed text-muted-foreground"
          onScroll={event => {
            const node = event.currentTarget
            stickToBottom.current = node.scrollHeight - node.clientHeight - node.scrollTop < bottomThresholdPx
          }}
        >
          <p className="whitespace-pre-wrap break-words">{shownText}</p>
        </div>
      )}
    </section>
  )
}
