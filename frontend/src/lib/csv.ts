import type { Review } from '../components/ReviewCard'

const HEADERS = [
  'Review ID', 'Author', 'Rating', 'Sentiment', 'Confidence', 'Date', 'Original Text', 'English Translation',
]

// Spreadsheets run cells that start with these characters as formulas. Review
// text comes from strangers, so an apostrophe marks such cells as plain text.
function cell(value = ''): string {
  const safe = /^[=+\-@\t\r]/.test(value) ? `'${value}` : value
  return `"${safe.replace(/"/g, '""')}"`
}

export function reviewsToCsv(reviews: Review[]): string {
  const rows = reviews.map((review) => [
    cell(review.review_id),
    cell(review.author || 'Anonymous'),
    review.rating ?? '',
    review.sentiment,
    `${(review.confidence * 100).toFixed(1)}%`,
    cell(review.date),
    cell(review.text),
    cell(review.translation_en),
  ].join(','))
  // Excel needs the byte order mark to read the file as UTF-8.
  return `\uFEFF${[HEADERS.join(','), ...rows].join('\r\n')}`
}
