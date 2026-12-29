import { useMemo, useState } from 'react'
import { Check, Copy, Download, Trash2 } from 'lucide-react'
import { formatDecimal, useText } from '../i18n'
import { reviewsToCsv } from '../lib/csv'
import type { Keyword, ResultData, Sentiment } from '../types'
import type { PlaceDetails } from './PlacePreview'

type ResultSummaryProps = {
  resultData: ResultData
  place: PlaceDetails | null
  isSample: boolean
  onClear: () => void
}

const SENTIMENTS: Array<{ name: Sentiment; color: string }> = [
  { name: 'Positive', color: 'bg-emerald-600 dark:bg-emerald-500' },
  { name: 'Neutral', color: 'bg-slate-400' },
  { name: 'Negative', color: 'bg-rose-600 dark:bg-rose-500' },
]

const BUTTON = 'flex-1 sm:flex-none inline-flex items-center justify-center gap-1.5 min-h-11 lg:min-h-9 px-3 py-2 text-xs font-semibold rounded-xl transition-colors'

export function ResultSummary({ resultData, place, isSample, onClear }: ResultSummaryProps) {
  const { t, language } = useText()
  const [copied, setCopied] = useState(false)
  const { meta, stats, anomalies, keyword_groups: groups } = resultData
  const venue = isSample ? t.sample.venue : place?.display_name || t.summary.fallbackVenue

  const { percent, average, ratedCount } = useMemo(() => {
    const total = meta.analyzed_count || 1
    const ratings = resultData.reviews
      .map((review) => review.rating)
      .filter((rating): rating is number => typeof rating === 'number' && Number.isFinite(rating))
    return {
      percent: {
        Positive: Math.round((stats.Positive / total) * 100),
        Neutral: Math.round((stats.Neutral / total) * 100),
        Negative: Math.round((stats.Negative / total) * 100),
      },
      average: ratings.length > 0 ? ratings.reduce((sum, rating) => sum + rating, 0) / ratings.length : null,
      ratedCount: ratings.length,
    }
  }, [meta.analyzed_count, resultData.reviews, stats])

  const difference = percent.Positive - percent.Negative
  const verdict = t.summary.verdict[
    percent.Neutral > Math.max(percent.Positive, percent.Negative) ? 'neutral'
      : difference >= 30 ? 'positive'
      : difference <= -30 ? 'negative'
      : 'mixed'
  ]
  // One reviewer's remark is not a conclusion about the place.
  const recurring = (items: Keyword[] = []) => (
    items.filter((item) => item.value > 1).slice(0, 2).map((item) => item.text)
  )
  const praise = recurring(groups?.positive)
  const complaints = recurring(groups?.negative)
  const details = [
    t.summary.shares(percent.Positive, percent.Negative),
    praise.length > 0 ? t.summary.praise(praise) : '',
    complaints.length > 0 ? t.summary.complaints(complaints) : groups ? t.summary.noComplaints : '',
  ].filter(Boolean)
  const rating = average === null ? '—' : formatDecimal(average, language)

  const exportCsv = () => {
    const blob = new Blob([reviewsToCsv(resultData.reviews)], { type: 'text/csv;charset=utf-8;' })
    const url = URL.createObjectURL(blob)
    const link = document.createElement('a')
    link.href = url
    link.download = `sentiment_${venue.replace(/[^a-zA-Z0-9]/g, '_')}.csv`
    document.body.appendChild(link)
    link.click()
    document.body.removeChild(link)
    URL.revokeObjectURL(url)
  }

  const copySummary = async () => {
    const lines = [
      `${venue} (${t.reviews(meta.analyzed_count)})`,
      `${verdict}.`,
      ...details,
      average === null ? '' : `${t.summary.rating}: ${rating} ${t.summary.outOfFive}`,
      `${t.summary.conflicts}: ${t.reviews(anomalies.length)}`,
    ].filter(Boolean)
    try {
      await navigator.clipboard.writeText(lines.join('\n'))
      setCopied(true)
      setTimeout(() => setCopied(false), 2000)
    } catch {
      // The browser refused clipboard access; the button keeps its label.
    }
  }

  return (
    <section
      aria-labelledby="summary-title"
      className="mb-8 bg-white/90 dark:bg-slate-900/90 backdrop-blur-xl p-6 sm:p-8 rounded-3xl border border-slate-200/80 dark:border-slate-800 shadow-elevated dark:shadow-elevated-dark"
    >
      <div className="flex flex-col md:flex-row items-start justify-between gap-4">
        <p className="text-sm font-semibold text-slate-600 dark:text-slate-400 md:pt-2">
          {venue} · {t.reviews(meta.analyzed_count)}
        </p>
        <div className="order-last md:order-none flex flex-wrap items-center gap-2 w-full md:w-auto">
          <button
            type="button"
            onClick={copySummary}
            className={`${BUTTON} bg-slate-100 hover:bg-slate-200 dark:bg-slate-800 dark:hover:bg-slate-700 text-slate-700 dark:text-slate-200`}
          >
            {copied ? <Check className="w-3.5 h-3.5 text-emerald-600 dark:text-emerald-400" /> : <Copy className="w-3.5 h-3.5" />}
            {copied ? t.summary.copied : t.summary.copy}
          </button>
          <button
            type="button"
            onClick={exportCsv}
            className={`${BUTTON} bg-blue-50 hover:bg-blue-100 dark:bg-blue-950/60 dark:hover:bg-blue-900/60 text-blue-700 dark:text-blue-300`}
          >
            <Download className="w-3.5 h-3.5" /> {t.summary.export}
          </button>
          <button
            type="button"
            onClick={onClear}
            title={t.summary.clearHint}
            className={`${BUTTON} bg-slate-100 hover:bg-red-50 hover:text-red-700 dark:bg-slate-800 dark:hover:bg-red-950/50 dark:hover:text-red-300 text-slate-700 dark:text-slate-300`}
          >
            <Trash2 className="w-3.5 h-3.5" /> {t.summary.clear}
          </button>
        </div>
      </div>

      <h2 id="summary-title" className="mt-4 text-2xl sm:text-3xl font-extrabold tracking-tight text-slate-900 dark:text-white">
        {verdict}
      </h2>
      <div className="mt-2 max-w-3xl space-y-1 text-base leading-relaxed text-slate-700 dark:text-slate-300">
        {details.map((line) => <p key={line}>{line}</p>)}
      </div>

      <div className="mt-6" role="group" aria-label={t.summary.split}>
        <div className="flex h-4 w-full gap-0.5 overflow-hidden rounded" aria-hidden="true">
          {SENTIMENTS.filter(({ name }) => stats[name] > 0).map(({ name, color }) => (
            <div key={name} className={color} style={{ flexGrow: stats[name] }} />
          ))}
        </div>
        <ul className="mt-3 flex flex-wrap gap-x-6 gap-y-2 text-sm text-slate-700 dark:text-slate-300">
          {SENTIMENTS.map(({ name, color }) => (
            <li key={name} className="flex items-center gap-2">
              <span className={`h-3 w-3 rounded-sm ${color}`} aria-hidden="true" />
              <span>{t.sentiment[name]} <strong>{percent[name]}%</strong> ({stats[name]})</span>
            </li>
          ))}
        </ul>
      </div>

      <dl className="mt-6 flex flex-col sm:flex-row gap-x-12 gap-y-4 border-t border-slate-200 dark:border-slate-800 pt-5 text-sm text-slate-600 dark:text-slate-400">
        <div>
          <dt className="font-semibold">{t.summary.rating}</dt>
          <dd className="mt-0.5">
            <strong className="text-xl text-slate-900 dark:text-white">{rating}</strong> {t.summary.outOfFive}, {t.summary.ratedBy(ratedCount)}
          </dd>
        </div>
        <div>
          <dt className="font-semibold">{t.summary.conflicts}</dt>
          <dd className="mt-0.5">
            <strong className="text-xl text-slate-900 dark:text-white">{anomalies.length}</strong> {t.summary.conflictsHint}
          </dd>
        </div>
      </dl>

      <p className="mt-5 break-words text-xs text-slate-600 dark:text-slate-400">
        {t.summary.model} {meta.model_id}
        {meta.translated_review_count ? ` · ${t.summary.translated(meta.translated_review_count)}` : ''}
      </p>
    </section>
  )
}
