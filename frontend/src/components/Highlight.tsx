import type { ReactNode } from 'react'
import type { Sentence } from '../lib/highlights'
import { cn } from '../lib/utils'
import type { Tone } from '../types'

// Written out so that Tailwind finds the class names.
const TONES: Record<Tone, string> = {
  positive: 'mark-positive',
  negative: 'mark-negative',
  neutral: 'mark-neutral',
}

export function Mark({ tone, className, children }: { tone: Tone; className?: string; children: ReactNode }) {
  return <mark className={cn('mark', TONES[tone], className)}>{children}</mark>
}

export function Marked({ sentence }: { sentence: Sentence }) {
  return sentence.map((part, index) => (
    typeof part === 'string' ? part : <Mark key={index} tone={part.tone}>{part.text}</Mark>
  ))
}
