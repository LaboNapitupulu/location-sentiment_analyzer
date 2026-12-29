// @vitest-environment jsdom
import { cleanup, fireEvent, render, screen, waitFor } from '@testing-library/react'
import { afterEach, beforeEach, expect, test, vi } from 'vitest'

import App from './App'

const MAPS_URL = 'https://www.google.com/maps/place/Contoh'
const encoder = new TextEncoder()
let analyze: (init?: RequestInit) => Promise<Response>
let requested: string[]

function sse(events: object[], { keepOpen = false, signal }: { keepOpen?: boolean; signal?: AbortSignal | null } = {}) {
  return new Response(new ReadableStream({
    start(controller) {
      for (const event of events) controller.enqueue(encoder.encode(`data: ${JSON.stringify(event)}\r\n\r\n`))
      if (!keepOpen) controller.close()
      signal?.addEventListener('abort', () => controller.error(new DOMException('Aborted', 'AbortError')))
    },
  }))
}

const complete = (meta = {}) => ({
  status: 'Complete',
  progress: 100,
  stats: { Positive: 1, Neutral: 0, Negative: 0 },
  reviews: [{ review_id: 'a', text: 'Bagus', rating: 5, sentiment: 'Positive', confidence: 0.9 }],
  anomalies: [],
  keywords: [],
  meta: { analyzed_count: 1, requested_count: 100, model_id: 'model', source: 'Google Maps', stateless: true, ...meta },
})

const analyzeCalls = () => requested.filter((url) => url.includes('/api/analyze'))
const input = () => screen.getByRole<HTMLInputElement>('combobox', { name: /google maps link/i })

function submit(value: string) {
  fireEvent.change(input(), { target: { value } })
  fireEvent.click(screen.getByRole('button', { name: /^(Search|Analyze)$/ }))
}

beforeEach(() => {
  localStorage.setItem('geosentiment-language', 'en')
  requested = []
  analyze = async () => sse([complete()])
  window.matchMedia = vi.fn().mockReturnValue({ matches: false, addListener: vi.fn(), addEventListener: vi.fn() })
  vi.stubGlobal('ResizeObserver', class { observe() {} unobserve() {} disconnect() {} })
  vi.stubGlobal('fetch', vi.fn((url: string, init?: RequestInit) => {
    requested.push(url)
    if (url.includes('/api/analyze')) return analyze(init)
    if (url.includes('/autocomplete')) {
      return Promise.resolve(Response.json({
        suggestions: [{ place_id: 'osm-N-1', text: 'Monas', main_text: 'Monas', secondary_text: 'Jakarta' }],
      }))
    }
    return Promise.resolve(Response.json({
      place_id: 'osm-N-1', display_name: 'Monas', formatted_address: 'Jakarta', primary_type: '',
      map_uri: '', map_provider: '', analysis_value: MAPS_URL, photo_url: null, photo_attributions: [],
    }))
  }))
})

afterEach(() => {
  cleanup()
  localStorage.clear()
  window.history.replaceState(null, '', '/')
  vi.unstubAllGlobals()
})

test('cancel stops the analysis and does not start another one', async () => {
  analyze = async (init) => sse([{ status: 'Opening', progress: 5 }], { keepOpen: true, signal: init?.signal })
  render(<App />)
  submit(MAPS_URL)
  fireEvent.click(await screen.findByRole('button', { name: 'Cancel' }))

  await screen.findByText('Analysis cancelled')
  expect(analyzeCalls()).toHaveLength(1)
  await waitFor(() => expect(screen.queryByRole('progressbar')).toBeNull())
  expect(input().disabled).toBe(false)
})

test('the backend cannot be replaced through the page URL or an old saved value', async () => {
  localStorage.setItem('geosentiment-api-base-url', 'https://attacker.example')
  window.history.replaceState(null, '', '/?api=https://attacker.example')
  render(<App />)
  submit(MAPS_URL)

  await waitFor(() => expect(analyzeCalls()).toHaveLength(1))
  expect(requested.filter((url) => url.includes('attacker.example') && !url.startsWith('/'))).toEqual([])
  expect(localStorage.getItem('geosentiment-api-base-url')).toBeNull()
})

