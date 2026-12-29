import { useState, useRef, useEffect } from 'react'
import type { FormEvent, KeyboardEvent } from 'react'
import { LoaderCircle, X } from 'lucide-react'
import { useText } from '../i18n'
import { cn } from '../lib/utils'

export type PlaceSuggestion = {
  place_id: string
  text: string
  main_text: string
  secondary_text: string
  latitude?: number
  longitude?: number
}

type SearchBarProps = {
  input: string
  setInput: (value: string) => void
  isLoading: boolean
  /** The current input can be analyzed as it is, without picking a suggestion. */
  isReady: boolean
  showPresets: boolean
  startAnalysis: (e?: FormEvent) => void
  cancelAnalysis: () => void
  suggestions: PlaceSuggestion[]
  suggestionsLoading: boolean
  suggestionsError: string
  suggestionsProvider: string
  selectSuggestion: (suggestion: PlaceSuggestion) => void
}

const DEMO_PRESETS = [
  { label: 'Grand Indonesia Mall', query: 'Grand Indonesia, Jakarta' },
  { label: 'Monas', query: 'Monumen Nasional, Jakarta' },
  { label: 'Kopi Kenangan Senayan', query: 'Kopi Kenangan Senayan City' },
  { label: 'Candi Borobudur', query: 'Candi Borobudur, Magelang' },
]

