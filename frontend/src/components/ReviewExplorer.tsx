import { useState, useMemo, useEffect, useRef } from 'react'
import { 
  Search, 
  Filter, 
  ThumbsUp, 
  ThumbsDown, 
  Minus, 
  AlertTriangle, 
  Copy, 
  Check, 
  Languages, 
  ChevronDown
} from 'lucide-react'
import { motion, AnimatePresence } from 'framer-motion'
import { formatDecimal, useText, type Language } from '../i18n'
import { cn } from '../lib/utils'
import type { Review, Sentiment } from '../types'

type ReviewExplorerProps = {
  reviews: Review[]
  anomalies: Review[]
  selectedKeyword?: string | null
  keywordReviewIds?: Set<string> | null
  onClearKeyword?: () => void
}

type TabType = 'All' | Sentiment | 'Anomalies'

const SORT_OPTIONS = ['attention', 'rating_asc', 'rating_desc', 'conf_desc', 'conf_asc'] as const
type SortOption = typeof SORT_OPTIONS[number]

const ATTENTION_ORDER: Record<Sentiment, number> = { Negative: 1, Neutral: 2, Positive: 3 }
const getReviewId = (review: Review) => review.review_id ?? `${review.text}-${review.date}`

function renderStars(rating: number | null): string {
  if (rating === null || !Number.isFinite(rating)) return '—'
  const safeRating = Math.max(0, Math.min(5, Math.round(rating)))
  return `${'★'.repeat(safeRating)}${'☆'.repeat(5 - safeRating)}`
}

// Google Maps is read in Indonesian, so only the English page needs a translation.
function formatReviewDate(value: string | undefined, language: Language): string {
  if (!value) return ''
  if (language === 'id') return value
  let date = value.trim()
  const wasEdited = /^diedit\s+/i.test(date)
  date = date.replace(/^diedit\s+/i, '')
  const exactDates: Record<string, string> = {
    'baru saja': 'just now',
    'kemarin': 'yesterday',
    'sehari lalu': 'a day ago',
    'seminggu lalu': 'a week ago',
    'sebulan lalu': 'a month ago',
    'setahun lalu': 'a year ago',
  }
  let translated = exactDates[date.toLowerCase()] ?? date
  translated = translated
    .replace(/^(\d+)\s+hari lalu$/i, '$1d ago')
    .replace(/^(\d+)\s+minggu lalu$/i, '$1w ago')
    .replace(/^(\d+)\s+bulan lalu$/i, '$1mo ago')
    .replace(/^(\d+)\s+tahun lalu$/i, '$1y ago')
  return wasEdited ? `Edited ${translated}` : translated
}