test('a stream that ends early shows an error instead of loading forever', async () => {
  analyze = async () => sse([{ status: 'Opening', progress: 5 }])
  render(<App />)
  submit(MAPS_URL)

  await screen.findByText('Connection lost')
  await waitFor(() => expect(screen.queryByRole('progressbar')).toBeNull())
})

test('rate limiting is not reported as an offline server', async () => {
  analyze = async () => new Response('{}', { status: 429 })
  render(<App />)
  submit(MAPS_URL)

  await screen.findByText('Too many requests')
})

test('an unreachable server is reported as a connection problem', async () => {
  analyze = async () => { throw new TypeError('Failed to fetch') }
  render(<App />)
  submit(MAPS_URL)

  await screen.findByText('Server unavailable')
})

test('a backend error is shown with its own message', async () => {
  analyze = async () => sse([{ status: 'No place was found.', error: true, code: 'SCRAPE_FAILED' }])
  render(<App />)
  submit(MAPS_URL)

  await screen.findByText('Analysis failed')
  screen.getByText('No place was found.')
})

test('searching a place name picks the first suggestion', async () => {
  render(<App />)
  fireEvent.click(screen.getByRole('button', { name: 'Monas' }))
  await screen.findByRole('option')
  fireEvent.click(screen.getByRole('button', { name: 'Search' }))

  const analyzeButton = await screen.findByRole('button', { name: 'Analyze reviews' })
  expect(input().value).toBe('Monas')
  expect(document.activeElement).toBe(analyzeButton)
  expect(analyzeCalls()).toHaveLength(0)
  expect(screen.queryByRole('alert')).toBeNull()

  fireEvent.click(analyzeButton)
  await screen.findByText('Showing 1 of 1 matching reviews')
  expect(analyzeCalls()).toEqual([expect.stringContaining(encodeURIComponent(MAPS_URL))])
  expect(screen.queryByRole('button', { name: 'Analyze reviews' })).toBeNull()
})

test('editing the name after picking a place starts a new search', async () => {
  render(<App />)
  fireEvent.click(screen.getByRole('button', { name: 'Monas' }))
  fireEvent.click(await screen.findByRole('option'))
  await screen.findByRole('button', { name: 'Analyze reviews' })

  fireEvent.change(input(), { target: { value: 'Borobudur' } })
  await waitFor(() => expect(screen.queryByRole('button', { name: 'Analyze reviews' })).toBeNull())
  screen.getByRole('button', { name: 'Search' })
  await screen.findByRole('option')
  expect(analyzeCalls()).toHaveLength(0)
})

test('suggestions can be used from the keyboard and closed with Escape', async () => {
  render(<App />)
  fireEvent.click(screen.getByRole('button', { name: 'Monas' }))
  const option = await screen.findByRole('option')

  fireEvent.keyDown(input(), { key: 'ArrowDown' })
  expect(input().getAttribute('aria-activedescendant')).toBe(option.id)
  expect(input().getAttribute('aria-controls')).toBe(screen.getByRole('listbox').id)

  fireEvent.keyDown(input(), { key: 'Escape' })
  expect(input().getAttribute('aria-expanded')).toBe('false')
  await waitFor(() => expect(screen.queryByRole('option')).toBeNull())
})

test('every warning stays visible, including the language fallback', async () => {
  analyze = async () => sse([
    { status: 'Only 5 reviews could be read.', warning: true },
    { status: 'Translation is unavailable.', warning: true },
    complete({ multilingual_fallback_count: 2 }),
  ])
  render(<App />)
  submit(MAPS_URL)

  await screen.findByText('Only 5 reviews could be read.')
  screen.getByText('Translation is unavailable.')
  screen.getByText(/2 non-Indonesian reviews/)
})

