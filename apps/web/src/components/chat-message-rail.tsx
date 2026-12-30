import { conversationUxText } from '../text.ts'
import { Button } from './ui/button.tsx'

export interface ChatMessageRailTarget {
  /** The index of the item in the rendered conversation list. */
  readonly index: number
  readonly label: string
}

/** Compact vertical jump ticks for the user prompts of the conversation, shown on desktop viewports. */
export function ChatMessageRail(props: {
  readonly targets: readonly ChatMessageRailTarget[]
  readonly onJump: (index: number) => void
}) {
  if (props.targets.length === 0) return null
  return (
    <nav
      aria-label={conversationUxText.messageRail}
      className="absolute top-1/2 right-1 z-10 flex -translate-y-1/2 flex-col items-end gap-1 narrow:hidden"
    >
      {props.targets.map(target => (
        <Button
          key={`${target.index}:${target.label}`}
          variant="ghost"
          size="compact"
          type="button"
          aria-label={target.label}
          title={target.label}
          className="h-1.5 min-h-0 w-4 rounded-full p-0"
          onClick={() => props.onJump(target.index)}
        />
      ))}
    </nav>
  )
}
