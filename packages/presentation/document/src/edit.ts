import { FormatError } from './contracts.ts'
import type {
  ContentOrigin,
  NodeStyleOverrides,
  SlideDocument,
  SlideEditOperation,
  SlideNode,
  StyleFontStyle,
  StyleFontWeight,
  StyleTextAlign,
} from './contracts.ts'
import { decodeSlideDocument, documentText } from './index.ts'

const normalizeText = (value: string) => value.replace(/\s+/g, ' ').trim()

function failEdit(path: string, expected: string): never {
  throw new FormatError('SLIDE_DOCUMENT_INVALID', [
    { code: 'SLIDE_DOCUMENT_INVALID', path, message: 'Invalid slide edit operation.', expected },
  ])
}

function findNodeIndex(nodes: readonly SlideNode[], nodeId: string): number {
  const index = nodes.findIndex(node => node.id === nodeId)
  if (index === -1) failEdit(`nodes.${nodeId}`, 'An existing node ID on the slide')
  return index
}

function replaceNodeAt(nodes: readonly SlideNode[], index: number, replacement: SlideNode): SlideNode[] {
  return nodes.map((node, current) => (current === index ? replacement : node))
}

function normalizeStyleOverrides(overrides: NodeStyleOverrides | undefined): NodeStyleOverrides | undefined {
  if (!overrides) return undefined
  const next: {
    color?: string
    backgroundColor?: string
    fontFamily?: string
    fontSizePx?: number
    fontWeight?: StyleFontWeight
    fontStyle?: StyleFontStyle
    textAlign?: StyleTextAlign
  } = {}
  if (overrides.color !== undefined) next.color = overrides.color
  if (overrides.backgroundColor !== undefined) next.backgroundColor = overrides.backgroundColor
  if (overrides.fontFamily !== undefined) next.fontFamily = overrides.fontFamily
  if (overrides.fontSizePx !== undefined) next.fontSizePx = overrides.fontSizePx
  if (overrides.fontWeight !== undefined) next.fontWeight = overrides.fontWeight
  if (overrides.fontStyle !== undefined) next.fontStyle = overrides.fontStyle
  if (overrides.textAlign !== undefined) next.textAlign = overrides.textAlign
  return Object.keys(next).length > 0 ? next : undefined
}

