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
