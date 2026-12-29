import { expect, test } from 'vitest'
import { serverText } from './serverMessages'

test('messages with numbers are translated and unknown ones are kept', () => {
  expect(serverText('Collecting reviews (12/100)...', 'id')).toBe('Mengumpulkan ulasan (12/100)…')
  expect(serverText('Only 5 reviews were available or could be loaded.', 'id'))
    .toBe('Hanya 5 ulasan yang tersedia atau bisa dimuat.')
  expect(serverText('Something new', 'id')).toBe('Something new')
  expect(serverText('Opening Google Maps...', 'en')).toBe('Opening Google Maps...')
})
