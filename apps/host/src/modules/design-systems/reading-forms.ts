import { DesignError, validPlacement } from '@deckagent/design'
import type { LogoPlacement } from '@deckagent/host-contracts'
import { isRecord } from './ooxml-theme.ts'

const TOOL_ARGS_LIMIT = 128 * 1024
/** The sources that the Host gives to a layout. A repeated one is no content of the model. */
const LAYOUT_SOURCES = ['agent', 'sample', 'deck', 'user']

/** The end of the first complete object or list of a JSON text, or -1. */
function valueEnd(text: string): number {
  let depth = 0
  let quoted = false
  for (let at = 0; at < text.length; at += 1) {
    const mark = text[at]
    if (quoted) {
      if (mark === '\\') at += 1
      else if (mark === '"') quoted = false
    } else if (mark === '"') quoted = true
    else if (mark === '{' || mark === '[') depth += 1
    else if (mark === '}' || mark === ']') {
      depth -= 1
      if (depth === 0) return at + 1
    }
  }
  return -1
}

/** The object of a text with one closing mark before its last keys, as in `{"rules":[]},"files":[]}`, or undefined. */
function joinedObject(text: string, end: number): unknown {
  if (end < 0 || !/^\s*,\s*"/u.test(text.slice(end))) return undefined
  try {
    const first: unknown = JSON.parse(text.slice(0, end))
    const last: unknown = JSON.parse('{' + text.slice(end).replace(/^\s*,/u, ''))
    if (!isRecord(first) || !isRecord(last)) return undefined
    // A key in both parts has two values, and the Host cannot know the correct one.
    return Object.keys(last).some(key => Object.hasOwn(first, key)) ? undefined : { ...first, ...last }
  } catch {
    return undefined
  }
}

/**
 * The value of a JSON text. Closing marks after a complete value have no content, so they are ignored. An object can
 * also have one closing mark before its last keys.
 */
function parseJson(text: string): unknown {
  const end = valueEnd(text)
  const joined = joinedObject(text, end)
  if (joined !== undefined) return joined
  const body = end > 0 && /^[\s"}\]]*$/u.test(text.slice(end)) ? text.slice(0, end) : text
  try {
    return JSON.parse(body)
  } catch (error) {
    const detail = error instanceof SyntaxError ? ' ' + error.message : ''
    throw new DesignError('DESIGN_READING_INVALID', 'The argument json is not valid JSON.' + detail)
  }
}

/**
 * The components by name, from a list of components. The styles of a component are numbers, so its one text is the
 * name. A list with another text or with an equal name stays as it is.
 */
function componentRecord(list: readonly unknown[]): unknown {
  const record = new Map<string, unknown>()
  for (const item of list) {
    if (!isRecord(item)) return list
    const entries = Object.entries(item)
    const [name, ...others] = entries.flatMap(([, value]) => (typeof value === 'string' ? [value] : []))
    if (name === undefined || others.length > 0 || record.has(name)) return list
    record.set(name, Object.fromEntries(entries.filter(([, value]) => value !== name)))
  }
  return Object.fromEntries(record)
}

/** The layout without the source of the Host. A text is the ID of a layout. */
function layoutForm(item: unknown): unknown {
  if (typeof item === 'string') return { id: item }
  if (!isRecord(item) || !LAYOUT_SOURCES.some(source => source === item['source'])) return item
  const { source: _source, ...layout } = item
  return layout
}

/**
 * The reading in the argument of the tool. The Host corrects a form error only when the content does not change: no
 * `from` in an unused item, a list of components, a layout as its ID or with its source, one question as a text, and a
 * closing mark at a wrong place. The profile that the Host sends has the kinds of the starting rules, so a repeated
 * list of kinds is no content.
 */
export function decodeToolReading(args: unknown): unknown {
  if (
    !isRecord(args) ||
    typeof args['json'] !== 'string' ||
    Object.keys(args).length !== 1 ||
    Buffer.byteLength(args['json']) > TOOL_ARGS_LIMIT
  )
    throw new DesignError(
      'DESIGN_READING_INVALID',
      'Send one argument json: a JSON text of at most ' + TOOL_ARGS_LIMIT + ' bytes.',
    )
  const json = parseJson(args['json'])
  if (!isRecord(json)) return json

  const { notUsed, profile, insights } = json
  const reading = {
    ...json,
    ...(isRecord(insights) && typeof insights['questions'] === 'string'
      ? { insights: { ...insights, questions: [insights['questions']] } }
      : {}),
    ...(Array.isArray(notUsed)
      ? { notUsed: notUsed.map((item: unknown) => (isRecord(item) ? { from: null, ...item } : item)) }
      : {}),
  }
  if (!isRecord(profile)) return reading
  const { ruleKinds: _kinds, ...others } = profile
  const { components, layouts } = others
  return {
    ...reading,
    profile: {
      ...others,
      ...(Array.isArray(components) ? { components: componentRecord(components) } : {}),
      ...(Array.isArray(layouts) ? { layouts: layouts.map(layoutForm) } : {}),
    },
  }
}

export const LOGO_REASON =
  'The source does not give the corner and the size of the logo. Choose the place in the review.'

/**
 * The fields of a reading without a logo place that has no size or no known corner. A source can give only one of them,
 * as in "Make the logo larger", so the other one comes from the `current` place. Without it the user chooses the place in
 * the review (FR-099.h), so such a place does not refuse the reading. `unused` tells the corner that the source gives.
 */
export function separateLogo(
  fields: Readonly<Record<string, unknown>>,
  current: LogoPlacement | undefined,
): {
  readonly fields: Readonly<Record<string, unknown>>
  readonly unused: { readonly text: string; readonly reason: string } | null
} {
  const { logo, ...rest } = fields
  if (logo === undefined || logo === null) return { fields: rest, unused: null }
  if (!isRecord(logo)) return { fields: rest, unused: { text: 'Logo position', reason: LOGO_REASON } }
  const isEmpty = (logo['corner'] ?? logo['size'] ?? null) === null
  const corner = logo['corner'] ?? (isEmpty ? undefined : current?.corner)
  const size = logo['size'] ?? (isEmpty ? undefined : current?.size)
  if (validPlacement({ corner, size }))
    return { fields: { ...rest, logo: { from: null, ...logo, corner, size } }, unused: null }
  const place = validPlacement({ corner, size: 'small' }) ? `Logo position: ${String(corner)}` : 'Logo position'
  return { fields: rest, unused: { text: place, reason: LOGO_REASON } }
}
