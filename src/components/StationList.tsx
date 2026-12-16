import { useMemo, useState } from 'react'
import { centroidOf } from '../lib/centroids'
import { cn } from '../lib/cn'
import { approxLocalTime, formatCoords, solarPhaseAt } from '../lib/sun'
import type { Playlist } from '../hooks/useLibrary'
import type { RadioStation } from '../services/radioApi'
import type { ThemeMode } from '../theme'
import type { PlayerState } from './AudioPlayer'
import { CountryTag } from './CountryTag'
import { EqBars } from './EqBars'
import { Icon } from './icons'
import { StationArt } from './StationArt'

type Props = {
  country: { code: string; name: string }
  theme: ThemeMode
  stations: RadioStation[]
  status: 'loading' | 'ready' | 'error'
  onRetry: () => void
  currentId?: string
  playerState: PlayerState
  onPlay: (station: RadioStation, queue: RadioStation[]) => void
  favorites: RadioStation[]
  favoriteIds: Set<string>
  onToggleFavorite: (station: RadioStation) => void
  recents: RadioStation[]
  playlists: Playlist[]
  signedIn: boolean
  onRequestSignIn: () => void
  onManagePlaylists: () => void
  /** Fired when a tab is tapped (lets the phone sheet expand). */
  onTabChange?: () => void
}

const FILTER_MIN = 6
const SKELETON_KEYS = ['a', 'b', 'c', 'd', 'e', 'f']

function extractTopTags(stations: RadioStation[], limit = 6): string[] {
  const counts = new Map<string, number>()
  for (const s of stations) {
    if (!s.tags) continue
    const seen = new Set<string>()
    for (const raw of s.tags.split(',')) {
      const tag = raw.trim().toLowerCase()
      if (!tag || tag.length < 3 || tag.length > 16 || seen.has(tag)) continue
      seen.add(tag)
      counts.set(tag, (counts.get(tag) ?? 0) + 1)
    }
  }
  return [...counts.entries()]
    .filter(([, n]) => n >= 2)
    .sort((a, b) => b[1] - a[1])
    .slice(0, limit)
    .map(([tag]) => tag)
}

