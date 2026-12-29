import { useEffect, useMemo, useRef, useState } from 'react'
import type { FormEvent } from 'react'
import { Moon, Sun } from 'lucide-react'

import { Mark, Marked } from './components/Highlight'
import { SearchBar } from './components/SearchBar'
import type { PlaceSuggestion } from './components/SearchBar'
import { PlacePreview, type PlaceDetails } from './components/PlacePreview'
import { KeywordPanel } from './components/KeywordPanel'
import { ResultSummary } from './components/ResultSummary'
import { ReviewExplorer } from './components/ReviewExplorer'
import type { Keyword, ResultData, Review, Stats } from './types'
import { LanguageContext, TEXT, type Language, type Text } from './i18n'
import { serverText } from './lib/serverMessages'
import { cn } from './lib/utils'


type StreamMessage = {
  status?: string
  stage?: string
  progress?: number
  current?: number
  total?: number
  warning?: boolean
  error?: boolean
  code?: string
  stats?: Stats
  reviews?: Review[]
  anomalies?: Review[]
  keywords?: Keyword[]
  keyword_groups?: ResultData['keyword_groups']
  meta?: ResultData['meta']
  place?: PlaceDetails
}

function isResultData(value: StreamMessage): value is StreamMessage & ResultData {
  return (
    value.status === 'Complete' &&
    value.stats !== undefined &&
    Array.isArray(value.reviews) &&
    Array.isArray(value.anomalies) &&
    Array.isArray(value.keywords) &&
    value.meta !== undefined
  )
}

function isMapsUrl(value: string): boolean {
  let candidate = value.trim()
  if (/^(?:www\.|maps\.)?google\./i.test(candidate)) {
    candidate = `https://${candidate}`
  } else if (/^(?:maps\.app\.goo\.gl\/|goo\.gl\/maps\/)/i.test(candidate)) {
    candidate = `https://${candidate}`
  }

  try {
    const parsed = new URL(candidate)
    const hostname = parsed.hostname.toLowerCase()
    if (parsed.protocol !== 'https:') return false
    if (hostname === 'maps.app.goo.gl') return true
    if (hostname === 'goo.gl') return parsed.pathname.startsWith('/maps')
    const googleHosts = new Set([
      'google.com', 'www.google.com', 'maps.google.com', 'google.co.id',
      'www.google.co.id', 'maps.google.co.id', 'google.co.uk', 'www.google.co.uk',
      'maps.google.co.uk', 'google.com.au', 'www.google.com.au', 'maps.google.com.au',
      'google.ca', 'www.google.ca', 'maps.google.ca', 'google.de', 'www.google.de',
      'maps.google.de', 'google.fr', 'www.google.fr', 'maps.google.fr', 'google.co.jp',
      'www.google.co.jp', 'maps.google.co.jp', 'google.co.kr', 'www.google.co.kr',
      'maps.google.co.kr', 'google.com.sg', 'www.google.com.sg', 'maps.google.com.sg',
      'google.com.my', 'www.google.com.my', 'maps.google.com.my',
    ])
    return googleHosts.has(hostname) && parsed.pathname.includes('/maps')
  } catch {
    return false
  }
}

const API_BASE_URL = (import.meta.env.VITE_API_BASE_URL ?? '').trim().replace(/\/+$/, '')
const API_HEADERS = API_BASE_URL.includes('.ngrok')
  ? { 'ngrok-skip-browser-warning': 'true' }
  : undefined
const apiUrl = (path: string) => `${API_BASE_URL}${path}`

// Stored as a key, so a message follows the language when it is switched.
type Notice = { key: keyof Text['notices']; detail?: string }
// Set by backend/scripts/build_demo.py in frontend/src/demo/analysis.json.
const SAMPLE_SOURCE = 'Sample data'

