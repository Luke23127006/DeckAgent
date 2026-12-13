export function immutable<T>(value: T): T {
  if (value && typeof value === 'object') {
    for (const child of Object.values(value)) immutable(child)
    Object.freeze(value)
  }
  return value
}

export const isRecord = (value: unknown): value is Record<string, unknown> =>
  !!value && typeof value === 'object' && !Array.isArray(value)

export const only = (value: Record<string, unknown>, keys: readonly string[]) =>
  Object.keys(value).every(key => keys.includes(key))

export const text = (value: unknown): value is string =>
  typeof value === 'string' && !!value.trim() && value.isWellFormed()

export const texts = (value: unknown): value is string[] =>
  Array.isArray(value) && value.length > 0 && value.every(text)