export function ReviewExplorer({
  reviews,
  anomalies,
  selectedKeyword,
  keywordReviewIds,
  onClearKeyword,
}: ReviewExplorerProps) {
  const { t, language } = useText()
  const [activeTab, setActiveTab] = useState<TabType>('All')
  const [searchQuery, setSearchQuery] = useState('')
  const [ratingFilter, setRatingFilter] = useState<number | 'all'>('all')
  const [sortBy, setSortBy] = useState<SortOption>('attention')
  const [visibleCount, setVisibleCount] = useState(10)
  const [copiedId, setCopiedId] = useState<string | null>(null)
  const [expandedTranslations, setExpandedTranslations] = useState<Record<string, boolean>>({})

  // Keywords are picked above this list, so without scrolling the click would
  // appear to do nothing.
  const sectionRef = useRef<HTMLDivElement>(null)
  useEffect(() => {
    if (selectedKeyword) sectionRef.current?.scrollIntoView?.({ block: 'start' })
  }, [selectedKeyword])

  // Set of anomaly IDs or signature texts
  const anomalyKeySet = useMemo(() => {
    const set = new Set<string>()
    anomalies.forEach((a) => {
      set.add(getReviewId(a))
    })
    return set
  }, [anomalies])

  // Counts for tabs
  const tabCounts = useMemo(() => {
    return {
      All: reviews.length,
      Positive: reviews.filter((r) => r.sentiment === 'Positive').length,
      Neutral: reviews.filter((r) => r.sentiment === 'Neutral').length,
      Negative: reviews.filter((r) => r.sentiment === 'Negative').length,
      Anomalies: anomalies.length,
    }
  }, [reviews, anomalies])

  // Filtered & Sorted reviews
  const filteredReviews = useMemo(() => {
    return reviews
      .filter((review) => {
        // Tab filter
        if (activeTab === 'Anomalies') {
          if (!anomalyKeySet.has(getReviewId(review))) return false
        } else if (activeTab !== 'All' && review.sentiment !== activeTab) {
          return false
        }

        // Rating filter
        if (ratingFilter !== 'all' && review.rating !== ratingFilter) {
          return false
        }

        // Keyword filter from SentimentChart
        if (keywordReviewIds && !keywordReviewIds.has(review.review_id ?? '')) return false

        // Search query
        if (searchQuery.trim()) {
          const q = searchQuery.toLowerCase()
          const inOriginal = review.text.toLowerCase().includes(q)
          const inAuthor = review.author?.toLowerCase().includes(q) ?? false
          const inTrans = review.translation_en?.toLowerCase().includes(q) ?? false
          if (!inOriginal && !inAuthor && !inTrans) return false
        }

        return true
      })
      .sort((a, b) => {
        if (sortBy === 'attention') {
          const order = (review: Review) => (
            anomalyKeySet.has(getReviewId(review)) ? 0 : ATTENTION_ORDER[review.sentiment]
          )
          return order(a) - order(b)
        }
        if (sortBy === 'conf_desc') return b.confidence - a.confidence
        if (sortBy === 'conf_asc') return a.confidence - b.confidence
        if (sortBy === 'rating_desc') return (b.rating ?? 0) - (a.rating ?? 0)
        if (sortBy === 'rating_asc') return (a.rating ?? 6) - (b.rating ?? 6)
        return 0
      })
  }, [reviews, activeTab, ratingFilter, keywordReviewIds, searchQuery, sortBy, anomalyKeySet])

  const displayedReviews = useMemo(() => {
    return filteredReviews.slice(0, visibleCount)
  }, [filteredReviews, visibleCount])

  const copyReviewText = async (id: string, text: string) => {
    try {
      await navigator.clipboard.writeText(text)
      setCopiedId(id)
      setTimeout(() => setCopiedId(null), 2000)
    } catch {
      // Fallback
    }
  }

  const toggleTranslation = (id: string) => {
    setExpandedTranslations((prev) => ({
      ...prev,
      [id]: !prev[id],
    }))
  }

  return (
    <div ref={sectionRef} className="scroll-mt-4 bg-white/90 dark:bg-slate-900/90 backdrop-blur-xl p-6 sm:p-8 rounded-3xl border border-slate-200/80 dark:border-slate-800 shadow-elevated dark:shadow-elevated-dark">
      {/* Header and Sentiment Tabs */}
      <div className="flex flex-col md:flex-row items-start md:items-center justify-between gap-4 pb-6 border-b border-slate-100 dark:border-slate-800/80">
        <div>
          <h2 className="text-xl sm:text-2xl font-extrabold text-slate-900 dark:text-white tracking-tight">
            {t.explorer.title}
          </h2>
          <p className="text-sm text-slate-600 dark:text-slate-400 mt-0.5">
            {t.reviews(reviews.length)}
          </p>
        </div>

        {/* Sentiment Category Tabs */}
        <div className="flex flex-wrap items-center gap-1.5 p-1 bg-slate-100 dark:bg-slate-800/70 rounded-2xl w-full md:w-auto">
          {(['All', 'Positive', 'Neutral', 'Negative', 'Anomalies'] as const).map((tab) => {
            const isActive = activeTab === tab
            const count = tabCounts[tab]
            return (
              <button
                key={tab}
                type="button"
                aria-pressed={isActive}
                onClick={() => {
                  setActiveTab(tab)
                  setVisibleCount(10)
                }}
                className={cn(
                  "flex items-center gap-1.5 min-h-11 lg:min-h-9 px-3 py-1.5 rounded-xl text-xs font-semibold transition-all flex-1 md:flex-none justify-center",
                  isActive
                    ? "bg-white dark:bg-slate-900 text-slate-900 dark:text-white shadow-sm"
                    : "text-slate-600 dark:text-slate-400 hover:text-slate-900 dark:hover:text-slate-200"
                )}
              >
                {tab === 'Positive' && <ThumbsUp className="w-3 h-3 text-emerald-500" />}
                {tab === 'Neutral' && <Minus className="w-3 h-3 text-slate-500" />}
                {tab === 'Negative' && <ThumbsDown className="w-3 h-3 text-rose-500" />}
                {tab === 'Anomalies' && <AlertTriangle className="w-3 h-3 text-amber-500" />}
                <span>{tab === 'All' ? t.explorer.all : tab === 'Anomalies' ? t.explorer.conflicts : t.sentiment[tab]}</span>
                <span className={cn(
                  "text-xs px-1.5 rounded-full",
                  isActive
                    ? "bg-slate-100 dark:bg-slate-800 text-slate-700 dark:text-slate-300 font-bold"
                    : "bg-slate-200/60 dark:bg-slate-700/60 text-slate-700 dark:text-slate-300"
                )}>
                  {count}
                </span>
              </button>
            )
          })}
        </div>
      </div>

      {/* Filter and Search Toolbar */}
      <div className="flex flex-col sm:flex-row items-stretch sm:items-center justify-between gap-3 pt-5 pb-4">
        {/* Search within reviews */}
        <div className="relative flex-1 max-w-md">
          <Search className="w-4 h-4 absolute left-3.5 top-1/2 -translate-y-1/2 text-slate-400" />
          <input
            type="text"
            aria-label={t.explorer.search}
            placeholder={t.explorer.searchPlaceholder}
            value={searchQuery}
            onChange={(e) => {
              setSearchQuery(e.target.value)
              setVisibleCount(10)
            }}
            className="w-full bg-slate-50 dark:bg-slate-800/50 border border-slate-200/80 dark:border-slate-800 rounded-xl min-h-11 pl-9 pr-3.5 py-2 text-base sm:text-sm text-slate-800 dark:text-slate-100 placeholder:text-slate-600 dark:placeholder:text-slate-400 outline-none focus:border-blue-500"
          />
        </div>

        {/* Rating filter & Sorting */}
        <div className="flex flex-wrap items-center gap-2">
          {/* Star Filter */}
          <select
            value={ratingFilter}
            onChange={(e) => {
              const val = e.target.value === 'all' ? 'all' : Number(e.target.value)
              setRatingFilter(val)
              setVisibleCount(10)
            }}
            className="bg-slate-50 dark:bg-slate-800/50 border border-slate-200/80 dark:border-slate-800 rounded-xl min-h-11 px-3 py-2 text-base sm:text-xs font-semibold text-slate-700 dark:text-slate-200 outline-none cursor-pointer"
            aria-label={t.explorer.starFilter}
          >
            <option value="all">{t.explorer.allStars}</option>
            {[5, 4, 3, 2, 1].map((count) => <option key={count} value={count}>{t.explorer.stars(count)}</option>)}
          </select>

          {/* Sort By */}
          <select
            value={sortBy}
            onChange={(e) => setSortBy(e.target.value as SortOption)}
            className="bg-slate-50 dark:bg-slate-800/50 border border-slate-200/80 dark:border-slate-800 rounded-xl min-h-11 px-3 py-2 text-base sm:text-xs font-semibold text-slate-700 dark:text-slate-200 outline-none cursor-pointer"
            aria-label={t.explorer.sort}
          >
            {SORT_OPTIONS.map((option) => <option key={option} value={option}>{t.explorer.sortOptions[option]}</option>)}
          </select>
        </div>
      </div>

      {/* Active Keyword Badge */}
      {selectedKeyword && (
        <div className="mb-4 inline-flex items-center gap-2 px-3 py-1.5 rounded-xl bg-blue-50 dark:bg-blue-950/40 text-blue-700 dark:text-blue-300 text-xs font-medium border border-blue-200/60 dark:border-blue-800/50">
          <Filter className="w-3.5 h-3.5" />
          <span>{t.explorer.filteredBy} <strong>{selectedKeyword}</strong></span>
          <button
            type="button"
            onClick={onClearKeyword}
            aria-label={t.explorer.clearKeyword}
            className="-my-1.5 -mr-3 inline-flex h-11 w-11 lg:h-9 lg:w-9 items-center justify-center text-xs hover:text-blue-900 dark:hover:text-white font-bold"
          >
            ✕
          </button>
        </div>
      )}

      {/* Results Count Summary */}
      <div role="status" className="text-xs text-slate-600 dark:text-slate-400 mb-4 font-medium">
        {t.explorer.showing(displayedReviews.length, filteredReviews.length)}
      </div>

      {/* Reviews List */}
      {displayedReviews.length === 0 ? (
        <div className="py-12 text-center text-slate-600 dark:text-slate-400">
          <p className="text-sm font-semibold">{t.explorer.empty}</p>
          <button
            type="button"
            onClick={() => {
              setActiveTab('All')
              setSearchQuery('')
              setRatingFilter('all')
              onClearKeyword?.()
            }}
            className="mt-3 min-h-11 text-xs text-blue-600 dark:text-blue-400 font-semibold hover:underline"
          >
            {t.explorer.reset}
          </button>
        </div>
      ) : (
        <div className="space-y-3.5">
          {displayedReviews.map((review) => {
            const reviewId = getReviewId(review)
            const isAnomaly = anomalyKeySet.has(reviewId)
            const isExpanded = expandedTranslations[reviewId] ?? false
            const hasTranslation = Boolean(review.translation_en && review.translation_en !== review.text)

            return (
              <motion.article
                key={reviewId}
                layout="position"
                initial={{ opacity: 0, y: 10 }}
                animate={{ opacity: 1, y: 0 }}
                className={cn(
                  "p-4 sm:p-5 rounded-2xl border transition-all duration-200",
                  isAnomaly 
                    ? "bg-amber-50/40 dark:bg-amber-950/20 border-amber-200/70 dark:border-amber-800/40"
                    : "bg-slate-50/60 dark:bg-slate-800/30 border-slate-100 dark:border-slate-800/60 hover:border-slate-200 dark:hover:border-slate-700/60"
                )}
              >
                {/* Review Header: Stars, Author, Date, Sentiment & Anomaly Badge */}
                <div className="flex flex-wrap items-center justify-between gap-2 mb-3">
                  <div className="flex flex-wrap items-center gap-x-2.5 gap-y-1">
                    <span aria-hidden={review.rating !== null} className="text-amber-600 dark:text-amber-500 font-extrabold text-sm sm:text-base tracking-widest">
                      {renderStars(review.rating)}
                    </span>
                    {review.rating !== null && (
                      <span className="text-xs font-bold text-slate-600 dark:text-slate-300">
                        {formatDecimal(review.rating, language)}<span className="sr-only"> {t.explorer.outOfFive}</span>
                      </span>
                    )}
                    <span className="text-slate-300 dark:text-slate-700" aria-hidden="true">·</span>
                    <span className="whitespace-nowrap text-xs font-semibold text-slate-700 dark:text-slate-300">
                      {review.author || t.explorer.anonymous}
                    </span>
                    {review.date && (
                      <span className="whitespace-nowrap text-xs text-slate-600 dark:text-slate-400">
                        ({formatReviewDate(review.date, language)})
                      </span>
                    )}
                  </div>

                  <div className="flex flex-wrap items-center gap-2">
                    {/* Anomaly Badge */}
                    {isAnomaly && (
                      <span className="inline-flex items-center gap-1 whitespace-nowrap text-xs font-bold px-2 py-0.5 rounded-md bg-amber-100 dark:bg-amber-900/40 text-amber-800 dark:text-amber-300">
                        <AlertTriangle className="w-3 h-3" />
                        {t.explorer.conflictBadge}
                      </span>
                    )}

                    {/* Sentiment Badge */}
                    <span className={cn(
                      "text-xs font-bold px-2.5 py-0.5 rounded-full flex items-center gap-1",
                      review.sentiment === 'Positive' 
                        ? 'bg-emerald-50 text-emerald-700 dark:bg-emerald-950/50 dark:text-emerald-300' 
                        : review.sentiment === 'Negative'
                        ? 'bg-rose-50 text-rose-700 dark:bg-rose-950/50 dark:text-rose-300'
                        : 'bg-slate-200 text-slate-800 dark:bg-slate-700 dark:text-slate-200'
                    )}>
                      {review.sentiment === 'Positive' && <ThumbsUp className="w-3 h-3" />}
                      {review.sentiment === 'Negative' && <ThumbsDown className="w-3 h-3" />}
                      {review.sentiment === 'Neutral' && <Minus className="w-3 h-3" />}
                      <span>{t.sentiment[review.sentiment]}</span>
                      <span className="font-medium" title={t.explorer.confidence(Math.round(review.confidence * 100))}>({Math.round(review.confidence * 100)}%)</span>
                    </span>

                    {/* Copy Button */}
                    <button
                      type="button"
                      onClick={() => copyReviewText(reviewId, review.text)}
                      className="inline-flex h-11 w-11 lg:h-9 lg:w-9 shrink-0 items-center justify-center rounded-lg text-slate-500 dark:text-slate-400 hover:text-slate-600 dark:hover:text-slate-200 hover:bg-slate-200/50 dark:hover:bg-slate-700/50 transition-colors"
                      title={t.explorer.copy}
                      aria-label={t.explorer.copy}
                    >
                      {copiedId === reviewId ? (
                        <Check className="w-3.5 h-3.5 text-emerald-500" />
                      ) : (
                        <Copy className="w-3.5 h-3.5" />
                      )}
                    </button>
                  </div>
                </div>

                {/* Review Text */}
                <p className="text-sm leading-relaxed text-slate-800 dark:text-slate-200 font-normal">
                  “{review.text}”
                </p>

                {/* Translation Accordion Toggle */}
                {hasTranslation && (
                  <div className="mt-2 pt-1 border-t border-slate-100 dark:border-slate-800/60">
                    <button
                      type="button"
                      aria-expanded={isExpanded}
                      onClick={() => toggleTranslation(reviewId)}
                      className="inline-flex min-h-11 lg:min-h-9 items-center gap-1.5 text-xs font-semibold text-blue-600 dark:text-blue-400 hover:underline"
                    >
                      <Languages className="w-3.5 h-3.5" />
                      <span>{isExpanded ? t.explorer.hideTranslation : t.explorer.showTranslation}</span>
                      <ChevronDown className={cn("w-3 h-3 transition-transform", isExpanded && "rotate-180")} />
                    </button>

                    <AnimatePresence>
                      {isExpanded && (
                        <motion.div
                          initial={{ opacity: 0, height: 0 }}
                          animate={{ opacity: 1, height: 'auto' }}
                          exit={{ opacity: 0, height: 0 }}
                          transition={{ duration: 0.2 }}
                          className="mt-2 p-3 rounded-xl bg-blue-50/60 dark:bg-blue-950/30 border border-blue-100 dark:border-blue-900/30 text-xs sm:text-sm text-slate-700 dark:text-slate-300 leading-relaxed italic"
                        >
                          “{review.translation_en}”
                        </motion.div>
                      )}
                    </AnimatePresence>
                  </div>
                )}
              </motion.article>
            )
          })}
        </div>
      )}

      {/* Load More Button */}
      {visibleCount < filteredReviews.length && (
        <div className="mt-6 flex justify-center">
          <button
            type="button"
            onClick={() => setVisibleCount((prev) => prev + 10)}
            className="inline-flex items-center gap-2 min-h-11 px-5 py-2.5 rounded-xl bg-slate-100 hover:bg-slate-200 dark:bg-slate-800 dark:hover:bg-slate-700 text-xs sm:text-sm font-semibold text-slate-700 dark:text-slate-200 transition-colors"
          >
            {t.explorer.more(filteredReviews.length - visibleCount)}
          </button>
        </div>
      )}
    </div>
  )
}
