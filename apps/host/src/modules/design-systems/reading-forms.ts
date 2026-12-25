import { DesignError } from '@deckagent/design'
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

/** The value of a JSON text. Closing marks after a complete value have no content, so they are ignored. */
function parseJson(text: string): unknown {
  const end = valueEnd(text)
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
 * `conflicts`, no `from` in an unused item, a list of components, a layout as its ID or with its source, and closing
 * marks after the object. The decoders refuse all other errors, so that the model repairs them.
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

  const { notUsed, profile } = json
  const reading = {
    conflicts: [],
    ...json,
    ...(Array.isArray(notUsed)
      ? { notUsed: notUsed.map((item: unknown) => (isRecord(item) ? { from: null, ...item } : item)) }
      : {}),
  }
  if (!isRecord(profile)) return reading
  const { components, layouts } = profile
  return {
    ...reading,
    profile: {
      ...profile,
      ...(Array.isArray(components) ? { components: componentRecord(components) } : {}),
      ...(Array.isArray(layouts) ? { layouts: layouts.map(layoutForm) } : {}),
    },
  }
}
