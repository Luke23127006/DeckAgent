import { generate, parse as parseCss, walk } from 'css-tree'
import type { NodeBoxOverride, SlideDocument } from '@deckagent/presentation-document'

const MANAGED_BOX_PROPERTIES = new Set(['position', 'left', 'top', 'width', 'height', 'margin', 'box-sizing'])

function toBoxEntries(box: NodeBoxOverride | undefined): readonly (readonly [string, string])[] {
  if (!box) return []
  return [
    ['position', 'fixed'],
    ['left', `${box.x}px`],
    ['top', `${box.y}px`],
    ['width', `${box.width}px`],
    ['height', `${box.height}px`],
    ['margin', '0'],
    ['box-sizing', 'border-box'],
  ]
}

function canonicalCssValue(value: string): string {
  return generate(parseCss(value, { context: 'value' }))
}

export function renderBoxDeclarations(box: NodeBoxOverride | undefined): string {
  return toBoxEntries(box)
    .map(([property, value]) => `${property}:${value}`)
    .join(';')
}

export function mergeInlineBoxOverrides(
  existing: string | undefined,
  box: NodeBoxOverride | undefined,
): string | undefined {
  const preserved: string[] = []
  let hasPositionFixed = false

  if (existing && existing.trim()) {
    try {
      const ast = parseCss(existing, { context: 'declarationList' })
      walk(ast, node => {
        if (node.type !== 'Declaration') return
        const property = node.property.toLowerCase()
        const value = generate(node.value)
        if (property === 'position' && value.toLowerCase() === 'fixed') {
          hasPositionFixed = true
        }
        if (MANAGED_BOX_PROPERTIES.has(property)) return
        preserved.push(`${property}:${value}`)
      })
    } catch {
      /* Drop malformed inline style; policy validation still runs during build. */
    }
  }

  if (!box) {
    if (!hasPositionFixed) return existing
    return preserved.length > 0 ? preserved.join(';') : undefined
  }

  const nextEntries = toBoxEntries(box).map(([property, value]) => `${property}:${value}`)
  const combined = [...preserved, ...nextEntries]
  return combined.length > 0 ? combined.join(';') : undefined
}

export function collectAllowedBoxOverrides(
  doc: SlideDocument | undefined,
): ReadonlyMap<string, ReadonlyMap<string, string>> {
  const allowed = new Map<string, Map<string, string>>()
  if (!doc) return allowed

  const record = (nodeId: string, box: NodeBoxOverride | undefined) => {
    const entries = toBoxEntries(box)
    if (entries.length === 0) return
    const map = new Map<string, string>()
    for (const [property, value] of entries) {
      map.set(property, canonicalCssValue(value))
    }
    allowed.set(nodeId, map)
  }

  record('__title', doc.titleBoxOverride)
  for (const node of doc.nodes) {
    record(node.id, node.boxOverride)
  }
  return allowed
}
