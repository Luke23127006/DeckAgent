import { BOX_MIN_HEIGHT, BOX_MIN_WIDTH, BOX_STAGE_HEIGHT, BOX_STAGE_WIDTH } from '@deckagent/host-contracts'
import type { NodeBoxOverride } from '@deckagent/host-contracts'

export type ResizeGrip = 'nw' | 'n' | 'ne' | 'e' | 'se' | 's' | 'sw' | 'w'

function clamp(value: number, min: number, max: number): number {
  return Math.min(Math.max(value, min), max)
}

export function clampBoxOverride(box: NodeBoxOverride): NodeBoxOverride {
  const width = clamp(Math.round(box.width), BOX_MIN_WIDTH, BOX_STAGE_WIDTH)
  const height = clamp(Math.round(box.height), BOX_MIN_HEIGHT, BOX_STAGE_HEIGHT)
  const x = clamp(Math.round(box.x), 0, BOX_STAGE_WIDTH - width)
  const y = clamp(Math.round(box.y), 0, BOX_STAGE_HEIGHT - height)
  return { x, y, width, height }
}

export function moveBoxOverride(start: NodeBoxOverride, deltaX: number, deltaY: number): NodeBoxOverride {
  return clampBoxOverride({
    x: start.x + deltaX,
    y: start.y + deltaY,
    width: start.width,
    height: start.height,
  })
}

export function resizeBoxOverride(
  start: NodeBoxOverride,
  grip: ResizeGrip,
  deltaX: number,
  deltaY: number,
): NodeBoxOverride {
  let left = start.x
  let top = start.y
  let right = start.x + start.width
  let bottom = start.y + start.height

  if (grip.includes('w')) left = clamp(left + deltaX, 0, right - BOX_MIN_WIDTH)
  if (grip.includes('e')) right = clamp(right + deltaX, left + BOX_MIN_WIDTH, BOX_STAGE_WIDTH)
  if (grip.includes('n')) top = clamp(top + deltaY, 0, bottom - BOX_MIN_HEIGHT)
  if (grip.includes('s')) bottom = clamp(bottom + deltaY, top + BOX_MIN_HEIGHT, BOX_STAGE_HEIGHT)

  return clampBoxOverride({
    x: Math.round(left),
    y: Math.round(top),
    width: Math.round(right - left),
    height: Math.round(bottom - top),
  })
}
