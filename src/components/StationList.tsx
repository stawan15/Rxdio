import { useState } from 'react'
import { cn } from '../lib/cn'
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
  stations: RadioStation[]
  status: 'loading' | 'ready' | 'error'
  onRetry: () => void
  theme: ThemeMode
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

const FILTER_MIN = 8
const SKELETON_KEYS = ['a', 'b', 'c', 'd', 'e', 'f', 'g']

export function StationList(props: Props) {
  const { country, stations, status, onRetry, theme, currentId, playerState, onPlay, favorites, favoriteIds, onToggleFavorite, recents, playlists, signedIn, onRequestSignIn, onManagePlaylists, onTabChange } = props
  const [requestedTab, setTab] = useState('all')
  const [filter, setFilter] = useState('')

  // counts make what's inside each tab visible without opening it
  const tabs = [
    { id: 'all', label: 'Stations', count: 0 },
    { id: 'favs', label: 'Saved', count: favorites.length },
    { id: 'recent', label: 'Recent', count: recents.length },
    ...playlists.map(p => ({ id: p.id, label: p.name, count: p.stations.length })),
  ]
  const tab = tabs.some(t => t.id === requestedTab) ? requestedTab : 'all'

  const source = tab === 'all' ? stations : tab === 'favs' ? favorites : tab === 'recent' ? recents : (playlists.find(p => p.id === tab)?.stations ?? [])
  const query = filter.trim().toLowerCase()
  const visible = query ? source.filter(s => `${s.name} ${s.tags}`.toLowerCase().includes(query)) : source
  const loading = tab === 'all' && status === 'loading'

  const emptyMessage = () => {
    if (tab === 'all') return status === 'error' ? null : 'No stations found for this country.'
    if (query) return 'No matches.'
    if (tab === 'favs') return signedIn ? 'Tap the heart on a station to save it here.' : null
    if (tab === 'recent') return 'Stations you play will show up here.'
    return 'This playlist is empty. Use the + button in the player to add stations.'
  }

  return (
    <div className="flex h-full min-h-0 flex-col">
      <div className="flex shrink-0 items-baseline justify-between gap-3 px-4 pb-2 md:px-5 md:pt-4">
        <h1 className="flex min-w-0 items-center gap-2.5 font-serif text-[1.3rem] font-semibold tracking-tight">
          <CountryTag code={country.code} className="text-foreground" />
          <span className="truncate">{country.name}</span>
        </h1>
        <span className="shrink-0 font-mono text-[0.62rem] font-medium uppercase tabular-nums tracking-[0.16em] text-foreground-muted">
          {loading ? 'Loading…' : `${visible.length} ${visible.length === 1 ? 'station' : 'stations'}`}
        </span>
      </div>

      <div className="scrollbar-hide flex shrink-0 items-center gap-1.5 overflow-x-auto px-4 pb-3 md:px-5" role="tablist">
        {tabs.map(t => (
          <button
            key={t.id}
            type="button"
            role="tab"
            aria-selected={tab === t.id}
            onClick={() => { setTab(t.id); setFilter(''); onTabChange?.() }}
            className={cn(
              'h-9 max-w-40 shrink-0 cursor-pointer truncate rounded-md border px-3 font-mono text-[0.65rem] font-semibold uppercase tracking-[0.12em] transition-colors active:translate-y-px',
              tab === t.id ? 'border-transparent bg-accent text-accent-fg' : 'border-border bg-surface-raised text-foreground-muted hover:border-foreground-muted hover:text-foreground',
            )}
          >
            {t.label}
            {t.count > 0 && <span className="ml-1.5 tabular-nums opacity-70">{t.count}</span>}
          </button>
        ))}
        {signedIn && (
          <button
            type="button"
            onClick={onManagePlaylists}
            aria-label="Playlists"
            title="Playlists"
            className="flex size-9 shrink-0 cursor-pointer items-center justify-center rounded-md border border-border bg-surface-raised text-foreground transition-colors hover:border-foreground-muted hover:bg-surface-muted active:translate-y-px"
          >
            <Icon name="plus" size={17} />
          </button>
        )}
      </div>

      {source.length >= FILTER_MIN && (
        <label className="mx-4 mb-2 flex h-10 shrink-0 items-center gap-2.5 rounded-lg border border-border bg-surface-muted px-3.5 transition-colors focus-within:border-accent md:mx-5">
          <Icon name="search" size={15} className="shrink-0 text-foreground-muted" />
          <input
            type="search"
            value={filter}
            onChange={e => setFilter(e.target.value)}
            placeholder="Filter by name or genre"
            aria-label="Filter stations"
            className="h-full min-w-0 flex-1 bg-transparent text-base outline-none placeholder:text-foreground-muted md:text-sm"
          />
        </label>
      )}

      <ul className="scrollbar-hide min-h-0 flex-1 overflow-y-auto overscroll-contain pb-4">
        {loading && SKELETON_KEYS.map(key => (
          <li key={key} className="flex items-center gap-3 px-4 py-3 md:px-5">
            <div className="size-11 animate-pulse rounded-lg border border-border bg-surface-raised" />
            <div className="flex-1 space-y-2">
              <div className="h-3 w-2/3 animate-pulse rounded-[3px] bg-surface-muted" />
              <div className="h-2.5 w-1/3 animate-pulse rounded-[3px] bg-surface-muted" />
            </div>
          </li>
        ))}

        {!loading && tab === 'all' && status === 'error' && (
          <li className="flex flex-col items-center gap-3 px-6 py-10 text-center text-sm text-foreground-muted">
            Couldn't reach the radio directory.
            <button type="button" onClick={onRetry} className="flex h-11 cursor-pointer items-center gap-2 rounded-lg bg-accent px-5 font-semibold text-accent-fg transition-opacity hover:opacity-90 active:translate-y-px">
              <Icon name="retry" size={16} /> Try again
            </button>
          </li>
        )}

        {!loading && tab === 'favs' && !signedIn && (
          <li className="flex flex-col items-center gap-3 px-6 py-10 text-center text-sm text-foreground-muted">
            Sign in to save your favorite stations.
            <button type="button" onClick={onRequestSignIn} className="h-11 cursor-pointer rounded-lg bg-accent px-5 font-semibold text-accent-fg transition-opacity hover:opacity-90 active:translate-y-px">
              Sign in
            </button>
          </li>
        )}

        {!loading && visible.length === 0 && emptyMessage() && (
          <li className="px-6 py-10 text-center text-sm text-foreground-muted">{emptyMessage()}</li>
        )}

        {!loading && visible.map(station => {
          const current = station.stationuuid === currentId
          const isFavorite = favoriteIds.has(station.stationuuid)
          const meta = [station.codec || 'LIVE', station.bitrate ? `${station.bitrate}k` : null, station.tags.split(',')[0]?.trim() || null].filter(Boolean).join(' · ')
          return (
            <li key={station.stationuuid} className={cn('flex items-center border-b border-border/60 pr-2 md:pr-3', current && 'bg-selected')}>
              <button
                type="button"
                onClick={() => onPlay(station, visible)}
                className="relative flex min-h-[62px] min-w-0 flex-1 cursor-pointer items-center gap-3 py-2 pl-4 text-left md:pl-5"
              >
                {current && <span aria-hidden="true" className="absolute inset-y-3 left-0 w-[3px] rounded-r-full bg-accent" />}
                <StationArt station={station} theme={theme} className="size-11" />
                <span className="min-w-0 flex-1">
                  <span className={cn('block truncate font-serif text-[0.98rem] font-semibold leading-tight tracking-tight', station.lastcheckok === 0 && 'text-foreground-muted line-through')}>{station.name}</span>
                  <span className="mt-0.5 block truncate font-mono text-[0.62rem] uppercase tracking-[0.1em] text-foreground-muted">{meta}</span>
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
                className={cn('flex size-11 shrink-0 cursor-pointer items-center justify-center rounded-full transition-[color,transform,background-color] hover:bg-surface-muted active:scale-90', isFavorite ? 'text-heart' : 'text-foreground-muted hover:text-foreground')}
              >
                <Icon name="heart" size={19} filled={isFavorite} />
              </button>
            </li>
          )
        })}
      </ul>
    </div>
  )
}
