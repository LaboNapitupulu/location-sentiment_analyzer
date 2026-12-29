import { expect, test } from 'vitest'
import { shorten } from './highlights'

test('a long sentence is cut between words', () => {
  expect(shorten(['Kopinya enak sekali'], 14)).toEqual(['Kopinya enak', '…'])
  expect(shorten(['Kopinya enak'], 12)).toEqual(['Kopinya enak'])
})

test('a highlighted phrase is kept whole or left out', () => {
  const mark = { text: 'pelayanan lambat', tone: 'negative' as const }
  expect(shorten(['Sayang ', mark, ' sekali'], 23)).toEqual(['Sayang ', mark, '…'])
  expect(shorten(['Sayang ', mark, ' sekali'], 15)).toEqual(['Sayang ', '…'])
})
