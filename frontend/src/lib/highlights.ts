import type { Highlight, Tone } from '../types'

/** A sentence whose praise and complaints are highlighted. */
export type Sentence = Array<string | { text: string; tone: Tone }>

/** Review text with the phrases found by the backend highlighted. */
export function reviewSentence(text: string, highlights: Highlight[] = []): Sentence {
  const parts: Sentence = []
  let position = 0
  for (const { start, end, sentiment } of highlights) {
    if (start < position || end <= start || end > text.length) continue
    if (start > position) parts.push(text.slice(position, start))
    parts.push({ text: text.slice(start, end), tone: sentiment })
    position = end
  }
  if (position < text.length) parts.push(text.slice(position))
  return parts
}

/** The start of a long text, cut between words and never inside a highlighted phrase. */
export function shorten(sentence: Sentence, maxLength: number): Sentence {
  const short: Sentence = []
  let remaining = maxLength
  for (const part of sentence) {
    const text = typeof part === 'string' ? part : part.text
    if (text.length > remaining) {
      if (typeof part === 'string') {
        const lastSpace = part.slice(0, remaining + 1).search(/\s\S*$/)
        if (lastSpace > 0) short.push(part.slice(0, lastSpace))
      }
      return [...short, '…']
    }
    short.push(part)
    remaining -= text.length
  }
  return short
}
