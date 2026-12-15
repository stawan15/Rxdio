import { useState } from 'react'
import { cn } from '../lib/cn'
import type { Playlist } from '../hooks/useLibrary'
import type { RadioStation } from '../services/radioApi'
import type { PlayerState } from './AudioPlayer'
import { CountryTag } from './CountryTag'
import { EqBars } from './EqBars'
import { Icon } from './icons'

type Props = {
  country: { code: string; name: string }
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

const FILTER_MIN = 8
const SKELETON_KEYS = ['a', 'b', 'c', 'd', 'e', 'f', 'g']

export function StationList(props: Props) {
  const { country, stations, status, onRetry, currentId, playerState, onPlay, favorites, favoriteIds, onToggleFavorite, recents, playlists, signedIn, onRequestSignIn, onManagePlaylists, onTabChange } = props
  const [requestedTab, setTab] = useState('all')
  const [filter, setFilter] = useState('')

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
      <div className="shrink-0 px-5 pb-4 pt-4 md:px-8 md:pt-7">
        <h1 className="truncate font-serif text-[2.1rem] font-semibold leading-[0.92] tracking-tight md:text-[2.7rem]">{country.name}</h1>
        <div className="mt-2.5 flex items-center gap-2 font-mono text-[0.6rem] font-medium uppercase tracking-[0.16em] text-foreground-muted">
          <CountryTag code={country.code} />
          <span>
            {loading ? 'Tuning…' : status === 'error' ? 'No signal' : `${visible.length} ${visible.length === 1 ? 'station' : 'stations'}`}
          </span>
        </div>
      </div>

      <div className="flex shrink-0 items-center border-b border-border pr-2 md:pr-4">
        <div className="scrollbar-hide flex min-w-0 flex-1 items-center gap-6 overflow-x-auto px-5 md:px-8" role="tablist">
          {tabs.map(t => (
            <button
              key={t.id}
              type="button"
              role="tab"
              aria-selected={tab === t.id}
              onClick={() => { setTab(t.id); setFilter(''); onTabChange?.() }}
              className={cn(
                'relative flex h-11 shrink-0 cursor-pointer items-center gap-1.5 font-mono text-[0.63rem] font-semibold uppercase tracking-[0.14em] transition-colors',
                tab === t.id ? 'text-foreground' : 'text-foreground-muted hover:text-foreground',
              )}
            >
              {t.label}
              {t.count > 0 && <span className={cn('text-[0.55rem] tabular-nums', tab === t.id ? 'text-accent' : 'opacity-70')}>{t.count}</span>}
              {tab === t.id && <span aria-hidden="true" className="absolute inset-x-0 bottom-[-1px] h-[2px] bg-accent" />}
            </button>
          ))}
        </div>
        {signedIn && (
          <button
            type="button"
            onClick={onManagePlaylists}
            aria-label="Playlists"
            title="Playlists"
            className="ml-2 flex size-11 shrink-0 cursor-pointer items-center justify-center rounded-full text-foreground-muted transition-colors hover:bg-surface-muted hover:text-foreground"
          >
            <Icon name="plus" size={17} />
          </button>
        )}
      </div>

      {source.length >= FILTER_MIN && (
        <label className="mx-5 mb-1 mt-3 flex h-9 shrink-0 items-center gap-2.5 border-b border-border transition-colors focus-within:border-accent md:mx-8">
          <Icon name="search" size={14} className="shrink-0 text-foreground-muted" />
          <input
            type="search"
            value={filter}
            onChange={e => setFilter(e.target.value)}
            placeholder="Filter stations"
            aria-label="Filter stations"
            className="h-full min-w-0 flex-1 bg-transparent text-base outline-none placeholder:text-foreground-muted/60 md:text-sm"
          />
        </label>
      )}

      <ul className="scrollbar-hide min-h-0 flex-1 overflow-y-auto overscroll-contain pb-4">
        {loading && SKELETON_KEYS.map(key => (
          <li key={key} className="flex flex-col justify-center gap-2 border-b border-border/50 px-5 py-4 md:px-8">
            <div className="h-3 w-2/3 animate-pulse rounded-[3px] bg-surface-muted" />
            <div className="h-2.5 w-1/3 animate-pulse rounded-[3px] bg-surface-muted" />
          </li>
        ))}

        {!loading && tab === 'all' && status === 'error' && (
          <li className="flex flex-col items-center gap-3 px-6 py-12 text-center text-sm text-foreground-muted">
            Couldn't reach the radio directory.
            <button type="button" onClick={onRetry} className="flex h-11 cursor-pointer items-center gap-2 rounded-lg bg-accent px-5 font-semibold text-accent-fg transition-opacity hover:opacity-90 active:translate-y-px">
              <Icon name="retry" size={16} /> Try again
            </button>
          </li>
        )}

        {!loading && tab === 'favs' && !signedIn && (
          <li className="flex flex-col items-center gap-3 px-6 py-12 text-center text-sm text-foreground-muted">
            Sign in to save your favorite stations.
            <button type="button" onClick={onRequestSignIn} className="h-11 cursor-pointer rounded-lg bg-accent px-5 font-semibold text-accent-fg transition-opacity hover:opacity-90 active:translate-y-px">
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
          const meta = [station.codec || 'LIVE', station.bitrate ? `${station.bitrate}k` : null, station.tags.split(',')[0]?.trim() || null].filter(Boolean).join(' · ')
          return (
            <li key={station.stationuuid} className={cn('flex items-center border-b border-border/50 pr-2 transition-colors md:pr-4', current && 'bg-selected')}>
              <button
                type="button"
                onClick={() => onPlay(station, visible)}
                className="relative flex min-h-[60px] min-w-0 flex-1 cursor-pointer items-center gap-3 py-3 pl-5 pr-2 text-left md:pl-8"
              >
                {current && <span aria-hidden="true" className="absolute inset-y-3 left-0 w-[2px] bg-accent" />}
                <span className="min-w-0 flex-1">
                  <span className={cn('block truncate font-sans text-[0.95rem] font-semibold leading-tight', station.lastcheckok === 0 && 'text-foreground-muted line-through')}>{station.name}</span>
                  <span className="mt-1 block truncate font-mono text-[0.6rem] uppercase tracking-[0.12em] text-foreground-muted">{meta}</span>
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
                <Icon name="heart" size={18} filled={isFavorite} />
              </button>
            </li>
          )
        })}
      </ul>
    </div>
  )
}
