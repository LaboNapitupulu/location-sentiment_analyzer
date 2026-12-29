export type Sentiment = 'Positive' | 'Negative' | 'Neutral'

export type Tone = 'positive' | 'negative' | 'neutral'

/** Position of a phrase in the review text. */
export type Highlight = { start: number; end: number; sentiment: 'positive' | 'negative' }

export type Review = {
  review_id?: string
  text: string
  rating: number | null
  sentiment: Sentiment
  confidence: number
  author?: string
  date?: string
  translation_en?: string
  highlights?: Highlight[]
}

export type Stats = Record<Sentiment, number>

export type Keyword = { text: string; value: number; review_ids: string[] }

export type ResultData = {
  status: 'Complete'
  stats: Stats
  reviews: Review[]
  anomalies: Review[]
  keywords: Keyword[]
  keyword_groups?: {
    positive: Keyword[]
    negative: Keyword[]
  }
  meta: {
    analyzed_count: number
    requested_count: number
    model_id: string
    translation_model_id?: string
    translated_review_count?: number
    multilingual_fallback_count?: number
    source: string
    stateless: boolean
  }
}
