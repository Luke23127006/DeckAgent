import { useCallback, useEffect, useLayoutEffect, useRef, useState } from 'react'
import type { RefObject } from 'react'

/** The distance from the bottom that counts as reading the latest message. */
export const stickToBottomThresholdPx = 48

export interface StickToBottom {
  readonly scrollRef: RefObject<HTMLDivElement | null>
  readonly isAtBottom: boolean
  readonly isAtTop: boolean
  readonly jumpToLatest: () => void
}

/**
 * An intent-based scroll state machine for the conversation. Once the user scrolls up or touches the viewport away
 * from the bottom, content growth does not move the viewport. A scroll within 48px of the bottom or a press on Jump
 * to latest turns the follow mode back on.
 */
export function useStickToBottom(): StickToBottom {
  const scrollRef = useRef<HTMLDivElement>(null)
  const stuckRef = useRef(true)
  const touchYRef = useRef<number | undefined>(undefined)
  const [isAtBottom, setIsAtBottom] = useState(true)
  const [isAtTop, setIsAtTop] = useState(true)

  const release = useCallback(() => {
    stuckRef.current = false
    setIsAtBottom(current => (current ? false : current))
  }, [])

  const jumpToLatest = useCallback(() => {
    stuckRef.current = true
    setIsAtBottom(true)
    const node = scrollRef.current
    if (!node) return
    node.scrollTop = Math.max(0, node.scrollHeight - node.clientHeight)
    const atTop = node.scrollTop <= 0
    setIsAtTop(current => (current === atTop ? current : atTop))
  }, [])

  useEffect(() => {
    const node = scrollRef.current
    if (!node) return

    const onScroll = () => {
      const distance = node.scrollHeight - node.clientHeight - node.scrollTop
      const nearBottom = distance < stickToBottomThresholdPx
      stuckRef.current = nearBottom
      setIsAtBottom(current => (current === nearBottom ? current : nearBottom))
      const atTop = node.scrollTop <= 0
      setIsAtTop(current => (current === atTop ? current : atTop))
    }
    const onWheel = (event: WheelEvent) => {
      if (event.deltaY < 0) release()
    }
    const onTouchStart = (event: TouchEvent) => {
      const touch = event.touches[0]
      touchYRef.current = touch?.clientY
    }
    const onTouchMove = (event: TouchEvent) => {
      const touch = event.touches[0]
      if (touchYRef.current !== undefined && touch !== undefined && touch.clientY > touchYRef.current) release()
      touchYRef.current = touch?.clientY
    }

    node.addEventListener('scroll', onScroll, { passive: true })
    node.addEventListener('wheel', onWheel, { passive: true })
    node.addEventListener('touchstart', onTouchStart, { passive: true })
    node.addEventListener('touchmove', onTouchMove, { passive: true })
    return () => {
      node.removeEventListener('scroll', onScroll)
      node.removeEventListener('wheel', onWheel)
      node.removeEventListener('touchstart', onTouchStart)
      node.removeEventListener('touchmove', onTouchMove)
    }
  }, [release])

  useLayoutEffect(() => {
    const node = scrollRef.current
    if (!node || !stuckRef.current) return
    const target = Math.max(0, node.scrollHeight - node.clientHeight)
    if (node.scrollTop !== target) node.scrollTop = target
  })

  return { scrollRef, isAtBottom, isAtTop, jumpToLatest }
}
