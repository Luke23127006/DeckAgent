import type { BrandSource } from '@deckagent/design'
import type { BrandTextFile } from './brand-files.store.ts'

// A hex color is one word, also when a letter without a case touches it, as in Japanese. Marks between words, as the
// marks of a list, a table or an emphasis, are no part of a quote.
const WORD = /#[0-9a-f]{6}(?![\p{LC}\p{N}])|[\p{L}\p{M}\p{N}]+/giu
const SENTENCE_END = /[\p{Sentence_Terminal};]/u
const LIST_NUMBER = /^\s*\(?(?:\d{1,3}|\p{L})\)\s*$/u
// The number of a section, as in "2.1 Logo". A sentence that starts with a number goes on in lower case.
const SECTION_NUMBER = /^\s*\d{1,3}(?:\.\d{1,3})+\.?\s+$/u
const LINE_END = /[\p{Sentence_Terminal};:]["'\u2019\u201d\u00bb)]*\s*$/u

/** The words of a text in NFKC and lower case, so that a ligature and a digit of another width are the usual letters. */
export const quoteWords = (text: string) =>
  Array.from(text.normalize('NFKC').matchAll(WORD), match => match[0].toLowerCase())

/** The words of a text as one key. The model can give a sentence again with other marks or capitals. */
export const wordKey = (text: string) => quoteWords(text).join(' ')

/**
 * The words as one text, with the start of each word. A page can break a word at the end of a line or between two fonts,
 * so a break between letters is no difference. Two numbers stay two numbers, because 1.5 is not 15.
 */
function joinWords(words: readonly string[]): { readonly text: string; readonly offsets: readonly number[] } {
  let text = '',
    last = ''
  const offsets = words.map(word => {
    if (/\p{N}$/u.test(last) && /^\p{N}/u.test(word)) text += ' '
    const offset = text.length
    text += word
    last = word
    return offset
  })
  return { text, offsets }
}

/** True when the text has the words of the quote, also as a part of a sentence. */
export function hasQuote(text: string, quote: string): boolean {
  const wanted = joinWords(quoteWords(quote)).text
  return wanted !== '' && joinWords(quoteWords(text)).text.includes(wanted)
}

/** The words of one text part, with the words that start a line or a sentence. */
interface Pieces {
  readonly joined: ReturnType<typeof joinWords>
  readonly starts: ReadonlySet<number>
  /** The number of the word after each end of a word in `joined`. */
  readonly nextOf: ReadonlyMap<number, number>
  readonly lines: readonly string[]
  /** The line of each word. */
  readonly lineOf: readonly number[]
}

/** The name of the file that gives a part. The label of a part from a ZIP file ends with the name of its file. */
export function entryName(file: string, label: string): string {
  const isZip = file.toLowerCase().endsWith('.zip')
  return (isZip ? /\((.+)\)$/u.exec(label)?.[1] : undefined) ?? file
}

function readPieces(text: string, isPdf: boolean): Pieces {
  const words: string[] = [],
    lineOf: number[] = []
  const starts = new Set<number>()
  const lines = text.split(/\r\n|[\n\r]/u)
  let isOpen = false

  for (const [at, original] of lines.entries()) {
    const line = original.normalize('NFKC')
    // A PDF line that starts in lower case after an open line is a part of the same sentence.
    const goesOn = isPdf && isOpen && /^\s*\p{Ll}/u.test(line)
    let from = 0
    for (const [index, match] of [...line.matchAll(WORD)].entries()) {
      const gap = line.slice(from, match.index)
      const isDecimal = gap === '.' && /\d$/u.test(line.slice(0, from)) && /^\d/u.test(match[0])
      const before = line.slice(0, match.index)
      const isAfterNumber =
        (index === 1 && LIST_NUMBER.test(before)) || (SECTION_NUMBER.test(before) && !/^\p{Ll}/u.test(match[0]))
      if (index === 0 ? !goesOn : isAfterNumber || (SENTENCE_END.test(gap) && !isDecimal)) starts.add(words.length)
      words.push(match[0].toLowerCase())
      lineOf.push(at)
      from = match.index + match[0].length
    }
    // A line with only marks is a border between two sentences.
    if (from > 0 || line.trim() !== '') isOpen = from > 0 && !LINE_END.test(line)
  }
  const joined = joinWords(words)
  const nextOf = new Map(words.map((word, at) => [(joined.offsets[at] ?? 0) + word.length, at + 1]))
  return { joined, starts, nextOf, lines, lineOf }
}

/** The words of the quote in the text, as `[start, end)`, when the quote is one or more complete lines or sentences. */
function placeOf(quote: string, { joined, starts, nextOf, lineOf }: Pieces): readonly [number, number] | null {
  const wanted = joinWords(quoteWords(quote)).text
  if (wanted === '') return null
  for (const start of starts) {
    const offset = joined.offsets[start] ?? 0
    if (!joined.text.startsWith(wanted, offset)) continue
    const end = nextOf.get(offset + wanted.length)
    if (end !== undefined && (end === lineOf.length || starts.has(end))) return [start, end]
  }
  return null
}

/** Finds a quote of the model at its cited location. The check knows no word of a language. */
export interface QuoteFinder {
  has(quote: string, from: BrandSource): boolean
  /** The nearest line above the quote that is not a part of one of the `others`, or null. */
  lineAbove(quote: string, from: BrandSource, others: readonly string[]): string | null
}

export function quoteFinder(files: readonly BrandTextFile[]): QuoteFinder {
  const read = new Map<BrandTextFile['parts'][number], Pieces>()
  const find = (quote: string, from: BrandSource) => {
    for (const file of files) {
      if (file.name !== from.file) continue
      for (const part of file.parts) {
        if (part.label !== from.location) continue
        const isPdf = entryName(file.name, part.label).toLowerCase().endsWith('.pdf')
        const pieces = read.get(part) ?? readPieces(part.text, isPdf)
        read.set(part, pieces)
        const place = placeOf(quote, pieces)
        if (place) return { pieces, at: place[0] }
      }
    }
    return null
  }

  return {
    has: (quote, from) => find(quote, from) !== null,
    lineAbove(quote, from, others) {
      const found = find(quote, from)
      if (!found) return null
      const { pieces, at } = found
      const taken = new Set<number>()
      for (const other of others) {
        const place = placeOf(other, pieces)
        if (place) for (const line of pieces.lineOf.slice(...place)) taken.add(line)
      }
      const line = (pieces.lineOf[at] ?? 0) - 1
      for (let above = line; above >= 0; above -= 1)
        if (!taken.has(above) && quoteWords(pieces.lines[above] ?? '').length > 0)
          return pieces.lines[above]?.trim() ?? null
      return null
    },
  }
}
