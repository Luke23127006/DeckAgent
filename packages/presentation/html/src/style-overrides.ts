import { generate, parse as parseCss, walk } from 'css-tree'
import type { NodeStyleOverrides, SlideDocument } from '@deckagent/presentation-document'

const FONT_WEIGHT_CSS = {
  normal: '400',
  medium: '500',
  semibold: '600',
  bold: '700',
} as const

const MANAGED_PROPERTIES = new Set([
  'color',
  'background-color',
  'font-family',
  'font-size',
  'font-weight',
  'font-style',
  'text-align',
])

const escapeAttr = (value: string): string =>
  value.replaceAll('&', '&amp;').replaceAll('"', '&quot;').replaceAll('<', '&lt;').replaceAll('>', '&gt;')

function toStyleEntries(overrides: NodeStyleOverrides | undefined): readonly (readonly [string, string])[] {
  if (!overrides) return []
  const entries: [string, string][] = []
  if (overrides.color !== undefined) entries.push(['color', overrides.color])
  if (overrides.backgroundColor !== undefined) entries.push(['background-color', overrides.backgroundColor])
  if (overrides.fontFamily !== undefined) entries.push(['font-family', overrides.fontFamily])
  if (overrides.fontSizePx !== undefined) entries.push(['font-size', `${overrides.fontSizePx}px`])
  if (overrides.fontWeight !== undefined) entries.push(['font-weight', FONT_WEIGHT_CSS[overrides.fontWeight]])
  if (overrides.fontStyle !== undefined) entries.push(['font-style', overrides.fontStyle])
  if (overrides.textAlign !== undefined) entries.push(['text-align', overrides.textAlign])
  return entries
}

function canonicalCssValue(value: string): string {
  return generate(parseCss(value, { context: 'value' }))
}

export function renderStyleDeclarations(overrides: NodeStyleOverrides | undefined): string {
  return toStyleEntries(overrides)
    .map(([property, value]) => `${property}:${value}`)
    .join(';')
}

export function renderStyleAttr(overrides: NodeStyleOverrides | undefined): string {
  const declarations = renderStyleDeclarations(overrides)
  return declarations ? ` style="${escapeAttr(declarations)}"` : ''
}

export function mergeInlineStyleOverrides(
  existing: string | undefined,
  overrides: NodeStyleOverrides | undefined,
): string | undefined {
  const preserved: string[] = []
  if (existing && existing.trim()) {
    try {
      const ast = parseCss(existing, { context: 'declarationList' })
      walk(ast, node => {
        if (node.type !== 'Declaration') return
        const property = node.property.toLowerCase()
        if (MANAGED_PROPERTIES.has(property)) return
        preserved.push(`${property}:${generate(node.value)}`)
      })
    } catch {
      /* Drop malformed inline style; policy validation still runs during build. */
    }
  }

  const nextEntries = toStyleEntries(overrides).map(([property, value]) => `${property}:${value}`)
  const combined = [...preserved, ...nextEntries]
  return combined.length > 0 ? combined.join(';') : undefined
}

export function collectAllowedStyleOverrides(
  doc: SlideDocument | undefined,
): ReadonlyMap<string, ReadonlyMap<string, string>> {
  const allowed = new Map<string, Map<string, string>>()
  if (!doc) return allowed

  const record = (nodeId: string, overrides: NodeStyleOverrides | undefined) => {
    const entries = toStyleEntries(overrides)
    if (entries.length === 0) return
    const map = new Map<string, string>()
    for (const [property, value] of entries) {
      map.set(property, canonicalCssValue(value))
    }
    allowed.set(nodeId, map)
  }

  record('__title', doc.titleStyleOverrides)
  for (const node of doc.nodes) {
    record(node.id, node.styleOverrides)
  }
  return allowed
}
