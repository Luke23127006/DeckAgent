export interface TextMessage {
  readonly role: string
  readonly content: string
  readonly attachments?: readonly { readonly name: string }[]
}

const titleLength = 64
const autoTitleMaxChars = 60

/** Deterministic instant auto-title from the first user prompt (Decision: auto-title strategy). */
export function deriveAutoTitle(input: string): string {
  const cleaned = input
    .replace(/```[a-zA-Z0-9_-]*/g, ' ')
    .replace(/https?:\/\/[^\s]+/gi, ' ')
    .replace(/[#*_`]/g, '')
    .replace(/\s+/g, ' ')
    .trim()
  if (!cleaned) return 'New chat'
  const characters = [...cleaned]
  if (characters.length <= autoTitleMaxChars) return cleaned
  const head = characters.slice(0, autoTitleMaxChars)
  let boundary = -1
  for (let index = head.length - 1; index >= 0; index--) {
    if (/\s/.test(head[index] ?? '')) {
      boundary = index
      break
    }
  }
  const truncated = boundary > 0 ? head.slice(0, boundary).join('').trimEnd() : head.join('')
  return truncated || 'New chat'
}

/** A chat is named from its content: the first user message, on one line, cut to 64 characters. */
export function chatTitle(messages: readonly TextMessage[]): string {
  const message = messages.find(message => message.role === 'user')
  const first = (message?.content.trim() || (message?.role === 'user' ? message.attachments?.[0]?.name : '') || '')
    .replace(/\s+/g, ' ')
    .trim()
  if (!first) return ''
  const characters = [...first]
  return characters.length > titleLength ? `${characters.slice(0, titleLength).join('')}…` : first
}

/** Words are compared after NFC normalization, without case. */
export function searchWords(value: string): readonly string[] {
  return value.normalize('NFC').toLocaleLowerCase().split(/\s+/).filter(Boolean)
}

/** A chat matches when every word appears in its name or in the text of its conversation. */
export function chatMatches(title: string, messages: readonly TextMessage[], words: readonly string[]): boolean {
  if (!words.length) return false
  const text = [
    title,
    ...messages
      .filter(message => message.role === 'user' || message.role === 'assistant')
      .map(message => message.content),
  ]
    .join('\n')
    .normalize('NFC')
    .toLocaleLowerCase()
  return words.every(word => text.includes(word))
}
