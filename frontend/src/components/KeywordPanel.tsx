import { useText } from '../i18n'
import { cn } from '../lib/utils'
import type { Keyword, ResultData, Tone } from '../types'
import { Mark } from './Highlight'

type Selection = {
  selectedKeyword: string | null
  onSelectKeyword: (keyword: string | null) => void
}

export function KeywordPanel({ resultData, ...selection }: Selection & { resultData: ResultData }) {
  const { t } = useText()
  const { keywords, keyword_groups: groups } = resultData
  const { selectedKeyword, onSelectKeyword } = selection

  return (
    <section aria-labelledby="keywords-title">
      <h2 id="keywords-title" className="text-3xl">{t.keywords.title}</h2>
      <div className="flex flex-wrap items-center gap-x-4 text-muted">
        <p className="py-2">{t.keywords.hint}</p>
        {selectedKeyword && (
          <button type="button" onClick={() => onSelectKeyword(null)} className="link">
            {t.keywords.clearFilter(selectedKeyword)}
          </button>
        )}
      </div>

      <div className="mt-4 grid grid-cols-1 gap-x-14 gap-y-7 md:grid-cols-2">
        {groups && (
          <>
            <KeywordList title={t.keywords.praise} items={groups.positive} tone="positive" {...selection} />
            <KeywordList title={t.keywords.complaints} items={groups.negative} tone="negative" {...selection} />
          </>
        )}
        <div className="md:col-span-2">
          <KeywordList title={t.keywords.topics} items={keywords} tone="neutral" {...selection} />
        </div>
      </div>
    </section>
  )
}

function KeywordList({ title, items, tone, selectedKeyword, onSelectKeyword }: Selection & {
  title: string
  items: Keyword[]
  tone: Tone
}) {
  const { t } = useText()
  return (
    <div>
      <h3 className="mb-1 font-sans text-lg tracking-normal">{title}</h3>
      {items.length === 0 ? (
        <p className="text-muted">{t.keywords.none}</p>
      ) : (
        <ul className="-mx-1.5 flex flex-wrap gap-x-1">
          {items.map((item) => {
            const isSelected = selectedKeyword === item.text
            return (
              <li key={item.text}>
                <button
                  type="button"
                  aria-pressed={isSelected}
                  onClick={() => onSelectKeyword(isSelected ? null : item.text)}
                  className={cn(
                    'group min-h-11 rounded-lg px-1.5 text-lg',
                    isSelected && 'bg-accent text-on-accent',
                  )}
                >
                  <Mark tone={tone} className="group-hover:underline underline-offset-4">{item.text}</Mark>{' '}
                  <span className={cn('ml-1', !isSelected && 'text-muted')}>{item.value}</span>
                </button>
              </li>
            )
          })}
        </ul>
      )}
    </div>
  )
}
