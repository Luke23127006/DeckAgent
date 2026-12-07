import type {
  MarkedSlideRegion,
  NodeStyleOverrides,
  SlideDocument,
  SlideEditOperation,
  SlideNode,
  StyleFontStyle,
  StyleFontWeight,
  StyleTextAlign,
} from '@deckagent/host-contracts'
import { clampBoxOverride } from './box-geometry.ts'
import type { EditorHistoryEntry, EditorState } from './editor-state.ts'

const MAX_UNDO_HISTORY = 100

function replaceNodeAt(nodes: readonly SlideNode[], index: number, replacement: SlideNode): readonly SlideNode[] {
  return nodes.map((node, current) => (current === index ? replacement : node))
}

function normalizeOverrides(overrides: NodeStyleOverrides | undefined): NodeStyleOverrides | undefined {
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

export function applyOperationToDocument(doc: SlideDocument, op: SlideEditOperation): SlideDocument {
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
    const normalized = normalizeOverrides(op.styleOverrides)
    if (op.nodeId === '__title') {
      const { titleStyleOverrides: _previous, ...rest } = doc
      return normalized === undefined ? rest : { ...rest, titleStyleOverrides: normalized }
    }
    const index = doc.nodes.findIndex(node => node.id === op.nodeId)
    const target = index === -1 ? undefined : doc.nodes[index]
    if (!target) return doc
    const { styleOverrides: _previous, ...rest } = target
    const nextNode: SlideNode = normalized === undefined ? rest : { ...rest, styleOverrides: normalized }
    return { ...doc, nodes: replaceNodeAt(doc.nodes, index, nextNode) }
  }
  if (op.kind === 'update-node-box') {
    const nextBox = op.boxOverride === undefined ? undefined : clampBoxOverride(op.boxOverride)
    if (op.nodeId === '__title') {
      const { titleBoxOverride: _previous, ...rest } = doc
      return nextBox === undefined ? rest : { ...rest, titleBoxOverride: nextBox }
    }
    const index = doc.nodes.findIndex(node => node.id === op.nodeId)
    const target = index === -1 ? undefined : doc.nodes[index]
    if (!target) return doc
    const { boxOverride: _previous, ...rest } = target
    const nextNode: SlideNode = nextBox === undefined ? rest : { ...rest, boxOverride: nextBox }
    return { ...doc, nodes: replaceNodeAt(doc.nodes, index, nextNode) }
  }
  if (op.kind === 'insert-node') {
    const index = op.index ?? doc.nodes.length
    const clamped = Math.max(0, Math.min(index, doc.nodes.length))
    return {
      ...doc,
      nodes: [...doc.nodes.slice(0, clamped), op.node, ...doc.nodes.slice(clamped)],
    }
  }
  if (op.kind === 'remove-node') {
    return { ...doc, nodes: doc.nodes.filter(node => node.id !== op.nodeId) }
  }
  if (op.kind === 'reorder-nodes') {
    const byId = new Map(doc.nodes.map(node => [node.id, node]))
    const ordered: SlideNode[] = []
    for (const id of op.nodeIds) {
      const node = byId.get(id)
      if (node) ordered.push(node)
    }
    return ordered.length === doc.nodes.length ? { ...doc, nodes: ordered } : doc
  }

  const index = doc.nodes.findIndex(node => node.id === op.nodeId)
  const target = index === -1 ? undefined : doc.nodes[index]
  if (!target) return doc

  if (
    op.kind === 'update-node-text' &&
    (target.kind === 'subtitle' || target.kind === 'lead' || target.kind === 'text' || target.kind === 'source-note')
  ) {
    return { ...doc, nodes: replaceNodeAt(doc.nodes, index, { ...target, text: op.text }) }
  }
  if (op.kind === 'update-bullets' && target.kind === 'bullets') {
    return { ...doc, nodes: replaceNodeAt(doc.nodes, index, { ...target, items: [...op.items] }) }
  }
  if (op.kind === 'update-columns' && target.kind === 'columns') {
    const columns = op.columns.map(col => ({ bullets: [...col.bullets] }))
    return { ...doc, nodes: replaceNodeAt(doc.nodes, index, { ...target, columns }) }
  }
  if (op.kind === 'update-metrics' && target.kind === 'metrics') {
    const items = op.items.map(item => ({ value: item.value, label: item.label }))
    return { ...doc, nodes: replaceNodeAt(doc.nodes, index, { ...target, items }) }
  }
  if (op.kind === 'update-image-caption' && target.kind === 'image') {
    const { caption: _previous, ...rest } = target
    const nextNode: SlideNode = op.caption === undefined ? rest : { ...rest, caption: op.caption }
    return { ...doc, nodes: replaceNodeAt(doc.nodes, index, nextNode) }
  }

  return doc
}