export function StationList(props: Props) {
  const { country, theme, stations, status, onRetry, currentId, playerState, onPlay, favorites, favoriteIds, onToggleFavorite, recents, playlists, signedIn, onRequestSignIn, onManagePlaylists, onTabChange } = props
  const [requestedTab, setTab] = useState('all')
  const [filter, setFilter] = useState('')
  const [selectedTag, setSelectedTag] = useState<string | null>(null)
  const [tagCountry, setTagCountry] = useState(country.code)

  if (tagCountry !== country.code) {
    setTagCountry(country.code)
    setSelectedTag(null)
    setFilter('')
  }

  const tabs = [
    { id: 'all', label: 'Stations', count: stations.length },
    { id: 'favs', label: 'Saved', count: favorites.length },
    { id: 'recent', label: 'Recent', count: recents.length },
    ...playlists.map(p => ({ id: p.id, label: p.name, count: p.stations.length })),
  ]
  const tab = tabs.some(t => t.id === requestedTab) ? requestedTab : 'all'

  const source = tab === 'all' ? stations : tab === 'favs' ? favorites : tab === 'recent' ? recents : (playlists.find(p => p.id === tab)?.stations ?? [])
  const topTags = useMemo(() => (tab === 'all' ? extractTopTags(stations) : []), [tab, stations])
  const activeTag = selectedTag && topTags.includes(selectedTag) ? selectedTag : null

  const query = filter.trim().toLowerCase()
  const visible = useMemo(() => {
    return source.filter(s => {
      if (activeTag) {
        const parts = s.tags.toLowerCase().split(',').map(x => x.trim())
        if (!parts.includes(activeTag)) return false
      }
      if (query && !`${s.name} ${s.tags}`.toLowerCase().includes(query)) return false
      return true
    })
  }, [source, activeTag, query])

  const loading = tab === 'all' && status === 'loading'
  const centroid = centroidOf(country.code)
  const solarPhase = centroid ? solarPhaseAt(centroid) : null
  const localTime = centroid ? approxLocalTime(centroid[1]) : null
  const coords = centroid ? formatCoords(centroid) : null

  const emptyMessage = () => {
    if (tab === 'all') {
      if (status === 'error') return null
      if (query || activeTag) return 'No stations match that filter.'
      return 'No stations found for this country.'
    }
    if (query) return 'No matches.'
    if (tab === 'favs') return signedIn ? 'Tap the heart on a station to save it here.' : null
    if (tab === 'recent') return 'Stations you play will show up here.'
    return 'This playlist is empty. Use the + button in the player to add stations.'
  }

  return (
    <div className="flex h-full min-h-0 flex-col">
      {/* Editorial Country Masthead */}
      <div className="shrink-0 border-b border-border px-5 pb-4 pt-3 md:pt-5">
        <div className="flex flex-wrap items-center gap-2 font-mono text-[0.56rem] font-medium uppercase tracking-[0.16em] text-foreground-muted">
          <CountryTag code={country.code} />
          {solarPhase && localTime && (
            <span className="inline-flex items-center gap-1 rounded-[2px] border border-border bg-surface-muted px-1.5 py-0.5 text-foreground">
              <Icon name={solarPhase === 'day' ? 'sun' : solarPhase === 'twilight' ? 'twilight' : 'moon'} size={10} className="text-accent" />
              <span>{localTime}</span>
              <span className="text-foreground-muted">{solarPhase}</span>
            </span>
          )}
          {coords && <span className="ml-auto hidden tabular-nums sm:inline">{coords}</span>}
        </div>

        <div className="mt-2.5 flex items-baseline justify-between gap-3">
          <h1 className="min-w-0 truncate font-serif text-[1.9rem] font-semibold leading-[1.02] tracking-[-0.02em] text-foreground md:text-[2.15rem]">
            {country.name}
          </h1>
          <span className="shrink-0 font-mono text-[0.58rem] font-semibold uppercase tracking-[0.14em] text-foreground-muted tabular-nums">
            {loading ? 'TUNING' : status === 'error' ? 'OFFLINE' : `${visible.length} CH`}
          </span>
        </div>
      </div>

      {/* Precision Tab Bar */}
      <div className="flex shrink-0 items-center border-b border-border pr-2">
        <div className="scrollbar-hide flex min-w-0 flex-1 items-center gap-5 overflow-x-auto px-5" role="tablist">
          {tabs.map(t => (
            <button
              key={t.id}
              type="button"
              role="tab"
              aria-selected={tab === t.id}
              onClick={() => { setTab(t.id); setFilter(''); setSelectedTag(null); onTabChange?.() }}
              className={cn(
                'relative flex h-11 shrink-0 cursor-pointer items-center gap-1.5 font-mono text-[0.61rem] font-semibold uppercase tracking-[0.14em] transition-colors',
                tab === t.id ? 'text-foreground' : 'text-foreground-muted hover:text-foreground',
              )}
            >
              {t.label}
              {t.count > 0 && (
                <span className={cn('rounded-[2px] px-1 py-0.5 text-[0.52rem] leading-none tabular-nums', tab === t.id ? 'bg-selected text-accent' : 'bg-surface-muted text-foreground-muted')}>
                  {t.count}
                </span>
              )}
              {tab === t.id && <span aria-hidden="true" className="absolute inset-x-0 bottom-[-1px] h-[2px] bg-accent" />}
            </button>
          ))}
        </div>
        {signedIn && (
          <button
            type="button"
            onClick={onManagePlaylists}
            aria-label="Playlists"
            title="Manage playlists"
            className="ml-1 flex size-9 shrink-0 cursor-pointer items-center justify-center rounded-[2px] text-foreground-muted transition-colors hover:bg-surface-muted hover:text-foreground"
          >
            <Icon name="plus" size={15} />
          </button>
        )}
      </div>

      {/* Recessed Filter Input & Crisp Architectural Genre Tags */}
      {source.length >= FILTER_MIN && (
        <div className="shrink-0 space-y-2 border-b border-border px-5 py-3">
          <label className="flex h-9 items-center gap-2.5 rounded-[2px] border border-border bg-surface-raised px-3 transition-colors focus-within:border-accent">
            <Icon name="search" size={13} className="shrink-0 text-foreground-muted" />
            <input
              type="search"
              value={filter}
              onChange={e => setFilter(e.target.value)}
              placeholder="Filter stations or genres…"
              aria-label="Filter stations"
              className="h-full min-w-0 flex-1 bg-transparent text-base outline-none placeholder:text-foreground-muted/70 md:text-[0.82rem]"
            />
          </label>
          {topTags.length > 0 && (
            <div className="scrollbar-hide mask-fade-r flex items-center gap-1 overflow-x-auto pr-6">
              <button
                type="button"
                onClick={() => setSelectedTag(null)}
                className={cn(
                  'h-6 shrink-0 cursor-pointer rounded-[2px] px-2 font-mono text-[0.55rem] font-semibold uppercase tracking-[0.12em] transition-colors',
                  activeTag === null
                    ? 'bg-foreground text-surface'
                    : 'border border-border bg-surface-raised text-foreground-muted hover:text-foreground',
                )}
              >
                All
              </button>
              {topTags.map(tag => (
                <button
                  key={tag}
                  type="button"
                  onClick={() => setSelectedTag(prev => (prev === tag ? null : tag))}
                  className={cn(
                    'h-6 shrink-0 cursor-pointer rounded-[2px] px-2 font-mono text-[0.55rem] font-semibold uppercase tracking-[0.12em] transition-colors',
                    activeTag === tag
                      ? 'bg-accent text-accent-fg'
                      : 'border border-border bg-surface-raised text-foreground-muted hover:border-foreground-muted hover:text-foreground',
                  )}
                >
                  {tag}
                </button>
              ))}
            </div>
          )}
        </div>
      )}

      {/* Swiss Editorial Station Ledger */}
      <ul className="scrollbar-hide min-h-0 flex-1 divide-y divide-border/70 overflow-y-auto overscroll-contain pb-4">
        {loading && SKELETON_KEYS.map(key => (
          <li key={key} className="flex items-center gap-3 px-5 py-3">
            <div className="size-10 shrink-0 animate-pulse rounded-[2px] bg-surface-muted" />
            <div className="flex-1 space-y-2">
              <div className="h-3 w-2/3 animate-pulse rounded-[2px] bg-surface-muted" />
              <div className="h-2.5 w-1/3 animate-pulse rounded-[2px] bg-surface-muted" />
            </div>
          </li>
        ))}

        {!loading && tab === 'all' && status === 'error' && (
          <li className="flex flex-col items-center gap-3 px-6 py-12 text-center text-sm text-foreground-muted">
            Couldn't reach the radio directory.
            <button type="button" onClick={onRetry} className="flex h-10 cursor-pointer items-center gap-2 rounded-[2px] bg-foreground px-4 font-mono text-[0.66rem] font-semibold uppercase tracking-[0.14em] text-surface transition-colors hover:bg-accent hover:text-accent-fg active:translate-y-px">
              <Icon name="retry" size={14} /> Try again
            </button>
          </li>
        )}

        {!loading && tab === 'favs' && !signedIn && (
          <li className="flex flex-col items-center gap-3 px-6 py-12 text-center text-sm text-foreground-muted">
            Sign in to save your favorite stations across devices.
            <button type="button" onClick={onRequestSignIn} className="h-10 cursor-pointer rounded-[2px] bg-foreground px-5 font-mono text-[0.66rem] font-semibold uppercase tracking-[0.14em] text-surface transition-colors hover:bg-accent hover:text-accent-fg active:translate-y-px">
              Sign in
            </button>
          </li>
        )}

        {!loading && visible.length === 0 && emptyMessage() && (
          <li className="px-6 py-12 text-center text-sm text-foreground-muted">{emptyMessage()}</li>
        )}

        {!loading && visible.map(station => {
          const current = station.stationuuid === currentId
          const isFavorite = favoriteIds.has(station.stationuuid)
          const firstTag = station.tags.split(',')[0]?.trim() || null
          const meta = [station.codec || 'LIVE', station.bitrate ? `${station.bitrate}k` : null, firstTag].filter(Boolean).join(' · ')
          return (
            <li
              key={station.stationuuid}
              className={cn(
                'group relative flex items-center transition-colors',
                current ? 'bg-selected' : 'hover:bg-surface-raised',
              )}
            >
              {current && <span aria-hidden="true" className="absolute inset-y-0 left-0 w-[3px] bg-accent" />}
              <button
                type="button"
                onClick={() => onPlay(station, visible)}
                className="flex min-h-[60px] min-w-0 flex-1 cursor-pointer items-center gap-3 py-2.5 pl-5 pr-1.5 text-left"
              >
                <StationArt
                  station={station}
                  theme={theme}
                  mono={!current}
                  className={cn(
                    'size-10 [&_img]:transition-[filter] group-hover:[&_img]:grayscale-0',
                    current && 'border-accent',
                  )}
                />
                <span className="min-w-0 flex-1">
                  <span className={cn('block truncate font-sans text-[0.88rem] font-semibold leading-tight', current ? 'text-foreground' : 'text-foreground/95', station.lastcheckok === 0 && 'text-foreground-muted line-through')}>
                    {station.name}
                  </span>
                  <span className="mt-1 flex items-center gap-1.5 truncate font-mono text-[0.56rem] uppercase tracking-[0.11em] text-foreground-muted">
                    {current && playerState === 'playing' && <span className="font-semibold text-accent">ON AIR ·</span>}
                    <span className="truncate">{meta}</span>
                  </span>
                </span>
                {current && (playerState === 'connecting'
                  ? <span role="status" aria-label="Connecting" className="mr-1 size-4 shrink-0 animate-spin rounded-full border-2 border-accent border-t-transparent" />
                  : <EqBars playing={playerState === 'playing'} className="mr-1" />)}
              </button>
              <button
                type="button"
                onClick={() => (signedIn ? onToggleFavorite(station) : onRequestSignIn())}
                aria-label={isFavorite ? `Remove ${station.name} from saved` : `Save ${station.name}`}
                aria-pressed={isFavorite}
                className={cn(
                  'mr-2 flex size-11 shrink-0 cursor-pointer items-center justify-center rounded-[2px] transition-colors hover:bg-surface-muted',
                  isFavorite ? 'text-heart' : 'text-foreground-muted/70 hover:text-foreground',
                )}
              >
                <Icon name="heart" size={16} filled={isFavorite} />
              </button>
            </li>
          )
        })}
      </ul>
    </div>
  )
}
