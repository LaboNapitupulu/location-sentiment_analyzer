import { useMemo, useState } from 'react'
import { Check, Copy, Download, Trash2 } from 'lucide-react'
import { formatDecimal, useText, type Text } from '../i18n'
import { reviewsToCsv } from '../lib/csv'
import type { Sentence } from '../lib/highlights'
import type { Keyword, ResultData, Sentiment } from '../types'
import { Marked } from './Highlight'
import type { PlaceDetails } from './PlacePreview'

type ResultSummaryProps = {
  resultData: ResultData
  place: PlaceDetails | null
  isSample: boolean
  onClear: () => void
}

const SENTIMENTS: Array<{ name: Sentiment; color: string }> = [
  { name: 'Positive', color: 'bg-praise' },
  { name: 'Neutral', color: 'bg-neutral-mark' },
  { name: 'Negative', color: 'bg-complaint' },
]

// One reviewer's remark is not a conclusion about the place.
const recurring = (items: Keyword[] = []) => (
  items.filter((item) => item.value > 1).slice(0, 2).map((item) => item.text)
)

/** "Kopi enak dan pelayanan ramah, tapi ada yang bilang pelayanan lambat." */
function headline(praise: string[], complaints: string[], isNegative: boolean, t: Text): Sentence {
  const groups = [
    { tone: 'positive' as const, items: praise },
    { tone: 'negative' as const, items: complaints },
  ].filter((group) => group.items.length > 0)
  if (isNegative) groups.reverse()

  const sentence: Sentence = groups.flatMap(({ tone, items }, group) => (
    items.flatMap((text, index) => [
      ...(index > 0 ? [` ${t.summary.and} `] : group > 0 ? [`, ${t.summary.but} `] : []),
      { text: group + index === 0 ? text.charAt(0).toUpperCase() + text.slice(1) : text, tone },
    ])
  ))
  return sentence.length > 0 ? [...sentence, '.'] : []
}

export function ResultSummary({ resultData, place, isSample, onClear }: ResultSummaryProps) {
  const { t, language } = useText()
  const [copied, setCopied] = useState(false)
  const { meta, stats, anomalies, keyword_groups: groups } = resultData
  const venue = isSample ? t.sample.venue : place?.display_name || t.summary.fallbackVenue

  const { percent, average } = useMemo(() => {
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
    }
  }, [meta.analyzed_count, resultData.reviews, stats])

  const difference = percent.Positive - percent.Negative
  const verdict = t.summary.verdict[
    percent.Neutral > Math.max(percent.Positive, percent.Negative) ? 'neutral'
      : difference >= 30 ? 'positive'
      : difference <= -30 ? 'negative'
      : 'mixed'
  ]
  const sentence = headline(recurring(groups?.positive), recurring(groups?.negative), difference < 0, t)
  const details = [
    // Without recurring phrases the verdict is already the headline.
    sentence.length > 0 ? `${verdict}.` : '',
    average === null ? '' : t.summary.rating(formatDecimal(average, language)),
    anomalies.length > 0 ? t.summary.conflicts(anomalies.length) : '',
  ].filter(Boolean)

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
      sentence.map((part) => (typeof part === 'string' ? part : part.text)).join('') || `${verdict}.`,
      SENTIMENTS.map(({ name }) => `${t.sentiment[name]} ${percent[name]}%`).join(', '),
      ...details,
    ]
    try {
      await navigator.clipboard.writeText(lines.join('\n'))
      setCopied(true)
      setTimeout(() => setCopied(false), 2000)
    } catch {
      // The browser refused clipboard access; the button keeps its label.
    }
  }

  return (
    <section aria-labelledby="summary-title">
      <p className="mb-3 text-lg text-muted">{t.summary.source(meta.analyzed_count, venue)}</p>
      <h1 id="summary-title" className="headline max-w-[14em]">
        {sentence.length > 0 ? <Marked sentence={sentence} /> : verdict}
      </h1>

      <div className="mt-10" role="group" aria-label={t.summary.split}>
        <div className="flex h-7 w-full gap-1" aria-hidden="true">
          {SENTIMENTS.filter(({ name }) => stats[name] > 0).map(({ name, color }) => (
            <div key={name} className={`rounded ${color}`} style={{ flexGrow: stats[name] }} />
          ))}
        </div>
        <ul className="mt-3 flex flex-wrap gap-x-6 gap-y-1 text-lg">
          {SENTIMENTS.map(({ name, color }) => (
            <li key={name} className="flex items-center gap-2">
              <span className={`h-4 w-4 rounded ${color}`} aria-hidden="true" />
              <span>{t.sentiment[name]} <strong>{percent[name]}%</strong></span>
            </li>
          ))}
        </ul>
      </div>
      <p className="mt-4 max-w-3xl text-lg leading-relaxed">{details.join(' ')}</p>

      <div className="mt-6 flex flex-wrap gap-2">
        <button type="button" onClick={copySummary} className="btn">
          {copied ? <Check className="h-4 w-4" /> : <Copy className="h-4 w-4" />}
          {copied ? t.summary.copied : t.summary.copy}
        </button>
        <button type="button" onClick={exportCsv} className="btn">
          <Download className="h-4 w-4" /> {t.summary.export}
        </button>
        <button type="button" onClick={onClear} title={t.summary.clearHint} className="btn">
          <Trash2 className="h-4 w-4" /> {t.summary.clear}
        </button>
      </div>
      <p className="mt-4 break-words text-sm text-muted">
        {t.summary.model} {meta.model_id}
        {meta.translated_review_count ? `. ${t.summary.translated(meta.translated_review_count)}.` : ''}
      </p>
    </section>
  )
}
