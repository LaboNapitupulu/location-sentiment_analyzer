import { useState, useEffect, useRef } from 'react'
import { ChartNoAxesColumn, ExternalLink, ImageOff, MapPin, Navigation } from 'lucide-react'
import { motion } from 'framer-motion'
import { useText } from '../i18n'
import { serverText } from '../lib/serverMessages'

export type PlaceDetails = {
  place_id: string
  display_name: string
  formatted_address: string
  primary_type: string
  google_maps_uri?: string
  map_uri: string
  map_provider: string
  analysis_value: string
  photo_url: string | null
  provider: 'google' | 'openstreetmap'
  data_attribution: string
  latitude?: number | null
  longitude?: number | null
  photo_attributions: Array<{
    display_name: string
    uri: string
    license?: string
    license_uri?: string
  }>
}

function CreditLink({ label, uri }: { label: string; uri?: string }) {
  if (!uri || !/^https?:\/\//i.test(uri)) return <>{label}</>
  return (
    <a href={uri} target="_blank" rel="noreferrer" className="underline hover:text-blue-600 dark:hover:text-blue-400">
      {label}
    </a>
  )
}

type PlacePreviewProps = {
  place: PlaceDetails
  /** Leave out while an analysis runs or its results are on screen. */
  onAnalyze?: () => void
}

export function PlacePreview({ place, onAnalyze }: PlacePreviewProps) {
  const { t, language } = useText()
  const analyzeRef = useRef<HTMLButtonElement>(null)
  // Picking a suggestion removes the focused option, so focus moves to the next step.
  useEffect(() => analyzeRef.current?.focus(), [place.place_id])

  const [imageFailed, setImageFailed] = useState(false)
  useEffect(() => setImageFailed(false), [place.photo_url])
  const showPhoto = Boolean(place.photo_url) && !imageFailed

  const hasCoordinates =
    typeof place.latitude === 'number' &&
    Number.isFinite(place.latitude) &&
    typeof place.longitude === 'number' &&
    Number.isFinite(place.longitude)

  const mapPreviewUrl = hasCoordinates
    ? `https://www.openstreetmap.org/export/embed.html?${new URLSearchParams({
        bbox: [
          (place.longitude as number) - 0.004,
          (place.latitude as number) - 0.003,
          (place.longitude as number) + 0.004,
          (place.latitude as number) + 0.003,
        ].join(','),
        layer: 'mapnik',
        marker: `${place.latitude},${place.longitude}`,
      }).toString()}`
    : ''

  const photoCredit = showPhoto ? place.photo_attributions[0] : undefined
  const mapLink = place.map_uri || place.google_maps_uri

  return (
    <motion.div
      initial={{ opacity: 0, y: 15 }}
      animate={{ opacity: 1, y: 0 }}
      exit={{ opacity: 0, y: -10 }}
      transition={{ duration: 0.35 }}
      className="mt-6 w-full max-w-2xl mx-auto"
    >
      <article className="text-left bg-white/90 dark:bg-slate-900/90 backdrop-blur-xl rounded-2xl sm:rounded-3xl border border-slate-200/80 dark:border-slate-800 shadow-elevated dark:shadow-elevated-dark overflow-hidden">
        <div className="grid grid-cols-1 sm:grid-cols-[200px_1fr]">
          
          {/* Media preview section */}
          <div className="h-44 sm:h-full min-h-[11rem] bg-slate-100 dark:bg-slate-800/60 relative overflow-hidden">
            {showPhoto ? (
              <img
                src={place.photo_url ?? ''}
                alt={t.place.photo(place.display_name)}
                className="absolute inset-0 w-full h-full object-cover"
                onError={() => setImageFailed(true)}
              />
            ) : hasCoordinates ? (
              <div className="absolute inset-0 w-full h-full bg-blue-50/50 dark:bg-slate-800">
                <iframe
                  src={mapPreviewUrl}
                  title={t.place.map(place.display_name)}
                  className="absolute inset-0 w-full h-full border-0 opacity-80"
                  loading="lazy"
                  referrerPolicy="no-referrer"
                />
              </div>
            ) : (
              <div className="absolute inset-0 w-full h-full flex flex-col items-center justify-center text-slate-600 dark:text-slate-400">
                <ImageOff className="w-7 h-7 mb-1.5 opacity-60" />
                <span className="text-xs font-medium">{t.place.noPhoto}</span>
              </div>
            )}
          </div>

          {/* Place details section */}
          <div className="p-5 sm:p-6 flex flex-col justify-between">
            <div>
              <div className="flex items-start justify-between gap-3">
                <div className="min-w-0">
                  <h3 className="text-lg sm:text-xl font-bold text-slate-900 dark:text-white truncate tracking-tight">
                    {place.display_name}
                  </h3>
                  {place.primary_type && (
                    <span className="inline-block mt-1 text-xs font-semibold text-blue-700 dark:text-blue-300 bg-blue-50 dark:bg-blue-950/50 border border-blue-200/60 dark:border-blue-800/40 px-2 py-0.5 rounded-md uppercase tracking-wider">
                      {serverText(place.primary_type.replace(/_/g, ' '), language)}
                    </span>
                  )}
                </div>

                {mapLink && (
                  <a
                    href={mapLink}
                    target="_blank"
                    rel="noreferrer"
                    className="inline-flex h-11 w-11 -mt-2 -mr-2 items-center justify-center rounded-xl text-slate-500 dark:text-slate-400 hover:text-blue-600 dark:hover:text-blue-400 hover:bg-slate-100 dark:hover:bg-slate-800 transition-colors shrink-0"
                    title={t.place.open(place.map_provider || 'Maps')}
                    aria-label={t.place.open(place.map_provider || 'Maps')}
                  >
                    <ExternalLink className="w-4 h-4" />
                  </a>
                )}
              </div>

              <p className="text-xs sm:text-sm text-slate-600 dark:text-slate-400 mt-3 leading-relaxed flex items-start gap-1.5">
                <MapPin className="w-3.5 h-3.5 text-slate-400 shrink-0 mt-0.5" />
                <span>{place.formatted_address}</span>
              </p>

              {onAnalyze && (
                <button
                  ref={analyzeRef}
                  type="button"
                  onClick={onAnalyze}
                  className="mt-4 inline-flex min-h-11 w-full sm:w-auto items-center justify-center gap-2 rounded-full bg-[#1a73e8] px-5 py-2 text-sm font-semibold text-white transition-colors hover:bg-[#1557b0]"
                >
                  <ChartNoAxesColumn className="w-4 h-4" /> {t.place.analyze}
                </button>
              )}
            </div>

            {/* Coordinates and photo attribution */}
            <div className="mt-4 pt-3 border-t border-slate-100 dark:border-slate-800/80 flex flex-wrap items-center justify-between gap-2 text-xs text-slate-500 dark:text-slate-400">
              {hasCoordinates && (
                <span className="flex items-center gap-1 font-mono">
                  <Navigation className="w-3 h-3 text-slate-400" />
                  {(place.latitude as number).toFixed(4)}, {(place.longitude as number).toFixed(4)}
                </span>
              )}

              {place.data_attribution && <span>{place.data_attribution}</span>}

              {photoCredit && (
                <span className="break-words min-w-0">
                  {t.place.photoCredit} <CreditLink label={photoCredit.display_name} uri={photoCredit.uri} />
                  {photoCredit.license && (
                    <> · <CreditLink label={photoCredit.license} uri={photoCredit.license_uri} /></>
                  )}
                </span>
              )}
            </div>

          </div>
        </div>
      </article>
    </motion.div>
  )
}
