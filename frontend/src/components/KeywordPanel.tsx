import type { ReactNode } from 'react'
import { Filter, ThumbsDown, ThumbsUp } from 'lucide-react'
import { useText } from '../i18n'
import { cn } from '../lib/utils'
import type { Keyword, ResultData } from '../types'

type Selection = {
  selectedKeyword: string | null
  onSelectKeyword: (keyword: string | null) => void
}

const PRAISE = 'text-emerald-800 dark:text-emerald-300 bg-emerald-50 dark:bg-emerald-950/40 border-emerald-200 dark:border-emerald-800/40'
const COMPLAINT = 'text-rose-800 dark:text-rose-300 bg-rose-50 dark:bg-rose-950/40 border-rose-200 dark:border-rose-800/40'
const TOPIC = 'text-slate-700 dark:text-slate-300 bg-slate-100 dark:bg-slate-800 border-transparent'

export function KeywordPanel({ resultData, ...selection }: Selection & { resultData: ResultData }) {
  const { t } = useText()
  const { keywords, keyword_groups: groups } = resultData
  const { selectedKeyword, onSelectKeyword } = selection

  return (
    <section
      aria-labelledby="keywords-title"
      className="bg-white/90 dark:bg-slate-900/90 backdrop-blur-xl p-6 sm:p-8 rounded-3xl border border-slate-200/80 dark:border-slate-800 shadow-elevated dark:shadow-elevated-dark"
    >
      <div className="flex flex-wrap items-start justify-between gap-2">
        <div>
          <h2 id="keywords-title" className="text-xl sm:text-2xl font-extrabold text-slate-900 dark:text-white tracking-tight">
            {t.keywords.title}
          </h2>
          <p className="mt-0.5 text-sm text-slate-600 dark:text-slate-400">{t.keywords.hint}</p>
        </div>
        {selectedKeyword && (
          <button
            type="button"
            onClick={() => onSelectKeyword(null)}
            className="min-h-11 lg:min-h-9 inline-flex items-center gap-1.5 text-sm font-semibold text-blue-700 dark:text-blue-400 hover:underline"
          >
            <Filter className="w-3.5 h-3.5" /> {t.keywords.clearFilter(selectedKeyword)}
          </button>
        )}
      </div>

      {groups && (
        <div className="mt-6 grid grid-cols-1 md:grid-cols-2 gap-x-10 gap-y-6">
          <KeywordList
            title={t.keywords.praise}
            icon={<ThumbsUp className="w-4 h-4 text-emerald-700 dark:text-emerald-400" />}
            items={groups.positive}
            color={PRAISE}
            {...selection}
          />
          <KeywordList
            title={t.keywords.complaints}
            icon={<ThumbsDown className="w-4 h-4 text-rose-700 dark:text-rose-400" />}
            items={groups.negative}
            color={COMPLAINT}
            {...selection}
          />
        </div>
      )}

      <div className="mt-6 border-t border-slate-200 dark:border-slate-800 pt-5">
        <KeywordList title={t.keywords.topics} items={keywords} color={TOPIC} {...selection} />
      </div>
    </section>
  )
}

function KeywordList({ title, icon, items, color, selectedKeyword, onSelectKeyword }: Selection & {
  title: string
  icon?: ReactNode
  items: Keyword[]
  color: string
}) {
  const { t } = useText()
  return (
    <div>
      <h3 className="mb-3 flex items-center gap-2 text-sm font-bold text-slate-800 dark:text-slate-200">
        {icon} {title}
      </h3>
      {items.length === 0 ? (
        <p className="text-sm text-slate-600 dark:text-slate-400">{t.keywords.none}</p>
      ) : (
        <ul className="flex flex-wrap gap-2">
          {items.map((item) => {
            const isSelected = selectedKeyword === item.text
            return (
              <li key={item.text}>
                <button
                  type="button"
                  aria-pressed={isSelected}
                  onClick={() => onSelectKeyword(isSelected ? null : item.text)}
                  className={cn(
                    'inline-flex items-center gap-2 min-h-11 lg:min-h-9 px-3 py-1.5 rounded-xl border text-sm font-medium transition-colors hover:border-current',
                    color,
                    isSelected && 'bg-blue-600 dark:bg-blue-600 text-white dark:text-white border-blue-600 dark:border-blue-600',
                  )}
                >
                  {item.text} <span className="text-xs font-bold">{item.value}</span>
                </button>
              </li>
            )
          })}
        </ul>
      )}
    </div>
  )
}
