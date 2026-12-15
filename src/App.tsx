import { type CSSProperties, lazy, Suspense, useCallback, useEffect, useState } from 'react'
import { SpeedInsights } from '@vercel/speed-insights/react'
import { AppMenu } from './components/AppMenu'
import { AudioPlayer, type PlayerState } from './components/AudioPlayer'
import { AuthDialog } from './components/AuthDialog'
import { BottomSheet, type Snap } from './components/BottomSheet'
import { CountryPicker } from './components/CountryPicker'
import { Header } from './components/Header'
import { Icon } from './components/icons'
import { PlaylistManager, PlaylistPicker } from './components/Playlists'
import { StationList } from './components/StationList'
import { Toast } from './components/Toast'
import { useInstallPrompt } from './hooks/useInstallPrompt'
import { useLibrary } from './hooks/useLibrary'
import { useIsDesktop, usePrefersReducedMotion } from './hooks/useMediaQuery'
import { useCountries, useStations } from './hooks/useRadio'
import { useTheme } from './hooks/useTheme'
import { centroidOf } from './lib/centroids'
import { cn } from './lib/cn'
import { countryName, defaultCountryCode } from './lib/country'
import { tick } from './lib/haptics'
import { readStorage, writeStorage } from './lib/storage'
import { approxLocalTime, formatCoords, solarPhaseAt } from './lib/sun'
import { radioApi, type RadioStation } from './services/radioApi'
import { signOut, useSession } from './services/auth'

const GlobeView = lazy(() => import('./components/globe/GlobeView'))

const TOAST_MS = 3500
const HINT_MS = 15_000
const LAST_KEY = 'rxdio_last'
const HINT_KEY = 'rxdio_hint_seen'

type Last = { countryCode?: string; station?: RadioStation | null }

const isStation = (value: unknown): value is RadioStation =>
  typeof value === 'object' && value !== null && typeof (value as RadioStation).stationuuid === 'string' && typeof (value as RadioStation).url_resolved === 'string'

function GlobePlaceholder() {
  return (
    <div className="stage-atmosphere absolute inset-0 flex items-center justify-center">
      <div className="relative size-60 rounded-full border border-border/80">
        <div className="absolute inset-5 animate-pulse rounded-full border border-dashed border-border" />
        <div className="absolute left-1/2 top-1/2 size-2.5 -translate-x-1/2 -translate-y-1/2 animate-lamp rounded-full bg-accent" />
      </div>
    </div>
  )
}

