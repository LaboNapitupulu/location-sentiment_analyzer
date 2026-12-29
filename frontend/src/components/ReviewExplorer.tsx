import { useState, useMemo, useEffect, useRef } from 'react'
import { Check, Copy, X } from 'lucide-react'
import { formatDecimal, useText, type Language } from '../i18n'
import { reviewSentence, shorten } from '../lib/highlights'
import { cn } from '../lib/utils'
import type { Review, Sentiment, Tone } from '../types'
import { Mark, Marked } from './Highlight'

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
const TONE: Record<Sentiment, Tone> = { Positive: 'positive', Neutral: 'neutral', Negative: 'negative' }
// Cut only when it saves a good part of the text.
const LONG_REVIEW = 420
const SHORT_REVIEW = 300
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
  const [openReviews, setOpenReviews] = useState<Record<string, boolean>>({})
  const [expandedTranslations, setExpandedTranslations] = useState<Record<string, boolean>>({})

  // Keywords are picked above this list, so without scrolling the click would
  // appear to do nothing.
  const sectionRef = useRef<HTMLElement>(null)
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

        // Keyword filter from KeywordPanel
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
    <section ref={sectionRef} aria-labelledby="reviews-title" className="scroll-mt-6">
      <h2 id="reviews-title" className="text-3xl">{t.explorer.title}</h2>

      <div className="mt-5 flex flex-wrap gap-2">
        {(['All', 'Positive', 'Neutral', 'Negative', 'Anomalies'] as const).map((tab) => (
          <button
            key={tab}
            type="button"
            aria-pressed={activeTab === tab}
            onClick={() => {
              setActiveTab(tab)
              setVisibleCount(10)
            }}
            className={cn('btn', activeTab === tab && 'btn-primary')}
          >
            {tab === 'All' ? t.explorer.all : tab === 'Anomalies' ? t.explorer.conflicts : t.sentiment[tab]}
            <span className="font-normal">{tabCounts[tab]}</span>
          </button>
        ))}
      </div>

      <div className="mt-3 flex flex-wrap gap-2">
        <input
          type="text"
          aria-label={t.explorer.search}
          placeholder={t.explorer.searchPlaceholder}
          value={searchQuery}
          onChange={(e) => {
            setSearchQuery(e.target.value)
            setVisibleCount(10)
          }}
          className="field min-w-0 flex-[1_1_16rem]"
        />
        <select
          value={ratingFilter}
          onChange={(e) => {
            setRatingFilter(e.target.value === 'all' ? 'all' : Number(e.target.value))
            setVisibleCount(10)
          }}
          className="field flex-auto cursor-pointer sm:flex-none"
          aria-label={t.explorer.starFilter}
        >
          <option value="all">{t.explorer.allStars}</option>
          {[5, 4, 3, 2, 1].map((count) => <option key={count} value={count}>{t.explorer.stars(count)}</option>)}
        </select>
        <select
          value={sortBy}
          onChange={(e) => setSortBy(e.target.value as SortOption)}
          className="field flex-auto cursor-pointer sm:flex-none"
          aria-label={t.explorer.sort}
        >
          {SORT_OPTIONS.map((option) => <option key={option} value={option}>{t.explorer.sortOptions[option]}</option>)}
        </select>
      </div>

      <div className="mb-3 mt-3 flex min-h-11 flex-wrap items-center gap-x-5 text-muted">
        <p role="status">{t.explorer.showing(displayedReviews.length, filteredReviews.length)}</p>
        {selectedKeyword && (
          <p className="flex items-center text-ink">
            {t.explorer.filteredBy}&nbsp;<strong>{selectedKeyword}</strong>
            <button
              type="button"
              onClick={onClearKeyword}
              aria-label={t.explorer.clearKeyword}
              className="inline-flex h-11 w-11 items-center justify-center rounded-full hover:text-accent"
            >
              <X className="h-4 w-4" />
            </button>
          </p>
        )}
      </div>

      {displayedReviews.length === 0 ? (
        <div className="rounded-2xl bg-panel px-6 py-10">
          <p className="text-lg font-semibold">{t.explorer.empty}</p>
          <button
            type="button"
            onClick={() => {
              setActiveTab('All')
              setSearchQuery('')
              setRatingFilter('all')
              onClearKeyword?.()
            }}
            className="link"
          >
            {t.explorer.reset}
          </button>
        </div>
      ) : (
        <div className="grid grid-cols-1 items-start gap-5 md:grid-cols-2">
          {displayedReviews.map((review) => {
            const reviewId = getReviewId(review)
            const isAnomaly = anomalyKeySet.has(reviewId)
            const isExpanded = expandedTranslations[reviewId] ?? false
            const hasTranslation = Boolean(review.translation_en && review.translation_en !== review.text)
            const isLong = review.text.length > LONG_REVIEW
            // A search leads to a phrase that may sit in the hidden part.
            const search = `${selectedKeyword ?? ''} ${searchQuery}`.trim()
            const openKey = `${reviewId} ${search}`
            const isOpen = openReviews[openKey] ?? search !== ''
            const sentence = reviewSentence(review.text, review.highlights)
            const confidence = Math.round(review.confidence * 100)

            return (
              // One square corner, like a speech bubble.
              <article
                key={reviewId}
                className={cn(
                  'flex min-w-0 flex-col rounded-3xl rounded-tl border-2 p-5 pb-3 sm:p-6 sm:pb-4',
                  isAnomaly ? 'border-accent' : 'border-panel bg-panel',
                )}
              >
                <p className="break-words text-xl leading-relaxed">
                  <Marked sentence={isLong && !isOpen ? shorten(sentence, SHORT_REVIEW) : sentence} />
                </p>
                {isLong && (
                  <button
                    type="button"
                    aria-expanded={isOpen}
                    onClick={() => setOpenReviews((previous) => ({ ...previous, [openKey]: !isOpen }))}
                    className="link self-start"
                  >
                    {isOpen ? t.explorer.showLess : t.explorer.showMore}
                  </button>
                )}

                {isExpanded && (
                  <p lang="en" className="mt-3 border-t border-rule pt-3 leading-relaxed">{review.translation_en}</p>
                )}

                {isAnomaly && review.rating !== null && (
                  <p className="mt-3 font-semibold text-accent">
                    {t.explorer.stars(review.rating)}, {t.explorer.butText} {t.explorer.conflict[review.sentiment]}
                  </p>
                )}

                <p className="mt-3 flex flex-wrap items-center gap-x-3 gap-y-1 text-base text-muted">
                  <span className="whitespace-nowrap text-ink">
                    <span aria-hidden={review.rating !== null} className="tracking-widest">{renderStars(review.rating)}</span>
                    {review.rating !== null && (
                      <span className="sr-only">{formatDecimal(review.rating, language)} {t.explorer.outOfFive}</span>
                    )}
                  </span>
                  <span>
                    {review.author || t.explorer.anonymous}
                    {review.date && `, ${formatReviewDate(review.date, language)}`}
                  </span>
                </p>

                <div className="mt-auto flex flex-wrap items-center gap-x-4 pt-1">
                  <span title={t.explorer.confidence(confidence)}>
                    <Mark tone={TONE[review.sentiment]}>{t.sentiment[review.sentiment]}</Mark>{' '}
                    <span className="ml-1 text-muted">{confidence}%</span>
                  </span>
                  {hasTranslation && (
                    <button
                      type="button"
                      aria-expanded={isExpanded}
                      onClick={() => toggleTranslation(reviewId)}
                      className="link"
                    >
                      {isExpanded ? t.explorer.hideTranslation : t.explorer.showTranslation}
                    </button>
                  )}
                  <button
                    type="button"
                    onClick={() => copyReviewText(reviewId, review.text)}
                    className="-mr-2 ml-auto inline-flex h-11 w-11 items-center justify-center rounded-full text-muted hover:text-ink"
                    title={t.explorer.copy}
                    aria-label={t.explorer.copy}
                  >
                    {copiedId === reviewId ? <Check className="h-4 w-4" /> : <Copy className="h-4 w-4" />}
                  </button>
                </div>
              </article>
            )
          })}
        </div>
      )}

      {visibleCount < filteredReviews.length && (
        <button type="button" onClick={() => setVisibleCount((prev) => prev + 10)} className="btn mt-6">
          {t.explorer.more(filteredReviews.length - visibleCount)}
        </button>
      )}
    </section>
  )
}
