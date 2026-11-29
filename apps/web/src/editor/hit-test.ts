import type { EditableRegion } from '@deckagent/host-contracts'

function containsPoint(region: EditableRegion, x: number, y: number): boolean {
  const { bounds } = region
  return x >= bounds.x && x <= bounds.x + bounds.width && y >= bounds.y && y <= bounds.y + bounds.height
}

/** Picks the smallest-area `EditableRegion` containing `(x, y)` in normalized `1280x720` coordinates. */
export function hitTestRegion(regions: readonly EditableRegion[], x: number, y: number): EditableRegion | undefined {
  let best: EditableRegion | undefined
  let bestArea = Number.POSITIVE_INFINITY

  for (const region of regions) {
    if (!containsPoint(region, x, y)) continue
    const area = region.bounds.width * region.bounds.height
    if (area < bestArea) {
      best = region
      bestArea = area
    }
  }

  return best
}