test('a keyword shows exactly the reviews it was found in', async () => {
  const review = (id: string, text: string) => (
    { review_id: id, text, rating: 2, sentiment: 'Negative', confidence: 0.9 }
  )
  analyze = async () => sse([{
    ...complete({ analyzed_count: 3 }),
    reviews: [review('a', 'Staf gak ramah'), review('b', 'Staf ramah'), review('c', 'Mahal')],
    keywords: [{ text: 'tidak ramah', value: 1, review_ids: ['a'] }],
  }])
  render(<App />)
  submit(MAPS_URL)

  const scrollIntoView = vi.fn()
  Element.prototype.scrollIntoView = scrollIntoView
  const keyword = await screen.findByRole('button', { name: /^tidak ramah/ })
  fireEvent.click(keyword)
  expect(keyword.getAttribute('aria-pressed')).toBe('true')
  expect(scrollIntoView).toHaveBeenCalled()
  screen.getByText('Showing 1 of 1 matching reviews')
  screen.getByText(/Staf gak ramah/)
})

test('OpenStreetMap and photo licenses are credited', async () => {
  const fetchMock = vi.mocked(fetch)
  const original = fetchMock.getMockImplementation()!
  fetchMock.mockImplementation((url, init) => String(url).includes('/details/')
    ? Promise.resolve(Response.json({
        place_id: 'osm-N-1', display_name: 'Monas', formatted_address: 'Jakarta', primary_type: '',
        map_uri: '', map_provider: '', analysis_value: MAPS_URL, provider: 'openstreetmap',
        data_attribution: '© OpenStreetMap contributors', photo_url: 'https://upload.wikimedia.org/a.jpg',
        photo_attributions: [{
          display_name: 'Ani', uri: 'https://commons.wikimedia.org/a',
          license: 'CC BY-SA 4.0', license_uri: 'https://creativecommons.org/licenses/by-sa/4.0',
        }],
      }))
    : original(url, init))
  render(<App />)
  fireEvent.click(screen.getByRole('button', { name: 'Monas' }))
  fireEvent.click(await screen.findByRole('option'))

  await screen.findByText(/© OpenStreetMap contributors/)
  expect(screen.getByRole('link', { name: 'Ani' }).getAttribute('href')).toContain('commons.wikimedia.org')
  expect(screen.getByRole('link', { name: 'CC BY-SA 4.0' }).getAttribute('href')).toContain('creativecommons.org')
})

test('the sample analysis works without a backend and is labelled as sample data', async () => {
  render(<App />)
  fireEvent.click(screen.getByRole('button', { name: 'See a sample analysis' }))

  await screen.findByText(/invented reviews of an invented place/i)
  screen.getByText(/of 24 matching reviews/)
  expect(requested).toEqual([])

  submit(MAPS_URL)
  await screen.findByText('Showing 1 of 1 matching reviews')
  expect(screen.queryByText(/invented reviews of an invented place/i)).toBeNull()
})

test('the page is in Indonesian until English is chosen', async () => {
  localStorage.removeItem('geosentiment-language')
  analyze = async () => sse([{ status: 'Google Maps did not return any reviews that could be analyzed.', error: true }])
  render(<App />)
  expect(document.documentElement.lang).toBe('id')
  fireEvent.change(screen.getByRole('combobox', { name: /tautan google maps/i }), { target: { value: MAPS_URL } })
  fireEvent.click(screen.getByRole('button', { name: 'Analisis' }))
  await screen.findByText('Analisis gagal')
  screen.getByText('Google Maps tidak memberikan ulasan yang bisa dianalisis.')

  fireEvent.click(screen.getByRole('button', { name: 'Switch to English' }))
  screen.getByText('Analysis failed')
  screen.getByText('Google Maps did not return any reviews that could be analyzed.')
  expect(document.documentElement.lang).toBe('en')
  expect(localStorage.getItem('geosentiment-language')).toBe('en')
})