export default function App() {
  const [theme, setTheme] = useTheme()
  const isDesktop = useIsDesktop()
  const reduceMotion = usePrefersReducedMotion()
  const session = useSession()
  const install = useInstallPrompt()

  const [toast, setToast] = useState<string | null>(null)
  const notify = useCallback((message: string) => setToast(message), [])
  useEffect(() => {
    if (!toast) return
    const id = setTimeout(() => setToast(null), TOAST_MS)
    return () => clearTimeout(id)
  }, [toast])

  const library = useLibrary(session?.userId, notify)
  const { countries } = useCountries()
  const [last] = useState(() => readStorage<Last>(LAST_KEY, {}))
  const [countryCode, setCountryCode] = useState(() => (last.countryCode && /^[A-Z]{2}$/.test(last.countryCode) ? last.countryCode : defaultCountryCode()))
  const [focusKey, setFocusKey] = useState(0)
  const [zoomCommand, setZoomCommand] = useState({ seq: 0, delta: 0 })
  const { stations, status, reload } = useStations(countryCode)

  const [station, setStation] = useState<RadioStation | null>(() => (isStation(last.station) ? last.station : null))
  const [queue, setQueue] = useState<RadioStation[]>([])
  const [autoplay, setAutoplay] = useState(false)
  const [playRequest, setPlayRequest] = useState(0)
  const [playerState, setPlayerState] = useState<PlayerState>('paused')
  const [shuffling, setShuffling] = useState(false)
  const [zenMode, setZenMode] = useState(false)
  const [hintOpen, setHintOpen] = useState(() => !readStorage<boolean>(HINT_KEY, false))

  const [snap, setSnap] = useState<Snap>('half')
  const [sheetHeight, setSheetHeight] = useState(0)
  const [pickerOpen, setPickerOpen] = useState(false)
  const [authOpen, setAuthOpen] = useState(false)
  const [playlistsOpen, setPlaylistsOpen] = useState(false)
  const [addToPlaylist, setAddToPlaylist] = useState<RadioStation | null>(null)

  const countryLabel = countryName(countryCode, countries.find(c => c.code === countryCode)?.name)
  const centroid = centroidOf(countryCode)
  const solarPhase = centroid ? solarPhaseAt(centroid) : null
  const localTime = centroid ? approxLocalTime(centroid[1]) : null
  const coords = centroid ? formatCoords(centroid) : null

  useEffect(() => { document.title = station ? `${station.name} · Rxdio` : 'Rxdio' }, [station])
  useEffect(() => writeStorage(LAST_KEY, { countryCode, station }), [countryCode, station])

  const dismissHint = useCallback(() => { setHintOpen(false); writeStorage(HINT_KEY, true) }, [])
  useEffect(() => {
    if (!hintOpen) return
    const id = setTimeout(dismissHint, HINT_MS)
    return () => clearTimeout(id)
  }, [hintOpen, dismissHint])
  useEffect(() => { if (session) setAuthOpen(false) }, [session])

  useEffect(() => {
    const onOffline = () => notify("You're offline — streams will resume when you're back")
    window.addEventListener('offline', onOffline)
    return () => window.removeEventListener('offline', onOffline)
  }, [notify])

  const requestSignIn = useCallback(() => setAuthOpen(true), [])

  const selectCountry = useCallback((code: string) => {
    setCountryCode(code)
    setFocusKey(k => k + 1)
    setSnap('half')
    dismissHint()
  }, [dismissHint])

  const play = useCallback((next: RadioStation, list: RadioStation[]) => {
    tick()
    dismissHint()
    setStation(next)
    setQueue(list)
    setAutoplay(true)
    setPlayRequest(n => n + 1)
    library.addRecent(next)
  }, [dismissHint, library])

  const onTimerEnd = useCallback(() => notify('Sleep timer finished. Good night.'), [notify])

  const shuffle = useCallback(async () => {
    setShuffling(true)
    try {
      const random = await radioApi.getRandomStation()
      if (!random?.countrycode) { notify('No station found — try again'); return }
      selectCountry(random.countrycode)
      play(random, [random])
      notify(`Tuned in to ${random.name} · ${countryName(random.countrycode, random.country)}`)
    } catch {
      notify("Couldn't reach the radio directory")
    } finally {
      setShuffling(false)
    }
  }, [notify, selectCountry, play])

  useEffect(() => {
    const onKey = (e: KeyboardEvent) => {
      const el = e.target instanceof HTMLElement ? e.target : null
      const typing = Boolean(el && (el.isContentEditable || ['INPUT', 'TEXTAREA'].includes(el.tagName) || el.closest('[role="dialog"]')))
      if (((e.metaKey || e.ctrlKey) && e.key.toLowerCase() === 'k') || (e.key === '/' && !typing)) {
        e.preventDefault()
        setPickerOpen(true)
        return
      }
      if (typing || e.metaKey || e.ctrlKey || e.altKey) return
      if (e.key.toLowerCase() === 's' && !shuffling) {
        e.preventDefault()
        void shuffle()
      } else if (e.key.toLowerCase() === 'f' && isDesktop) {
        e.preventDefault()
        setZenMode(z => !z)
      }
    }
    window.addEventListener('keydown', onKey)
    return () => window.removeEventListener('keydown', onKey)
  }, [isDesktop, shuffle, shuffling])

  const step = (delta: number) => {
    const index = queue.findIndex(s => s.stationuuid === station?.stationuuid)
    if (index < 0 || queue.length < 2) return undefined
    return () => play(queue[(index + delta + queue.length) % queue.length], queue)
  }

  const signedIn = session !== null
  const withAccount = (action: (s: RadioStation) => void) => (s: RadioStation) => (signedIn ? action(s) : requestSignIn())
  const toggleFavorite = (s: RadioStation) => { tick(); library.toggleFavorite(s) }
  const toggleTheme = useCallback(() => setTheme(theme === 'dark' ? 'light' : 'dark'), [theme, setTheme])
  const toggleZen = useCallback(() => setZenMode(z => !z), [])

  const list = (
    <StationList
      country={{ code: countryCode, name: countryLabel }}
      theme={theme}
      stations={stations}
      status={status}
      onRetry={reload}
      currentId={station?.stationuuid}
      playerState={playerState}
      onPlay={play}
      favorites={library.favorites}
      favoriteIds={library.favoriteIds}
      onToggleFavorite={toggleFavorite}
      recents={library.recents}
      playlists={library.playlists}
      signedIn={signedIn}
      onRequestSignIn={requestSignIn}
      onManagePlaylists={() => setPlaylistsOpen(true)}
      onTabChange={() => setSnap(s => (s === 'peek' ? 'half' : s))}
    />
  )

  const desktopRightInset = isDesktop && !zenMode ? 430 : 0
  const globeBottomInset = isDesktop ? (station ? 30 : -14) : Math.max(0, sheetHeight - 44)

  return (
    <div
      className="fixed inset-0 flex flex-col bg-surface text-foreground"
      style={{
        '--player-h': station
          ? (isDesktop ? '98px' : 'calc(76px + env(safe-area-inset-bottom))')
          : 'env(safe-area-inset-bottom)',
      } as CSSProperties}
    >
      <Header
        country={{ code: countryCode, name: countryLabel }}
        isPlaying={playerState === 'playing'}
        theme={theme}
        onToggleTheme={toggleTheme}
        zenMode={zenMode}
        onToggleZen={toggleZen}
        onOpenPicker={() => setPickerOpen(true)}
        onShuffle={shuffle}
        shuffling={shuffling}
        menu={
          <AppMenu
            theme={theme}
            onTheme={setTheme}
            email={session?.email ?? session?.userId}
            onSignIn={requestSignIn}
            onSignOut={signOut}
            onPlaylists={() => setPlaylistsOpen(true)}
            canInstall={install.canInstall}
            onInstall={install.install}
            showIosHint={install.showIosHint}
          />
        }
      />

      {/* Full-bleed 3D Planet Stage */}
      <main className="relative flex min-h-0 flex-1" style={{ marginBottom: isDesktop ? 0 : 'var(--player-h)' }}>
        <div className="relative min-w-0 flex-1">
          <Suspense fallback={<GlobePlaceholder />}>
            <GlobeView
              theme={theme}
              countries={countries}
              selectedCode={countryCode}
              focusKey={focusKey}
              playing={station?.countrycode ? { code: station.countrycode, name: station.name, isPlaying: playerState === 'playing' } : null}
              bottomInset={globeBottomInset}
              rightInset={desktopRightInset}
              reduceMotion={reduceMotion}
              compact={!isDesktop}
              spin={shuffling}
              zoomCommand={zoomCommand}
              onSelectCountry={selectCountry}
            />
          </Suspense>

          {/* First-visit onboarding pill */}
          {hintOpen && (
            <div
              className="pointer-events-none absolute top-20 z-20 flex justify-center px-4 md:top-[84px]"
              style={{ left: 0, right: desktopRightInset }}
            >
              <p className="glass-dock pointer-events-auto flex animate-fade-in items-center gap-2 rounded-full py-1 pl-4 pr-1 text-[0.8rem] text-foreground-muted">
                <span className="size-1.5 rounded-full bg-accent" aria-hidden="true" />
                <span>Spin the globe & tap any country, or hit Scan</span>
                <button
                  type="button"
                  onClick={dismissHint}
                  aria-label="Dismiss tip"
                  className="flex size-9 shrink-0 cursor-pointer items-center justify-center rounded-full text-foreground-muted transition-colors hover:bg-surface-muted hover:text-foreground"
                >
                  <Icon name="close" size={14} />
                </button>
              </p>
            </div>
          )}

          {/* Desktop On-Stage Planetary Telemetry & Quick Zoom Controls */}
          {isDesktop && (
            <div
              className="pointer-events-none fixed left-5 z-20 flex items-end gap-2.5 transition-[bottom] duration-300"
              style={{ bottom: station ? 106 : 20 }}
            >
              <div className="glass-dock pointer-events-auto flex items-center gap-3 rounded-2xl px-3.5 py-2.5">
                <div className="flex flex-col">
                  <span className="font-mono text-[0.54rem] font-semibold uppercase tracking-[0.18em] text-foreground-muted">
                    Coordinates
                  </span>
                  <span className="mt-0.5 font-mono text-[0.72rem] font-medium tabular-nums text-foreground">
                    {coords ?? '0.0°N · 0.0°E'}
                  </span>
                </div>
                {solarPhase && localTime && (
                  <>
                    <span aria-hidden="true" className="h-6 w-px bg-border/80" />
                    <div className="flex flex-col">
                      <span className="font-mono text-[0.54rem] font-semibold uppercase tracking-[0.18em] text-foreground-muted">
                        Solar time
                      </span>
                      <span className="mt-0.5 flex items-center gap-1.5 font-mono text-[0.72rem] font-medium uppercase tabular-nums text-foreground">
                        <Icon name={solarPhase === 'day' ? 'sun' : solarPhase === 'twilight' ? 'twilight' : 'moon'} size={12} className="text-accent" />
                        {localTime} · {solarPhase}
                      </span>
                    </div>
                  </>
                )}
              </div>

              <div className="glass-dock pointer-events-auto flex items-center gap-0.5 rounded-2xl p-1">
                <button
                  type="button"
                  onClick={() => setZoomCommand(z => ({ seq: z.seq + 1, delta: -0.9 }))}
                  aria-label="Zoom in"
                  title="Zoom in"
                  className="flex size-9 cursor-pointer items-center justify-center rounded-xl text-foreground-muted transition-colors hover:bg-surface-muted hover:text-foreground"
                >
                  <Icon name="plus" size={16} />
                </button>
                <button
                  type="button"
                  onClick={() => setZoomCommand(z => ({ seq: z.seq + 1, delta: 0.9 }))}
                  aria-label="Zoom out"
                  title="Zoom out"
                  className="flex size-9 cursor-pointer items-center justify-center rounded-xl text-foreground-muted transition-colors hover:bg-surface-muted hover:text-foreground"
                >
                  <Icon name="minus" size={16} />
                </button>
                <button
                  type="button"
                  onClick={() => setFocusKey(k => k + 1)}
                  aria-label="Center on selected country"
                  title="Re-center globe"
                  className="flex size-9 cursor-pointer items-center justify-center rounded-xl text-foreground-muted transition-colors hover:bg-surface-muted hover:text-foreground"
                >
                  <Icon name="compass" size={16} />
                </button>
              </div>
            </div>
          )}
        </div>

        {/* Mobile Scan FAB in thumb zone riding above the sheet */}
        {!isDesktop && snap !== 'full' && (
          <button
            type="button"
            onClick={shuffle}
            disabled={shuffling}
            aria-label="Play a random station"
            style={{ bottom: sheetHeight + 16, transition: 'bottom 0.32s cubic-bezier(0.16, 1, 0.3, 1), transform 0.15s ease' }}
            className="absolute right-4 z-20 flex size-14 cursor-pointer items-center justify-center rounded-full bg-accent text-accent-fg shadow-[var(--c-shadow-accent)] transition-transform hover:opacity-95 active:scale-95 disabled:opacity-60"
          >
            <Icon name="scan" size={25} className={shuffling ? 'animate-spin' : undefined} />
          </button>
        )}

        {/* Desktop Floating Glass Station Console vs Mobile Draggable Sheet */}
        {isDesktop ? (
          <aside
            aria-hidden={zenMode}
            style={{ bottom: station ? 106 : 20 }}
            className={cn(
              'glass-panel fixed right-5 top-[82px] z-20 w-[392px] overflow-hidden rounded-3xl transition-[transform,opacity,bottom] duration-300 ease-[cubic-bezier(0.16,1,0.3,1)] xl:w-[416px]',
              zenMode && 'pointer-events-none translate-x-[calc(100%+32px)] opacity-0',
            )}
          >
            {list}
          </aside>
        ) : (
          <BottomSheet snap={snap} onSnapChange={setSnap} onHeight={setSheetHeight}>{list}</BottomSheet>
        )}
      </main>

      <AudioPlayer
        station={station}
        theme={theme}
        isFavorite={station ? library.favoriteIds.has(station.stationuuid) : false}
        onToggleFavorite={withAccount(toggleFavorite)}
        onAddToPlaylist={withAccount(setAddToPlaylist)}
        onPrev={step(-1)}
        onNext={step(1)}
        onStateChange={setPlayerState}
        autoplay={autoplay}
        playRequest={playRequest}
        onTimerEnd={onTimerEnd}
      />

      <CountryPicker open={pickerOpen} countries={countries} selectedCode={countryCode} onSelect={selectCountry} onClose={() => setPickerOpen(false)} />
      <AuthDialog open={authOpen} onClose={() => setAuthOpen(false)} />
      <PlaylistManager
        open={playlistsOpen}
        playlists={library.playlists}
        onCreate={library.createPlaylist}
        onRename={library.renamePlaylist}
        onDelete={library.deletePlaylist}
        onClose={() => setPlaylistsOpen(false)}
      />
      <PlaylistPicker
        station={addToPlaylist}
        playlists={library.playlists}
        onToggle={library.toggleStationInPlaylist}
        onCreate={library.createPlaylist}
        onClose={() => setAddToPlaylist(null)}
      />
      <Toast message={toast} />
      <div aria-hidden="true" className="grain-layer pointer-events-none fixed inset-0 z-[100]" />
      <SpeedInsights />
    </div>
  )
}
