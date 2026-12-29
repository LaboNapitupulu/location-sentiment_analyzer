import { useState, useEffect, useRef } from 'react'
import { ExternalLink } from 'lucide-react'
import { useText } from '../i18n'
import { serverText } from '../lib/serverMessages'
import { cn } from '../lib/utils'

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
    <a href={uri} target="_blank" rel="noreferrer" className="underline hover:text-accent">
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

  const hasMedia = showPhoto || hasCoordinates
  const photoCredit = showPhoto ? place.photo_attributions[0] : undefined
  const mapLink = place.map_uri || place.google_maps_uri

  return (
    <article
      className={cn(
        'mt-8 grid max-w-3xl overflow-hidden rounded-2xl bg-panel',
        hasMedia && 'sm:grid-cols-[14rem_1fr]',
      )}
    >
      {hasMedia && (
        <div className="relative h-44 sm:h-full sm:min-h-[13rem]">
          {showPhoto ? (
            <img
              src={place.photo_url ?? ''}
              alt={t.place.photo(place.display_name)}
              className="absolute inset-0 h-full w-full object-cover"
              onError={() => setImageFailed(true)}
            />
          ) : (
            <iframe
              src={mapPreviewUrl}
              title={t.place.map(place.display_name)}
              className="absolute inset-0 h-full w-full border-0"
              loading="lazy"
              referrerPolicy="no-referrer"
            />
          )}
        </div>
      )}

      <div className="min-w-0 p-6">
        <h2 className="break-words text-2xl">{place.display_name}</h2>
        <p className="mt-1.5 leading-relaxed text-muted">
          {place.primary_type && `${serverText(place.primary_type.replace(/_/g, ' '), language)}. `}
          {place.formatted_address}
        </p>

        <div className="mt-4 flex flex-wrap items-center gap-x-5 gap-y-2">
          {onAnalyze && (
            <button ref={analyzeRef} type="button" onClick={onAnalyze} className="btn btn-primary px-6">
              {t.place.analyze}
            </button>
          )}
          {mapLink && (
            <a href={mapLink} target="_blank" rel="noreferrer" className="link">
              {t.place.open(place.map_provider || 'Maps')} <ExternalLink className="h-4 w-4" />
            </a>
          )}
        </div>

        {(place.data_attribution || photoCredit) && (
          <div className="mt-4 space-y-0.5 break-words text-sm text-muted">
            {place.data_attribution && <p>{place.data_attribution}</p>}
            {photoCredit && (
              <p>
                {t.place.photoCredit} <CreditLink label={photoCredit.display_name} uri={photoCredit.uri} />
                {photoCredit.license && (
                  <>, <CreditLink label={photoCredit.license} uri={photoCredit.license_uri} /></>
                )}
              </p>
            )}
          </div>
        )}
      </div>
    </article>
  )
}