function App() {
  const [input, setInput] = useState('')
  const [isDark, setIsDark] = useState(() => {
    const saved = localStorage.getItem('geosentiment-theme')
    if (saved) return saved === 'dark'
    return window.matchMedia('(prefers-color-scheme: dark)').matches
  })

  const [language, setLanguage] = useState<Language>(() => (
    localStorage.getItem('geosentiment-language') === 'en' ? 'en' : 'id'
  ))
  const t = TEXT[language]

  const [isLoading, setIsLoading] = useState(false)
  const [statusText, setStatusText] = useState('')
  const [warnings, setWarnings] = useState<string[]>([])
  const [notice, setNotice] = useState<Notice | null>(null)
  const [progress, setProgress] = useState(0)
  const [reviewProgress, setReviewProgress] = useState<{ current: number; total: number } | null>(null)
  const [elapsedSeconds, setElapsedSeconds] = useState(0)
  const [resultData, setResultData] = useState<ResultData | null>(null)
  const [selectedPlace, setSelectedPlace] = useState<PlaceDetails | null>(null)
  // The place picked from the suggestions. The search box shows its name, while
  // the analysis uses its Google Maps address.
  const [pickedPlace, setPickedPlace] = useState<PlaceDetails | null>(null)
  const [selectedKeyword, setSelectedKeyword] = useState<string | null>(null)
  const [suggestions, setSuggestions] = useState<PlaceSuggestion[]>([])
  const [suggestionsLoading, setSuggestionsLoading] = useState(false)
  const [suggestionsError, setSuggestionsError] = useState<'unavailable' | 'detailsFailed' | null>(null)
  const [suggestionsProvider, setSuggestionsProvider] = useState('')

  const abortControllerRef = useRef<AbortController | null>(null)
  const placesAbortControllerRef = useRef<AbortController | null>(null)
  const placesSessionTokenRef = useRef(crypto.randomUUID())
  const isFinishedRef = useRef(false)

  const buildAnalyzeUrl = (queryInput: string) =>
    apiUrl(`/api/analyze?url=${encodeURIComponent(queryInput)}`)

  useEffect(() => {
    document.documentElement.classList.toggle('dark', isDark)
    localStorage.setItem('geosentiment-theme', isDark ? 'dark' : 'light')
  }, [isDark])

  useEffect(() => {
    document.documentElement.lang = language
    localStorage.setItem('geosentiment-language', language)
  }, [language])

  useEffect(() => {
    // Earlier versions stored a backend address taken from the page URL, which
    // let a shared link redirect a visitor to someone else's server.
    localStorage.removeItem('geosentiment-api-base-url')
  }, [])

  useEffect(() => {
    if (!isLoading) return
    const timer = window.setInterval(() => setElapsedSeconds((seconds) => seconds + 1), 1000)
    return () => window.clearInterval(timer)
  }, [isLoading])

  useEffect(() => {
    return () => {
      abortControllerRef.current?.abort()
      placesAbortControllerRef.current?.abort()
    }
  }, [])

  useEffect(() => {
    const query = input.trim()
    placesAbortControllerRef.current?.abort()
    setSuggestionsError(null)
    if (isLoading || pickedPlace || query.length < 3 || isMapsUrl(query)) {
      setSuggestions([])
      setSuggestionsLoading(false)
      return
    }

    const controller = new AbortController()
    placesAbortControllerRef.current = controller
    const timer = window.setTimeout(async () => {
      setSuggestionsLoading(true)
      try {
        const params = new URLSearchParams({
          q: query,
          session_token: placesSessionTokenRef.current,
        })
        const response = await fetch(apiUrl(`/api/places/autocomplete?${params}`), {
          headers: API_HEADERS,
          signal: controller.signal,
        })
        if (!response.ok) throw new Error('Place search failed')
        const payload = await response.json() as { suggestions?: PlaceSuggestion[]; provider?: string }
        setSuggestions(Array.isArray(payload.suggestions) ? payload.suggestions : [])
        setSuggestionsProvider(payload.provider ?? '')
      } catch (error) {
        if (error instanceof DOMException && error.name === 'AbortError') return
        setSuggestions([])
        setSuggestionsError('unavailable')
      } finally {
        if (!controller.signal.aborted) setSuggestionsLoading(false)
      }
    }, 350)

    return () => {
      window.clearTimeout(timer)
      controller.abort()
    }
  }, [input, isLoading, pickedPlace])

  const changeInput = (value: string) => {
    setInput(value)
    setPickedPlace(null)
    // Results on screen still need the place they belong to.
    if (!resultData) setSelectedPlace(null)
  }

  const selectSuggestion = async (suggestion: PlaceSuggestion) => {
    placesAbortControllerRef.current?.abort()
    const controller = new AbortController()
    placesAbortControllerRef.current = controller
    setSuggestions([])
    setSuggestionsLoading(true)
    setSuggestionsError(null)
    try {
      const params = new URLSearchParams({
        session_token: placesSessionTokenRef.current,
        name: suggestion.main_text,
        address: suggestion.secondary_text,
      })
      if (typeof suggestion.latitude === 'number') params.set('lat', String(suggestion.latitude))
      if (typeof suggestion.longitude === 'number') params.set('lon', String(suggestion.longitude))
      const response = await fetch(
        apiUrl(`/api/places/details/${encodeURIComponent(suggestion.place_id)}?${params}`),
        { headers: API_HEADERS, signal: controller.signal },
      )
      if (!response.ok) throw new Error('Place details failed')
      const place = await response.json() as PlaceDetails
      setSelectedPlace(place)
      setPickedPlace(place)
      // Old results would otherwise appear under the new place's name.
      setResultData(null)
      setWarnings([])
      setSelectedKeyword(null)
      setInput(place.display_name)
      setNotice(null)
      placesSessionTokenRef.current = crypto.randomUUID()
    } catch (error) {
      if (error instanceof DOMException && error.name === 'AbortError') return
      setSuggestionsError('detailsFailed')
    } finally {
      if (!controller.signal.aborted) setSuggestionsLoading(false)
    }
  }

  const estimatedRemaining = useMemo(() => {
    if (!isLoading || progress < 5 || progress >= 100 || elapsedSeconds < 2) return null
    return Math.max(0, Math.round((elapsedSeconds * (100 - progress)) / progress))
  }, [elapsedSeconds, isLoading, progress])

  // The backend knows which reviews contain a keyword. Matching the text here
  // would miss variants such as "gak ramah" for the keyword "tidak ramah".
  const keywordReviewIds = useMemo(() => {
    if (!resultData || !selectedKeyword) return null
    const { keywords, keyword_groups: groups } = resultData
    return new Set([...keywords, ...(groups?.positive ?? []), ...(groups?.negative ?? [])]
      .filter((keyword) => keyword.text === selectedKeyword)
      .flatMap((keyword) => keyword.review_ids))
  }, [resultData, selectedKeyword])

  const closeStream = () => {
    abortControllerRef.current?.abort()
    abortControllerRef.current = null
  }

  const cancelAnalysis = () => {
    isFinishedRef.current = true
    closeStream()
    setIsLoading(false)
    setStatusText('')
    setNotice({ key: 'cancelled' })
  }

  const startAnalysis = (event?: FormEvent) => {
    event?.preventDefault()
    const trimmedInput = pickedPlace?.analysis_value ?? input.trim()
    if (!trimmedInput || isLoading) return
    if (!isMapsUrl(trimmedInput)) {
      if (suggestions.length > 0) {
        void selectSuggestion(suggestions[0])
        return
      }
      setNotice({ key: 'choosePlace' })
      setSelectedPlace(null)
      return
    }

    closeStream()
    setIsLoading(true)
    setNotice(null)
    setWarnings([])
    setStatusText('')
    setResultData(null)
    setProgress(0)
    setReviewProgress(null)
    setElapsedSeconds(0)
    setSelectedPlace(pickedPlace)
    setSelectedKeyword(null)
    isFinishedRef.current = false

    const abortController = new AbortController()
    abortControllerRef.current = abortController
    const fail = (failure: Notice) => {
      isFinishedRef.current = true
      setNotice(failure)
      setIsLoading(false)
    }

    let receivedData = false
    fetch(buildAnalyzeUrl(trimmedInput), {
      headers: API_HEADERS,
      signal: abortController.signal
    }).then(async (response) => {
      if (response.status === 429) {
        fail({ key: 'rateLimited' })
        return
      }
      if (!response.ok) throw new Error('Network error')
      const reader = response.body?.getReader()
      if (!reader) throw new Error('No readable stream')
      const decoder = new TextDecoder()
      let buffer = ''
      while (true) {
        const { done, value } = await reader.read()
        if (done) break
        receivedData = true
        buffer += decoder.decode(value, { stream: true })
        const lines = buffer.split('\n')
        buffer = lines.pop() || ''
        for (const line of lines) {
          const trimmed = line.trim()
          if (trimmed.startsWith('data:')) {
            const dataStr = trimmed.slice(5).trim()
            try {
              const data = JSON.parse(dataStr) as StreamMessage

              if (data.status) setStatusText(data.status)
              if (typeof data.progress === 'number') {
                setProgress(Math.max(0, Math.min(100, data.progress)))
              }
              if (typeof data.current === 'number' && typeof data.total === 'number') {
                setReviewProgress({ current: data.current, total: data.total })
              }
              const warning = data.warning ? data.status : undefined
              if (warning) {
                setWarnings((current) => current.includes(warning) ? current : [...current, warning])
              }
              if (data.place) setSelectedPlace(data.place)

              if (data.error) {
                fail({ key: 'failed', detail: data.status })
                closeStream()
                return
              }

              if (isResultData(data)) {
                isFinishedRef.current = true
                setResultData(data)
                setProgress(100)
                setIsLoading(false)
                closeStream()
              }
            } catch (error) {
              console.error('Invalid SSE response:', error)
              fail({ key: 'unreadable' })
              closeStream()
            }
          }
        }
      }
      if (!isFinishedRef.current) fail({ key: 'connectionLost' })
    }).catch((error) => {
      // A cancelled run must not touch the state of the run that replaced it.
      if (abortControllerRef.current !== abortController) return
      if (error.name !== 'AbortError' && !isFinishedRef.current) {
        fail({ key: receivedData ? 'connectionLost' : 'unavailable' })
      }
      closeStream()
    })
  }

  const clearResults = () => {
    setResultData(null)
    setSelectedPlace(null)
    setPickedPlace(null)
    setInput('')
    setProgress(0)
    setElapsedSeconds(0)
    setStatusText('')
    setWarnings([])
    setNotice(null)
    setReviewProgress(null)
    setSelectedKeyword(null)
  }

  const showSample = async () => {
    const currentRun = abortControllerRef.current
    placesAbortControllerRef.current?.abort()
    try {
      const sample = (await import('./demo/analysis.json')).default as unknown as ResultData
      // An analysis started while the sample was loading takes precedence.
      if (abortControllerRef.current !== currentRun) return
      clearResults()
      setResultData(sample)
    } catch {
      setNotice({ key: 'sampleUnavailable' })
    }
  }

  const isSample = resultData?.meta.source === SAMPLE_SOURCE
  const isErrorNotice = notice !== null && notice.key !== 'cancelled' && notice.key !== 'choosePlace'
  const fallbackCount = resultData?.meta.multilingual_fallback_count ?? 0
  const shownWarnings = [
    ...warnings.map((warning) => serverText(warning, language)),
    ...(fallbackCount > 0 ? [t.fallbackWarning(fallbackCount)] : []),
  ]

  // The introduction makes way once there is something to follow or read.
  const isCompact = isLoading || resultData !== null

  return (
    <LanguageContext value={language}>
      <div className="mx-auto min-h-screen max-w-6xl px-5 pb-24 pt-5 text-[1.0625rem] sm:px-8">
        <header className="flex flex-wrap items-center gap-x-6 gap-y-3">
          <p className="mr-auto font-display text-2xl font-bold tracking-tight">
            <Mark tone="positive" className="rounded-sm">GeoSentiment</Mark>
          </p>

          <div className={cn('flex gap-2', isCompact && 'md:order-2')}>
            <button
              type="button"
              onClick={() => setLanguage(language === 'id' ? 'en' : 'id')}
              className="btn min-w-11 px-3"
              aria-label={t.otherLanguage.label}
              lang={language === 'id' ? 'en' : 'id'}
            >
              {t.otherLanguage.short}
            </button>
            <button
              type="button"
              onClick={() => setIsDark((value) => !value)}
              className="btn w-11 px-0"
              aria-label={isDark ? t.theme.toLight : t.theme.toDark}
            >
              {isDark ? <Sun className="h-5 w-5" /> : <Moon className="h-5 w-5" />}
            </button>
          </div>

          {!isCompact && (
            <div className="basis-full pt-10 sm:pt-20">
              <h1 className="headline max-w-[12em]"><Marked sentence={t.hero.title} /></h1>
              <p className="mb-4 mt-6 max-w-2xl text-lg leading-relaxed text-muted sm:text-xl sm:leading-relaxed">
                {t.hero.description}
              </p>
            </div>
          )}

          <div className={cn('basis-full', isCompact ? 'md:flex-1 md:basis-0' : 'max-w-3xl')}>
            <SearchBar
              input={input}
              setInput={changeInput}
              isReady={pickedPlace !== null || isMapsUrl(input)}
              isLoading={isLoading}
              showPresets={!isCompact}
              startAnalysis={startAnalysis}
              cancelAnalysis={cancelAnalysis}
              suggestions={suggestions}
              suggestionsLoading={suggestionsLoading}
              suggestionsError={suggestionsError ? t.search[suggestionsError] : ''}
              suggestionsProvider={suggestionsProvider}
              selectSuggestion={selectSuggestion}
            />
          </div>
        </header>

        <main>
          {!isCompact && (
            <button type="button" onClick={() => void showSample()} className="btn mt-4">
              {t.hero.sample}
            </button>
          )}

          {isLoading && (
            <section className="mt-10 max-w-3xl">
              <div className="flex items-end justify-between gap-6">
                <p role="status" className="text-xl font-semibold">
                  {statusText ? serverText(statusText, language) : t.progress.starting}
                </p>
                <p className="font-display text-4xl font-bold tabular-nums">{progress}%</p>
              </div>
              <div
                className="mt-4 h-7 overflow-hidden rounded bg-panel"
                role="progressbar"
                aria-label={t.progress.label}
                aria-valuemin={0}
                aria-valuemax={100}
                aria-valuenow={progress}
              >
                <div
                  className="h-full rounded bg-accent transition-[width] duration-300"
                  style={{ width: `${progress}%` }}
                />
              </div>
              <p className="mt-3 flex flex-wrap gap-x-6 gap-y-1 text-muted">
                {reviewProgress && reviewProgress.total > 0 && (
                  <span>{t.progress.extracted(reviewProgress.current, reviewProgress.total)}</span>
                )}
                <span>{t.progress.elapsed(elapsedSeconds)}</span>
                {estimatedRemaining !== null && <span>{t.progress.remaining(estimatedRemaining)}</span>}
              </p>
            </section>
          )}

          {shownWarnings.length > 0 && !isLoading && !notice && (
            <div className="mt-8 max-w-3xl space-y-2 rounded-2xl bg-panel p-5">
              {shownWarnings.map((warning) => <p key={warning}>{warning}</p>)}
            </div>
          )}

          {notice && !isLoading && (
            <div
              className={cn(
                'mt-8 max-w-3xl rounded-2xl border-2 p-5',
                isErrorNotice ? 'border-complaint' : 'border-rule',
              )}
              role={isErrorNotice ? 'alert' : 'status'}
            >
              <p className="text-lg font-bold">{t.notices[notice.key].title}</p>
              <p className="mt-1 leading-relaxed">
                {notice.detail ? serverText(notice.detail, language) : t.notices[notice.key].message}
              </p>
            </div>
          )}

          {selectedPlace && (
            <PlacePreview
              place={selectedPlace}
              onAnalyze={isLoading || resultData ? undefined : () => startAnalysis()}
            />
          )}

          {resultData && !isLoading && (
            <div className="mt-10 space-y-16 sm:mt-14">
              {isSample && (
                <p role="status" className="-mb-6 rounded-2xl bg-panel p-5 leading-relaxed">
                  <strong>{t.sample.title}</strong> {t.sample.message}
                </p>
              )}
              <ResultSummary
                resultData={resultData}
                place={selectedPlace}
                isSample={isSample}
                onClear={clearResults}
              />
              <KeywordPanel
                resultData={resultData}
                selectedKeyword={selectedKeyword}
                onSelectKeyword={setSelectedKeyword}
              />
              <ReviewExplorer
                reviews={resultData.reviews}
                anomalies={resultData.anomalies}
                selectedKeyword={selectedKeyword}
                keywordReviewIds={keywordReviewIds}
                onClearKeyword={() => setSelectedKeyword(null)}
              />
            </div>
          )}
        </main>
      </div>
    </LanguageContext>
  )
}

export default App