test('results start with a conclusion and the reviews that need attention', async () => {
  const review = (id: string, sentiment: string, rating: number) => (
    { review_id: id, text: `Ulasan ${id}`, rating, sentiment, confidence: 0.9 }
  )
  const reviews = [
    review('puas', 'Positive', 5), review('biasa', 'Neutral', 3),
    review('kecewa', 'Negative', 1), review('janggal', 'Negative', 5),
  ]
  analyze = async () => sse([{
    ...complete({ analyzed_count: 4 }),
    stats: { Positive: 1, Neutral: 1, Negative: 2 },
    reviews,
    anomalies: [reviews[3]],
    keyword_groups: {
      positive: [{ text: 'kopi enak', value: 1, review_ids: ['puas'] }],
      negative: [
        { text: 'pelayanan lambat', value: 2, review_ids: ['kecewa', 'janggal'] },
        { text: 'parkir susah', value: 2, review_ids: ['kecewa', 'janggal'] },
      ],
    },
  }])
  render(<App />)
  submit(MAPS_URL)

  await screen.findByRole('heading', { name: 'Pelayanan lambat and parkir susah.' })
  screen.getByText('Opinions are divided. The average rating is 3.5 out of 5 stars. 1 review has stars that do not match the text.')
  screen.getByText('5 stars, but the text is a complaint')
  const order = screen.getAllByRole('article').map((article) => article.textContent?.match(/Ulasan ([a-z]+)/)?.[1])
  expect(order).toEqual(['janggal', 'kecewa', 'biasa', 'puas'])
})

test('phrases found by the backend are highlighted in the review', async () => {
  const payload = complete()
  const [review] = payload.reviews
  analyze = async () => sse([{
    ...payload,
    reviews: [{
      ...review,
      text: '😍 Kopi enak, parkir susah',
      highlights: [
        { start: 3, end: 12, sentiment: 'positive' },
        { start: 14, end: 26, sentiment: 'negative' },
        { start: 20, end: 99, sentiment: 'negative' },
      ],
    }],
  }])
  render(<App />)
  submit(MAPS_URL)

  const article = await screen.findByRole('article')
  const marks = [...article.querySelectorAll('p mark')].map((mark) => [mark.textContent, mark.className])
  expect(marks).toEqual([
    ['Kopi enak', expect.stringContaining('mark-positive')],
    ['parkir susah', expect.stringContaining('mark-negative')],
  ])
  expect(article.textContent).toContain('😍 Kopi enak, parkir susah')
})

test('a long review is cut short until it is opened or searched', async () => {
  const payload = complete()
  const text = `${'Tempatnya luas dan bersih. '.repeat(20)}Toiletnya kotor.`
  analyze = async () => sse([{ ...payload, reviews: [{ ...payload.reviews[0], text }] }])
  render(<App />)
  submit(MAPS_URL)

  const article = await screen.findByRole('article')
  expect(article.textContent).not.toContain('Toiletnya kotor.')
  fireEvent.click(screen.getByRole('button', { name: 'Read more' }))
  expect(article.textContent).toContain(text)
  fireEvent.click(screen.getByRole('button', { name: 'Show less' }))
  expect(article.textContent).not.toContain('Toiletnya kotor.')

  fireEvent.change(screen.getByPlaceholderText('Search text or author'), { target: { value: 'toiletnya' } })
  expect(screen.getByRole('article').textContent).toContain('Toiletnya kotor.')
})

test('an unreachable server points to the sample analysis', async () => {
  analyze = async () => { throw new TypeError('Failed to fetch') }
  render(<App />)
  submit(MAPS_URL)

  await screen.findByText('Server unavailable')
  screen.getByText(/open the sample analysis/i)
  fireEvent.click(screen.getByRole('button', { name: 'See a sample analysis' }))
  await screen.findByText(/invented reviews of an invented place/i)
  await waitFor(() => expect(screen.queryByText('Server unavailable')).toBeNull())
})
