import type { BrandSource } from '@deckagent/design'
import type { BrandTextFile } from './brand-files.store.ts'

// A hex color is one word. Marks between words, as the marks of a list, a table or an emphasis, are no part of a quote.
const WORD = /#[0-9a-f]{6}(?![\p{L}\p{N}])|[\p{L}\p{M}\p{N}]+/giu
const SENTENCE_END = /[\p{Sentence_Terminal};]/u
const LIST_NUMBER = /^\s*\(?(?:\d{1,3}|\p{L})\)\s*$/u
const LINE_END = /[\p{Sentence_Terminal};:]["'\u2019\u201d\u00bb)]*\s*$/u

/** The words of a text in NFC and lower case. */
export const quoteWords = (text: string) =>
  Array.from(text.normalize('NFC').matchAll(WORD), match => match[0].toLowerCase())

/** The words of one text part, with the words that start a line or a sentence. */
interface Pieces {
  readonly words: readonly string[]
  readonly starts: ReadonlySet<number>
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
  const lines = text.normalize('NFC').split(/\r\n|[\n\r]/u)
  let isOpen = false

  for (const [at, line] of lines.entries()) {
    // A PDF line that starts in lower case after an open line is a part of the same sentence.
    const goesOn = isPdf && isOpen && /^\s*\p{Ll}/u.test(line)
    let from = 0
    for (const [index, match] of [...line.matchAll(WORD)].entries()) {
      const gap = line.slice(from, match.index)
      const isDecimal = gap === '.' && /\d$/u.test(line.slice(0, from)) && /^\d/u.test(match[0])
      const isAfterNumber = index === 1 && LIST_NUMBER.test(line.slice(0, match.index))
      if (index === 0 ? !goesOn : isAfterNumber || (SENTENCE_END.test(gap) && !isDecimal)) starts.add(words.length)
      words.push(match[0].toLowerCase())
      lineOf.push(at)
      from = match.index + match[0].length
    }
    // A line with only marks is a border between two sentences.
    if (from > 0 || line.trim() !== '') isOpen = from > 0 && !LINE_END.test(line)
  }
  return { words, starts, lines, lineOf }
}

/** The first word of the quote in the text when the quote is one or more complete lines or sentences, or -1. */
function placeOf(quote: string, { words, starts }: Pieces): number {
  const wanted = quoteWords(quote)
  if (wanted.length === 0) return -1
  for (const at of starts) {
    const end = at + wanted.length
    if ((end === words.length || starts.has(end)) && wanted.every((word, index) => words[at + index] === word))
      return at
  }
  return -1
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
        const at = placeOf(quote, pieces)
        if (at >= 0) return { pieces, at }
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
        const start = placeOf(other, pieces)
        const end = start + quoteWords(other).length
        if (start >= 0) for (const line of pieces.lineOf.slice(start, end)) taken.add(line)
      }
      const line = (pieces.lineOf[at] ?? 0) - 1
      for (let above = line; above >= 0; above -= 1)
        if (!taken.has(above) && quoteWords(pieces.lines[above] ?? '').length > 0)
          return pieces.lines[above]?.trim() ?? null
      return null
    },
  }
}
