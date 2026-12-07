import { parseFragment, serialize } from 'parse5'
import type { DefaultTreeAdapterMap } from 'parse5'
import { decodeSlideDocument } from '@deckagent/presentation-document'
import type { FormatContext, NodeBoxOverride, NodeStyleOverrides, SlideNode } from '@deckagent/presentation-document'
import { mergeInlineBoxOverrides } from './box-overrides.ts'
import { mergeInlineStyleOverrides } from './style-overrides.ts'

type HtmlNode = DefaultTreeAdapterMap['node']
type HtmlElement = DefaultTreeAdapterMap['element']
type HtmlParentNode = DefaultTreeAdapterMap['parentNode']

const KNOWN_LAYOUT_CLASSES = new Set([
  'da-cover',
  'da-section',
  'da-title-body',
  'da-two-column',
  'da-key-figures',
  'da-image-text',
  'da-image-pair',
])

const escapeHtml = (value: string): string =>
  value
    .replaceAll('&', '&amp;')
    .replaceAll('<', '&lt;')
    .replaceAll('>', '&gt;')
    .replaceAll('"', '&quot;')
    .replaceAll("'", '&#39;')

function isElement(node: HtmlNode): node is HtmlElement {
  return 'tagName' in node
}

function getAttr(element: HtmlElement, name: string): string | undefined {
  return element.attrs.find(attr => attr.name === name)?.value
}

function setAttr(element: HtmlElement, name: string, value: string): void {
  const existing = element.attrs.find(attr => attr.name === name)
  if (existing) {
    existing.value = value
    return
  }
  element.attrs.push({ name, value })
}

function removeAttr(element: HtmlElement, name: string): void {
  const index = element.attrs.findIndex(attr => attr.name === name)
  if (index !== -1) element.attrs.splice(index, 1)
}

function applyElementOverrides(
  element: HtmlElement,
  styleOverrides: NodeStyleOverrides | undefined,
  boxOverride: NodeBoxOverride | undefined,
  allowBoxOverrides: boolean,
): void {
  let nextStyle = mergeInlineStyleOverrides(getAttr(element, 'style'), styleOverrides)
  if (allowBoxOverrides) {
    nextStyle = mergeInlineBoxOverrides(nextStyle, boxOverride)
  }
  if (nextStyle === undefined) {
    removeAttr(element, 'style')
    return
  }
  setAttr(element, 'style', nextStyle)
}

function replaceChildrenWithMarkup(element: HtmlElement, markup: string): void {
  const fragment = parseFragment(markup)
  for (const child of fragment.childNodes) {
    child.parentNode = element
  }
  element.childNodes = fragment.childNodes
}

function renderNodeInnerHtml(node: SlideNode, hostTagName: string): string | null {
  switch (node.kind) {
    case 'subtitle':
    case 'lead':
    case 'text':
    case 'source-note':
      return escapeHtml(node.text)
    case 'bullets': {
      const items = node.items.map(item => `<li>${escapeHtml(item)}</li>`).join('')
      return hostTagName === 'ul' || hostTagName === 'ol' ? items : `<ul>${items}</ul>`
    }
    case 'columns':
      return node.columns
        .map(col => `<ul>${col.bullets.map(item => `<li>${escapeHtml(item)}</li>`).join('')}</ul>`)
        .join('')
    case 'metrics':
      return node.items
        .map(metric => `<div><strong>${escapeHtml(metric.value)}</strong><p>${escapeHtml(metric.label)}</p></div>`)
        .join('')
    case 'image': {
      if (hostTagName === 'img') return null
      const caption = node.caption ? `<figcaption>${escapeHtml(node.caption)}</figcaption>` : ''
      return `<img src="asset:${escapeHtml(node.assetId)}" alt="${escapeHtml(node.caption ?? 'Illustration')}">${caption}`
    }
  }
}

function hasLayoutMismatch(root: HtmlParentNode, expectedLayoutId: string): boolean {
  let mismatch = false
  const expectedClass = `da-${expectedLayoutId}`

  const walk = (node: HtmlNode): void => {
    if (mismatch) return
    if (isElement(node)) {
      if (node.tagName === 'style') return
      const classAttr = getAttr(node, 'class')
      if (classAttr) {
        const classes = classAttr.split(/\s+/).filter(Boolean)
        for (const cls of classes) {
          if (KNOWN_LAYOUT_CLASSES.has(cls) && cls !== expectedClass) {
            mismatch = true
            return
          }
        }
      }
      const layoutAttr = getAttr(node, 'data-layout-intent')
      if (layoutAttr && layoutAttr !== expectedLayoutId) {
        mismatch = true
        return
      }
    }
    if ('childNodes' in node) {
      for (const child of node.childNodes) walk(child)
    }
  }

  walk(root)
  return mismatch
}

export function patchHtmlSource(
  previousSource: string,
  input: FormatContext,
  fallbackStarter: (input: FormatContext) => string,
): string {
  if (!input.document) return fallbackStarter(input)
  const document = decodeSlideDocument(input.document)
  const root = parseFragment(previousSource)

  if (hasLayoutMismatch(root, document.layoutIntent) || hasLayoutMismatch(root, input.layoutId)) {
    return fallbackStarter(input)
  }

  const bindings = new Map<string, { parent: HtmlParentNode; element: HtmlElement }>()
  let duplicateBinding = false

  const collect = (node: HtmlNode, parent: HtmlParentNode | null): void => {
    if (duplicateBinding) return
    if (isElement(node)) {
      if (node.tagName === 'style') return
      const key = getAttr(node, 'data-node-id')
      if (key && parent) {
        if (bindings.has(key)) {
          duplicateBinding = true
          return
        }
        bindings.set(key, { parent, element: node })
      }
    }
    if ('childNodes' in node) {
      for (const child of node.childNodes) collect(child, node)
    }
  }

  collect(root, null)
  if (duplicateBinding) return fallbackStarter(input)

  const expectedNodeIds = new Set<string>(['__title', ...document.nodes.map(node => node.id)])

  for (const [id, binding] of bindings) {
    if (!expectedNodeIds.has(id)) {
      const index = binding.parent.childNodes.indexOf(binding.element)
      if (index !== -1) binding.parent.childNodes.splice(index, 1)
    }
  }

  const allowBoxOverrides = input.allowUserBoxOverrides === true
  const titleBinding = bindings.get('__title')
  if (!titleBinding) return fallbackStarter(input)
  replaceChildrenWithMarkup(titleBinding.element, escapeHtml(document.title))
  applyElementOverrides(
    titleBinding.element,
    document.titleStyleOverrides,
    document.titleBoxOverride,
    allowBoxOverrides,
  )

  for (const node of document.nodes) {
    const binding = bindings.get(node.id)
    if (!binding) return fallbackStarter(input)
    applyElementOverrides(binding.element, node.styleOverrides, node.boxOverride, allowBoxOverrides)
    if (node.kind === 'image' && binding.element.tagName === 'img') {
      if (node.caption) return fallbackStarter(input)
      setAttr(binding.element, 'src', `asset:${node.assetId}`)
      setAttr(binding.element, 'alt', 'Illustration')
      continue
    }
    const innerHtml = renderNodeInnerHtml(node, binding.element.tagName)
    if (innerHtml === null) return fallbackStarter(input)
    replaceChildrenWithMarkup(binding.element, innerHtml)
  }

  return serialize(root)
}
