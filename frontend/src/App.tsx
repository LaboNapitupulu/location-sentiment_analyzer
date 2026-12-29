import { useEffect, useMemo, useRef, useState } from 'react'
import type { FormEvent } from 'react'
import { Clock3, FlaskConical, Info, ShieldAlert, Sun, Moon } from 'lucide-react'
import { motion, AnimatePresence } from 'framer-motion'

import { DynamicBackground } from './components/DynamicBackground'
import { SearchBar } from './components/SearchBar'
import type { PlaceSuggestion } from './components/SearchBar'
import { PlacePreview, type PlaceDetails } from './components/PlacePreview'
import { AnalyticsKPIHeader } from './components/AnalyticsKPIHeader'
import { SentimentChart } from './components/SentimentChart'
import { ReviewExplorer } from './components/ReviewExplorer'
import type { Keyword, ResultData, Review, Stats } from './types'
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

type Notice = { title: string; message: string; tone: 'error' | 'info' }

const CONNECTION_LOST: Notice = {
  title: 'Connection lost',
  message: 'The connection closed before the analysis finished. Please try again.',
  tone: 'error',
}

// Set by backend/scripts/build_demo.py in frontend/src/demo/analysis.json.
const SAMPLE_SOURCE = 'Sample data'

function App() {
  const [input, setInput] = useState('')
  const [isDark, setIsDark] = useState(() => {
    const saved = localStorage.getItem('geosentiment-theme')
    if (saved) return saved === 'dark'
    return window.matchMedia('(prefers-color-scheme: dark)').matches
  })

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
  const [suggestionsError, setSuggestionsError] = useState('')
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
    setSuggestionsError('')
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
        setSuggestionsError('Place search is temporarily unavailable. The review server may be offline.')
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
    setSuggestionsError('')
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
      setSuggestionsError('Place details could not be loaded. Try pasting its Google Maps link instead.')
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
    setNotice({
      title: 'Analysis cancelled',
      message: 'No results were saved. You can start a new search at any time.',
      tone: 'info',
    })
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
      setNotice({
        title: 'Choose a place first',
        message: 'Pick one of the suggestions or paste an official Google Maps place link.',
        tone: 'info',
      })
      setSelectedPlace(null)
      return
    }

    closeStream()
    setIsLoading(true)
    setNotice(null)
    setWarnings([])
    setStatusText('Connecting to Google Maps scraper & NLP server...')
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
        fail({
          title: 'Too many requests',
          message: 'You have reached the analysis limit. Wait about a minute, then try again.',
          tone: 'error',
        })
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
                fail({
                  title: 'Analysis failed',
                  message: data.status || 'An error occurred while processing reviews.',
                  tone: 'error',
                })
                closeStream()
                return
              }

              if (isResultData(data)) {
                isFinishedRef.current = true
                setResultData(data)
                const fallbackCount = data.meta.multilingual_fallback_count ?? 0
                if (fallbackCount > 0) {
                  setWarnings((current) => [
                    ...current,
                    `${fallbackCount} non-Indonesian reviews were scored by the Indonesian model because the multilingual model is unavailable. Their sentiment may be wrong.`,
                  ])
                }
                setProgress(100)
                setIsLoading(false)
                closeStream()
              }
            } catch (error) {
              console.error('Invalid SSE response:', error)
              fail({
                title: 'Analysis failed',
                message: 'The server returned an unreadable response.',
                tone: 'error',
              })
              closeStream()
            }
          }
        }
      }
      if (!isFinishedRef.current) fail(CONNECTION_LOST)
    }).catch((error) => {
      // A cancelled run must not touch the state of the run that replaced it.
      if (abortControllerRef.current !== abortController) return
      if (error.name !== 'AbortError' && !isFinishedRef.current) {
        fail(receivedData ? CONNECTION_LOST : {
          title: 'Server unavailable',
          message: 'The review server cannot be reached. It may be offline or under maintenance. Try again later, or open the sample analysis to see how results look.',
          tone: 'error',
        })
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
      setNotice({
        title: 'Sample unavailable',
        message: 'The sample analysis could not be loaded. Reload the page and try again.',
        tone: 'error',
      })
    }
  }

  const isSample = resultData?.meta.source === SAMPLE_SOURCE

  return (
    <main className="min-h-screen relative bg-white dark:bg-[#202124] text-[#202124] dark:text-[#e8eaed] flex flex-col items-center pt-16 pb-24 font-sans transition-colors duration-300 selection:bg-[#4285F4]/20 selection:text-[#1a73e8] overflow-x-hidden">
      
      {/* Google Ambient Halo Background */}
      <DynamicBackground />

      {/* Top Navigation Bar: Theme Toggle */}
      <div className="absolute top-5 right-6 flex items-center gap-2.5 z-50">
        <button
          type="button"
          onClick={() => setIsDark((value) => !value)}
          className="inline-flex h-11 w-11 items-center justify-center rounded-full bg-white dark:bg-[#303134] border border-[#dadce0] dark:border-[#5f6368] shadow-sm hover:shadow-md transition-all text-[#3c4043] dark:text-[#bdc1c6]"
          aria-label={isDark ? 'Switch to light theme' : 'Switch to dark theme'}
        >
          <AnimatePresence mode="wait">
            {isDark ? (
              <motion.div key="sun" initial={{ opacity: 0, rotate: -30 }} animate={{ opacity: 1, rotate: 0 }} exit={{ opacity: 0, rotate: 30 }} transition={{ duration: 0.15 }}>
                <Sun className="w-4 h-4 text-[#FBBC05]" />
              </motion.div>
            ) : (
              <motion.div key="moon" initial={{ opacity: 0, rotate: 30 }} animate={{ opacity: 1, rotate: 0 }} exit={{ opacity: 0, rotate: -30 }} transition={{ duration: 0.15 }}>
                <Moon className="w-4 h-4 text-[#5f6368]" />
              </motion.div>
            )}
          </AnimatePresence>
        </button>
      </div>

      {/* Google Themed Hero Section */}
      <section className="relative z-10 flex flex-col items-center w-full max-w-3xl px-4 text-center mt-6">
        <motion.div 
          initial={{ opacity: 0, y: -10 }}
          animate={{ opacity: 1, y: 0 }}
          className="inline-flex items-center gap-2 px-3.5 py-1 mb-5 text-xs font-semibold rounded-full bg-white dark:bg-[#303134] text-[#3c4043] dark:text-[#bdc1c6] border border-[#dadce0] dark:border-[#5f6368] shadow-sm"
        >
          <span className="inline-block w-2 h-2 rounded-full bg-[#34A853] animate-pulse" />
          Google Maps Review & Sentiment Analytics
        </motion.div>
        
        {/* Authentic Google Multi-Color Headline */}
        <motion.h1 
          initial={{ opacity: 0, scale: 0.95 }}
          animate={{ opacity: 1, scale: 1 }}
          transition={{ duration: 0.4 }}
          className="text-4xl sm:text-6xl md:text-7xl font-black mb-3 tracking-tight drop-shadow-sm flex flex-wrap justify-center items-center gap-x-1 sm:gap-x-2"
        >
          <span className="whitespace-nowrap">
            <span className="text-[#4285F4]">Geo</span>
            <span className="text-[#EA4335]">Sen</span>
            <span className="text-[#FBBC05]">ti</span>
            <span className="text-[#4285F4]">ment</span>
          </span>
          <span className="text-[#34A853]">Analyzer</span>
        </motion.h1>

        <p className="text-sm sm:text-base text-[#5f6368] dark:text-[#9aa0a6] max-w-xl mb-7 leading-relaxed font-normal">
          Real-time Google Maps review extraction, IndoBERT sentiment analytics, and rating anomaly detection.
        </p>

        <SearchBar 
          input={input} 
          setInput={changeInput} 
          isReady={pickedPlace !== null || isMapsUrl(input)}
          isLoading={isLoading} 
          startAnalysis={startAnalysis} 
          cancelAnalysis={cancelAnalysis} 
          suggestions={suggestions}
          suggestionsLoading={suggestionsLoading}
          suggestionsError={suggestionsError}
          suggestionsProvider={suggestionsProvider}
          selectSuggestion={selectSuggestion}
        />

        {!isLoading && !isSample && (
          <button
            type="button"
            onClick={() => void showSample()}
            className="mt-3 inline-flex min-h-11 items-center gap-1.5 rounded-full px-3 py-1.5 text-xs sm:text-sm font-semibold text-[#1a73e8] dark:text-[#8ab4f8] hover:underline focus-visible:outline focus-visible:outline-2 focus-visible:outline-[#4285F4]"
          >
            <FlaskConical className="w-4 h-4" aria-hidden="true" /> See a sample analysis
          </button>
        )}

        <AnimatePresence mode="popLayout">
          {selectedPlace && (
            <PlacePreview
              key="place-preview"
              place={selectedPlace}
              onAnalyze={isLoading || resultData ? undefined : () => startAnalysis()}
            />
          )}

          {isLoading && (
            <motion.div 
              key="loading-status"
              initial={{ opacity: 0, y: 10 }}
              animate={{ opacity: 1, y: 0 }}
              exit={{ opacity: 0, y: -10 }}
              className="mt-8 w-full max-w-lg bg-white dark:bg-[#303134] border border-[#dadce0] dark:border-[#5f6368] p-6 rounded-3xl shadow-lg text-left"
            >
              <div className="flex items-center justify-between text-xs sm:text-sm mb-2.5">
                <span className="text-[#202124] dark:text-[#e8eaed] font-bold tracking-tight flex items-center gap-2">
                  <span className="w-2 h-2 rounded-full bg-[#4285F4] animate-ping" />
                  <span role="status">{statusText || 'Scraping and analyzing reviews...'}</span>
                </span>
                <span className="font-mono font-bold text-[#1a73e8] dark:text-[#8ab4f8]">{progress}%</span>
              </div>

              <div
                className="w-full h-2 bg-[#f1f3f4] dark:bg-[#202124] rounded-full overflow-hidden"
                role="progressbar"
                aria-label="Analysis progress"
                aria-valuemin={0}
                aria-valuemax={100}
                aria-valuenow={progress}
              >
                <motion.div 
                  className="h-full bg-gradient-to-r from-[#4285F4] via-[#EA4335] to-[#34A853]"
                  initial={{ width: 0 }}
                  animate={{ width: `${progress}%` }}
                  transition={{ ease: "easeOut", duration: 0.3 }}
                />
              </div>

              <div className="mt-3.5 flex flex-wrap items-center justify-between gap-2 text-xs font-semibold text-[#5f6368] dark:text-[#9aa0a6]">
                {reviewProgress && reviewProgress.total > 0 && (
                  <span>Reviews extracted: {reviewProgress.current} / {reviewProgress.total}</span>
                )}
                <span className="flex items-center gap-1">
                  <Clock3 className="w-3 h-3 text-[#4285F4]" /> {elapsedSeconds}s elapsed
                </span>
                {estimatedRemaining !== null && <span>ETA: ~{estimatedRemaining}s</span>}
              </div>
            </motion.div>
          )}

          {warnings.length > 0 && !isLoading && !notice && (
            <motion.div 
              key="warning"
              initial={{ opacity: 0, y: 10 }}
              animate={{ opacity: 1, y: 0 }}
              exit={{ opacity: 0, y: -10 }}
              className="mt-6 p-4 bg-[#fef7e0] dark:bg-[#3d3215] border border-[#fce8b2] dark:border-[#735817] rounded-2xl text-[#b06000] dark:text-[#fdd663] text-xs sm:text-sm font-medium shadow-sm w-full max-w-lg text-left space-y-2"
            >
              {warnings.map((warning) => <p key={warning}>{warning}</p>)}
            </motion.div>
          )}

          {/* Error and information banner */}
          {notice && !isLoading && (
            <motion.div 
              key="notice"
              initial={{ opacity: 0, y: 10 }}
              animate={{ opacity: 1, y: 0 }}
              exit={{ opacity: 0, y: -10 }}
              className={cn(
                'mt-6 p-4 sm:p-5 border rounded-2xl w-full max-w-xl shadow-md text-left',
                notice.tone === 'error'
                  ? 'bg-[#fce8e6] dark:bg-[#3c1c1b] border-[#fad2cf] dark:border-[#5c2b29]'
                  : 'bg-[#e8f0fe] dark:bg-[#303134] border-[#d2e3fc] dark:border-[#5f6368]',
              )}
              role={notice.tone === 'error' ? 'alert' : 'status'}
            >
              <div className="flex items-start gap-3">
                {notice.tone === 'error'
                  ? <ShieldAlert className="w-5 h-5 text-[#c5221f] dark:text-[#f28b82] shrink-0 mt-0.5" />
                  : <Info className="w-5 h-5 text-[#1a73e8] dark:text-[#8ab4f8] shrink-0 mt-0.5" />}
                <div className="flex-1 min-w-0">
                  <p className="font-bold text-sm text-[#202124] dark:text-[#e8eaed]">
                    {notice.title}
                  </p>
                  <p className="text-xs text-[#3c4043] dark:text-[#e8eaed] mt-1 leading-relaxed">
                    {notice.message}
                  </p>
                </div>
              </div>
            </motion.div>
          )}
        </AnimatePresence>
      </section>

      {/* Results Section */}
      <AnimatePresence>
        {resultData && !isLoading && (
          <motion.section 
            key="results"
            initial={{ opacity: 0, y: 50 }}
            animate={{ opacity: 1, y: 0 }}
            transition={{ duration: 0.8, delay: 0.2, type: 'spring' }}
            className="relative z-10 w-full max-w-[85rem] mt-12 sm:mt-24 px-4 sm:px-8 mb-24"
          >
            {isSample && (
              <p
                role="status"
                className="mb-6 rounded-2xl border border-[#d2e3fc] dark:border-[#5f6368] bg-[#e8f0fe] dark:bg-[#303134] p-4 text-sm text-[#202124] dark:text-[#e8eaed]"
              >
                <strong>Sample data.</strong> These are invented reviews of an invented place, not Google Maps content.
                The sentiment, keywords and translations are real model output, mistakes included.
              </p>
            )}

            <AnalyticsKPIHeader 
              resultData={resultData} 
              place={selectedPlace} 
              onClear={clearResults} 
            />

            <div className="flex flex-col gap-8">
              <SentimentChart 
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
          </motion.section>
        )}
      </AnimatePresence>

    </main>
  )
}

export default App