function buildInverseOperation(before: SlideDocument, op: SlideEditOperation): SlideEditOperation | undefined {
  if (op.kind === 'update-title') return { kind: 'update-title', title: before.title }
  if (op.kind === 'change-layout') return { kind: 'change-layout', layoutIntent: before.layoutIntent }
  if (op.kind === 'update-notes') {
    return before.notes === undefined ? { kind: 'update-notes' } : { kind: 'update-notes', notes: before.notes }
  }
  if (op.kind === 'update-node-style') {
    const previous =
      op.nodeId === '__title'
        ? before.titleStyleOverrides
        : before.nodes.find(node => node.id === op.nodeId)?.styleOverrides
    return previous
      ? { kind: 'update-node-style', nodeId: op.nodeId, styleOverrides: previous }
      : { kind: 'update-node-style', nodeId: op.nodeId }
  }
  if (op.kind === 'update-node-box') {
    const previous =
      op.nodeId === '__title' ? before.titleBoxOverride : before.nodes.find(node => node.id === op.nodeId)?.boxOverride
    return previous
      ? { kind: 'update-node-box', nodeId: op.nodeId, boxOverride: previous }
      : { kind: 'update-node-box', nodeId: op.nodeId }
  }
  if (op.kind === 'insert-node') return { kind: 'remove-node', nodeId: op.node.id }
  if (op.kind === 'remove-node') {
    const index = before.nodes.findIndex(node => node.id === op.nodeId)
    const removed = index === -1 ? undefined : before.nodes[index]
    return removed ? { kind: 'insert-node', node: removed, index } : undefined
  }
  if (op.kind === 'reorder-nodes') {
    return { kind: 'reorder-nodes', nodeIds: before.nodes.map(node => node.id) }
  }

  const target = before.nodes.find(node => node.id === op.nodeId)
  if (!target) return undefined

  if (
    op.kind === 'update-node-text' &&
    (target.kind === 'subtitle' || target.kind === 'lead' || target.kind === 'text' || target.kind === 'source-note')
  ) {
    return { kind: 'update-node-text', nodeId: target.id, text: target.text }
  }
  if (op.kind === 'update-bullets' && target.kind === 'bullets') {
    return { kind: 'update-bullets', nodeId: target.id, items: [...target.items] }
  }
  if (op.kind === 'update-columns' && target.kind === 'columns') {
    return {
      kind: 'update-columns',
      nodeId: target.id,
      columns: target.columns.map(col => ({ bullets: [...col.bullets] })),
    }
  }
  if (op.kind === 'update-metrics' && target.kind === 'metrics') {
    return {
      kind: 'update-metrics',
      nodeId: target.id,
      items: target.items.map(item => ({ value: item.value, label: item.label })),
    }
  }
  if (op.kind === 'update-image-caption' && target.kind === 'image') {
    return target.caption === undefined
      ? { kind: 'update-image-caption', nodeId: target.id }
      : { kind: 'update-image-caption', nodeId: target.id, caption: target.caption }
  }

  return undefined
}

export function applyLocalEdit(state: EditorState, op: SlideEditOperation): EditorState {
  if (!state.draft) return state
  const after = applyOperationToDocument(state.draft, op)
  if (after === state.draft) return state

  const entry: EditorHistoryEntry = {
    before: state.draft,
    after,
    op,
    inverseOp: buildInverseOperation(state.draft, op),
  }
  const undoStack = [...state.undoStack, entry].slice(-MAX_UNDO_HISTORY)

  return {
    ...state,
    draft: after,
    undoStack,
    redoStack: [],
    pendingOps: [...state.pendingOps, op],
    lastErrorCode: undefined,
  }
}

export function undoEdit(state: EditorState): EditorState {
  if (state.undoStack.length === 0) return state
  const entry = state.undoStack[state.undoStack.length - 1]
  if (!entry) return state

  return {
    ...state,
    draft: entry.before,
    undoStack: state.undoStack.slice(0, -1),
    redoStack: [...state.redoStack, entry],
    pendingOps: entry.inverseOp ? [...state.pendingOps, entry.inverseOp] : state.pendingOps,
    lastErrorCode: undefined,
  }
}

export function redoEdit(state: EditorState): EditorState {
  if (state.redoStack.length === 0) return state
  const entry = state.redoStack[state.redoStack.length - 1]
  if (!entry) return state

  return {
    ...state,
    draft: entry.after,
    undoStack: [...state.undoStack, entry].slice(-MAX_UNDO_HISTORY),
    redoStack: state.redoStack.slice(0, -1),
    pendingOps: [...state.pendingOps, entry.op],
    lastErrorCode: undefined,
  }
}

function sameMarkedRegion(left: MarkedSlideRegion, right: MarkedSlideRegion): boolean {
  return left.slideId === right.slideId && left.nodeId === right.nodeId && left.subPath === right.subPath
}

export function toggleMarkedRegion(state: EditorState, region: MarkedSlideRegion): EditorState {
  const exists = state.markedRegions.some(item => sameMarkedRegion(item, region))
  const markedRegions = exists
    ? state.markedRegions.filter(item => !sameMarkedRegion(item, region))
    : [...state.markedRegions, region]
  return { ...state, markedRegions }
}
