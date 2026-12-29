import { expect, test } from 'vitest'

import type { Review } from '../components/ReviewCard'
import { reviewsToCsv } from './csv'

const review = (extra: Partial<Review>): Review => ({
  review_id: 'a', author: 'B***', date: 'kemarin', rating: 5,
  text: 'Bagus', sentiment: 'Positive', confidence: 0.9, ...extra,
})
const row = (extra: Partial<Review>) => reviewsToCsv([review(extra)]).split('\r\n')[1]

test('starts with a byte order mark so Excel reads it as UTF-8', () => {
  expect(reviewsToCsv([]).charCodeAt(0)).toBe(0xfeff)
})

test('leaves the translation empty when there is none', () => {
  expect(row({})).toBe('"a","B***",5,Positive,90.0%,"kemarin","Bagus",""')
  expect(row({ translation_en: 'Good' })).toMatch(/"Good"$/)
})

test('escapes quotes and disarms spreadsheet formulas', () => {
  expect(row({ text: 'Kata "enak"' })).toContain('"Kata ""enak"""')
  for (const text of ['=1+1', '+62812', '-5', '@SUM(A1)']) {
    expect(row({ text })).toContain(`"'${text}"`)
  }
})