export function SearchBar({
  input,
  setInput,
  isLoading,
  isReady,
  showPresets,
  startAnalysis,
  cancelAnalysis,
  suggestions,
  suggestionsLoading,
  suggestionsError,
  suggestionsProvider,
  selectSuggestion,
}: SearchBarProps) {
  const { t } = useText()
  const [selectedIndex, setSelectedIndex] = useState<number>(-1)
  const [dismissed, setDismissed] = useState(false)
  const inputRef = useRef<HTMLInputElement>(null)
  const listRef = useRef<HTMLUListElement>(null)

  // New suggestions start without a highlight. Resetting during render instead of
  // in an effect keeps a key pressed right after they appear from being undone.
  const [shownSuggestions, setShownSuggestions] = useState(suggestions)
  if (shownSuggestions !== suggestions) {
    setShownSuggestions(suggestions)
    setSelectedIndex(-1)
    setDismissed(false)
  }

  useEffect(() => {
    listRef.current?.querySelector('[aria-selected="true"]')?.scrollIntoView?.({ block: 'nearest' })
  }, [selectedIndex])

  const isOpen = suggestions.length > 0 && !suggestionsLoading && !dismissed

  const handleKeyDown = (e: KeyboardEvent<HTMLInputElement>) => {
    if (suggestions.length === 0) return
    if (dismissed) {
      if (e.key === 'ArrowDown' || e.key === 'ArrowUp') {
        e.preventDefault()
        setDismissed(false)
      }
      return
    }

    if (e.key === 'ArrowDown') {
      e.preventDefault()
      setSelectedIndex((prev) => (prev < suggestions.length - 1 ? prev + 1 : 0))
    } else if (e.key === 'ArrowUp') {
      e.preventDefault()
      setSelectedIndex((prev) => (prev > 0 ? prev - 1 : suggestions.length - 1))
    } else if (e.key === 'Enter') {
      if (selectedIndex >= 0 && selectedIndex < suggestions.length) {
        e.preventDefault()
        selectSuggestion(suggestions[selectedIndex])
      }
    } else if (e.key === 'Escape') {
      setSelectedIndex(-1)
      setDismissed(true)
    }
  }

  const handleClear = () => {
    setInput('')
    setSelectedIndex(-1)
    inputRef.current?.focus()
  }

  return (
    <div className="relative z-20 w-full">
      <form onSubmit={startAnalysis} className="relative">
        <label htmlFor="location-input" className="sr-only">
          {t.search.label}
        </label>

        <div className="flex gap-2">
          <div className="relative min-w-0 flex-1">
            <input
              ref={inputRef}
              id="location-input"
              type="text"
              role="combobox"
              placeholder={t.search.placeholder}
              className={cn('field w-full disabled:opacity-60', input && 'pr-12')}
              value={input}
              onChange={(e) => setInput(e.target.value)}
              onKeyDown={handleKeyDown}
              disabled={isLoading}
              maxLength={2048}
              autoComplete="off"
              aria-autocomplete="list"
              aria-expanded={isOpen}
              aria-controls={isOpen ? 'place-suggestions' : undefined}
              aria-activedescendant={isOpen && selectedIndex >= 0 ? `place-suggestion-${selectedIndex}` : undefined}
            />
            {input.length > 0 && !isLoading && (
              <button
                type="button"
                onClick={handleClear}
                className="absolute right-0 top-0 inline-flex h-11 w-11 items-center justify-center rounded-full text-muted hover:text-ink"
                aria-label={t.search.clear}
              >
                <X className="h-4 w-4" />
              </button>
            )}
          </div>

          {isLoading ? (
            // Separate keys keep React from turning this button into the submit
            // button while its own click is still being handled.
            <button key="cancel" type="button" onClick={cancelAnalysis} className="btn">
              {t.search.cancel}
            </button>
          ) : (
            <button key="search" type="submit" disabled={!input.trim()} className="btn btn-primary px-6 disabled:opacity-60">
              {isReady ? t.search.analyze : t.search.search}
            </button>
          )}
        </div>

        {!isLoading && (suggestionsLoading || isOpen || suggestionsError) && (
          <div className="absolute inset-x-0 top-full z-50 mt-2 max-h-80 overflow-y-auto rounded-2xl border border-line bg-ground shadow-xl shadow-black/15">
            {suggestionsLoading && (
              <p className="flex items-center gap-2.5 px-5 py-4 text-muted">
                <LoaderCircle className="h-4 w-4 animate-spin" /> {t.search.searching}
              </p>
            )}

            {!suggestionsLoading && suggestionsError && <p className="px-5 py-4">{suggestionsError}</p>}

            {isOpen && (
              <ul ref={listRef} id="place-suggestions" role="listbox" aria-label={t.search.suggestions} className="py-2">
                {suggestions.map((suggestion, index) => {
                  const isSelected = selectedIndex === index
                  return (
                    <li key={suggestion.place_id} role="presentation">
                      <button
                        type="button"
                        role="option"
                        id={`place-suggestion-${index}`}
                        tabIndex={-1}
                        aria-selected={isSelected}
                        onClick={() => selectSuggestion(suggestion)}
                        onMouseEnter={() => setSelectedIndex(index)}
                        className={cn('w-full px-5 py-2.5 text-left', isSelected && 'bg-panel')}
                      >
                        <span className="block truncate font-semibold">{suggestion.main_text}</span>
                        {suggestion.secondary_text && (
                          <span className="block truncate text-base text-muted">{suggestion.secondary_text}</span>
                        )}
                      </button>
                    </li>
                  )
                })}
              </ul>
            )}

            {isOpen && suggestionsProvider === 'openstreetmap' && (
              <p className="px-5 pb-3 text-sm text-muted">© OpenStreetMap contributors · Search by Photon</p>
            )}
          </div>
        )}
      </form>

      <p role="status" className="sr-only">
        {isLoading ? '' : suggestionsError || (isOpen ? t.search.found(suggestions.length) : '')}
      </p>

      {showPresets && (
        <div className="mt-3 flex flex-wrap items-center gap-x-5">
          <span className="text-muted">{t.search.presets}</span>
          {DEMO_PRESETS.map((preset) => (
            <button
              key={preset.label}
              type="button"
              onClick={() => {
                setInput(preset.query)
                inputRef.current?.focus()
              }}
              className="min-h-11 underline decoration-line underline-offset-4 hover:decoration-accent"
            >
              {preset.label}
            </button>
          ))}
        </div>
      )}
    </div>
  )
}