function applySingleOperation(doc: SlideDocument, op: SlideEditOperation): SlideDocument {
  if (op.kind === 'update-title') return { ...doc, title: op.title }

  if (op.kind === 'change-layout') {
    const { titleBoxOverride: _previousBox, ...restDoc } = doc
    const nodes = doc.nodes.map(node => {
      const { boxOverride: _nodeBox, ...restNode } = node
      return restNode
    })
    return { ...restDoc, layoutIntent: op.layoutIntent, nodes }
  }

  if (op.kind === 'update-notes') {
    const { notes: _previous, ...rest } = doc
    return op.notes === undefined ? rest : { ...rest, notes: op.notes }
  }

  if (op.kind === 'update-node-style') {
    const normalized = normalizeStyleOverrides(op.styleOverrides)
    if (op.nodeId === '__title') {
      const { titleStyleOverrides: _previous, ...rest } = doc
      return normalized === undefined ? rest : { ...rest, titleStyleOverrides: normalized }
    }
    const index = findNodeIndex(doc.nodes, op.nodeId)
    const target = doc.nodes[index]
    if (!target) failEdit(`nodes.${op.nodeId}`, 'An existing node ID on the slide')
    const { styleOverrides: _previous, ...rest } = target
    const nextNode: SlideNode = normalized === undefined ? rest : { ...rest, styleOverrides: normalized }
    return { ...doc, nodes: replaceNodeAt(doc.nodes, index, nextNode) }
  }

  if (op.kind === 'update-node-box') {
    if (op.nodeId === '__title') {
      const { titleBoxOverride: _previous, ...rest } = doc
      return op.boxOverride === undefined ? rest : { ...rest, titleBoxOverride: { ...op.boxOverride } }
    }
    const index = findNodeIndex(doc.nodes, op.nodeId)
    const target = doc.nodes[index]
    if (!target) failEdit(`nodes.${op.nodeId}`, 'An existing node ID on the slide')
    const { boxOverride: _previous, ...rest } = target
    const nextNode: SlideNode = op.boxOverride === undefined ? rest : { ...rest, boxOverride: { ...op.boxOverride } }
    return { ...doc, nodes: replaceNodeAt(doc.nodes, index, nextNode) }
  }

  if (op.kind === 'insert-node') {
    const index = op.index ?? doc.nodes.length
    if (!Number.isSafeInteger(index) || index < 0 || index > doc.nodes.length) {
      failEdit('operation.index', 'An integer index within the slide node list')
    }

    const nextNodes = [...doc.nodes.slice(0, index), op.node, ...doc.nodes.slice(index)]
    return { ...doc, nodes: nextNodes }
  }

  if (op.kind === 'remove-node') {
    const index = findNodeIndex(doc.nodes, op.nodeId)
    return { ...doc, nodes: doc.nodes.filter((_, current) => current !== index) }
  }

  if (op.kind === 'reorder-nodes') {
    if (op.nodeIds.length !== doc.nodes.length || new Set(op.nodeIds).size !== doc.nodes.length) {
      failEdit('operation.nodeIds', 'Every existing node ID exactly once')
    }

    const byId = new Map(doc.nodes.map(node => [node.id, node]))
    const ordered: SlideNode[] = []
    for (const id of op.nodeIds) {
      const node = byId.get(id)
      if (!node) failEdit(`operation.nodeIds.${id}`, 'An existing node ID on the slide')
      ordered.push(node)
    }

    return { ...doc, nodes: ordered }
  }

  const index = findNodeIndex(doc.nodes, op.nodeId)
  const target = doc.nodes[index]
  if (!target) failEdit(`nodes.${op.nodeId}`, 'An existing node ID on the slide')

  if (op.kind === 'update-node-text') {
    if (
      target.kind !== 'subtitle' &&
      target.kind !== 'lead' &&
      target.kind !== 'text' &&
      target.kind !== 'source-note'
    ) {
      failEdit(`nodes.${op.nodeId}`, 'A text node for update-node-text')
    }

    return { ...doc, nodes: replaceNodeAt(doc.nodes, index, { ...target, text: op.text }) }
  }

  if (op.kind === 'update-bullets') {
    if (target.kind !== 'bullets') failEdit(`nodes.${op.nodeId}`, 'A bullets node for update-bullets')
    return { ...doc, nodes: replaceNodeAt(doc.nodes, index, { ...target, items: [...op.items] }) }
  }

  if (op.kind === 'update-columns') {
    if (target.kind !== 'columns') failEdit(`nodes.${op.nodeId}`, 'A columns node for update-columns')
    const columns = op.columns.map(column => ({ bullets: [...column.bullets] }))
    return { ...doc, nodes: replaceNodeAt(doc.nodes, index, { ...target, columns }) }
  }

  if (op.kind === 'update-metrics') {
    if (target.kind !== 'metrics') failEdit(`nodes.${op.nodeId}`, 'A metrics node for update-metrics')
    const items = op.items.map(item => ({ value: item.value, label: item.label }))
    return { ...doc, nodes: replaceNodeAt(doc.nodes, index, { ...target, items }) }
  }

  if (op.kind === 'update-image-caption') {
    if (target.kind !== 'image') failEdit(`nodes.${op.nodeId}`, 'An image node for update-image-caption')
    const { caption: _previous, ...rest } = target
    const nextNode: SlideNode = op.caption === undefined ? rest : { ...rest, caption: op.caption }
    return { ...doc, nodes: replaceNodeAt(doc.nodes, index, nextNode) }
  }

  if (target.kind !== 'image') failEdit(`nodes.${op.nodeId}`, 'An image node for replace-image')
  return { ...doc, nodes: replaceNodeAt(doc.nodes, index, { ...target, assetId: op.assetId }) }
}

function reconcileProvenance(
  previousProvenance: readonly ContentOrigin[],
  nextDoc: SlideDocument,
): readonly ContentOrigin[] {
  const texts = documentText(nextDoc)
  const normalizedTexts = new Set(texts.map(normalizeText))
  const kept: ContentOrigin[] = []
  const covered = new Set<string>()

  for (const entry of previousProvenance) {
    const key = normalizeText(entry.text)
    if (!normalizedTexts.has(key) || covered.has(key)) continue
    kept.push(entry)
    covered.add(key)
  }

  for (const text of texts) {
    const key = normalizeText(text)
    if (covered.has(key)) continue
    kept.push({ text, kind: 'wording', origin: 'user' })
    covered.add(key)
  }

  return kept
}

export function applySlideEditOperations(doc: SlideDocument, ops: readonly SlideEditOperation[]): SlideDocument {
  if (!Array.isArray(ops) || ops.length === 0) {
    failEdit('operations', 'At least one slide edit operation')
  }

  let current = decodeSlideDocument(doc)
  const baseProvenance = current.provenance

  for (const op of ops) {
    current = applySingleOperation(current, op)
  }

  const candidate = decodeSlideDocument({ ...current, provenance: [] })
  const provenance = reconcileProvenance(baseProvenance, candidate)
  return decodeSlideDocument({ ...candidate, provenance })
}
