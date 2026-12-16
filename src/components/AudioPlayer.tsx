import { useCallback, useEffect, useRef, useState } from 'react'
import { centroidOf } from '../lib/centroids'
import { cn } from '../lib/cn'
import { countryName } from '../lib/country'
import { formatCoords } from '../lib/sun'
import { useIsDesktop } from '../hooks/useMediaQuery'
import type { RadioStation } from '../services/radioApi'
import type { ThemeMode } from '../theme'
import { CountryTag } from './CountryTag'
import { Dialog } from './Dialog'
import { EqBars } from './EqBars'
import { Icon } from './icons'
import { IconButton } from './IconButton'
import { StationArt } from './StationArt'

export type PlayerState = 'connecting' | 'playing' | 'paused' | 'error'

type Props = {
  station: RadioStation | null
  theme: ThemeMode
  isFavorite: boolean
  onToggleFavorite: (station: RadioStation) => void
  onAddToPlaylist: (station: RadioStation) => void
  onPrev?: () => void
  onNext?: () => void
  onStateChange: (state: PlayerState) => void
  /** False for a station restored from the last session: load it, but wait for the user to press play. */
  autoplay: boolean
  /** Bumped on every explicit "play this" so tapping the current station restarts it. */
  playRequest: number
  onTimerEnd?: () => void
}

const MAX_RETRIES = 5
const RETRY_DELAY_MS = 4000
const TIMER_PRESETS = [15, 30, 45, 60, 90]
const FALLBACK_ART = '/icons/icon-512.png'
const FADE_SECONDS = 10
const SPECTRUM_BARS = [0.35, 0.72, 0.5, 0.92, 0.6, 0.84, 0.42, 0.96, 0.68, 0.55, 0.88, 0.46, 0.76, 0.38].map((peak, i) => ({
  id: `s${i}`,
  peak,
  duration: `${0.52 + (i % 5) * 0.14}s`,
  delay: `${-i * 0.08}s`,
}))

function OnAirBadge({ live }: { live: boolean }) {
  return (
    <span className={cn(
      'inline-flex shrink-0 items-center gap-1.5 rounded-[2px] border px-1.5 py-0.5 font-mono text-[0.54rem] font-semibold uppercase tracking-[0.16em]',
      live ? 'border-accent bg-selected text-accent' : 'border-border bg-surface-muted text-foreground-muted',
    )}>
      <span aria-hidden="true" className={cn('size-1.5', live ? 'animate-lamp bg-accent' : 'bg-foreground-muted/50')} />
      {live ? 'ON AIR' : 'STBY'}
    </span>
  )
}

function SignalSpectrum({ playing, className }: { playing: boolean; className?: string }) {
  return (
    <div className={cn('flex h-5 items-end gap-[2.5px]', className)} aria-hidden="true">
      {SPECTRUM_BARS.map(bar => (
        <span
          key={bar.id}
          className={cn('w-[2px] origin-bottom transition-colors', playing ? 'bg-accent' : 'bg-foreground-muted/30')}
          style={{
            height: `${Math.round(bar.peak * 100)}%`,
            transform: playing ? undefined : 'scaleY(0.18)',
            animation: playing ? `eq ${bar.duration} ease-in-out infinite alternate` : undefined,
            animationDelay: playing ? bar.delay : undefined,
          }}
        />
      ))}
    </div>
  )
}

export function AudioPlayer({ station, theme, isFavorite, onToggleFavorite, onAddToPlaylist, onPrev, onNext, onStateChange, autoplay, playRequest, onTimerEnd }: Props) {
  const isDesktop = useIsDesktop()
  const audioRef = useRef<HTMLAudioElement>(null)
  const retries = useRef(0)
  const prevVolume = useRef(0.8)
  const [playing, setPlaying] = useState(false)
  const [buffering, setBuffering] = useState(false)
  const [failed, setFailed] = useState(false)
  const [attempt, setAttempt] = useState(0)
  const [volume, setVolume] = useState(0.8)
  const [expanded, setExpanded] = useState(false)
  const [timerOpen, setTimerOpen] = useState(false)
  const [timerEndsAt, setTimerEndsAt] = useState<number | null>(null)
  const [timeLeft, setTimeLeft] = useState(0)
  const [customMinutes, setCustomMinutes] = useState('')
  const [drag, setDrag] = useState<{ startY: number; dy: number } | null>(null)

  const nav = useRef({ onPrev, onNext, onTimerEnd })
  nav.current = { onPrev, onNext, onTimerEnd }
  const volumeRef = useRef(volume)
  volumeRef.current = volume

  const state: PlayerState = failed ? 'error' : playing ? 'playing' : buffering ? 'connecting' : 'paused'
  useEffect(() => onStateChange(state), [state, onStateChange])

  // Load and play the current station (HLS via hls.js where the browser has no native support)
  // biome-ignore lint/correctness/useExhaustiveDependencies: `attempt` retries a dropped stream, `playRequest` restarts the current station
  useEffect(() => {
    const audio = audioRef.current
    if (!audio || !station) return
    let hls: { destroy: () => void } | undefined
    let cancelled = false
    setFailed(false)
    setBuffering(autoplay)

    const play = () => !autoplay ? undefined : audio.play().catch(err => { if (!cancelled && err.name !== 'NotAllowedError') setFailed(true) })
    const url = station.url_resolved
    const isHls = station.hls === 1 || /\.m3u8(\?|$)/i.test(url)

    if (isHls && !audio.canPlayType('application/vnd.apple.mpegurl')) {
      import('hls.js')
        .then(({ default: Hls }) => {
          if (cancelled) return
          if (!Hls.isSupported()) { setFailed(true); return }
          const instance = new Hls({ lowLatencyMode: true })
          hls = instance
          instance.on(Hls.Events.ERROR, (_event, data) => { if (data.fatal) setFailed(true) })
          instance.loadSource(url)
          instance.attachMedia(audio)
          play()
        })
        .catch(() => { if (!cancelled) setFailed(true) })
    } else {
      audio.src = url
      play()
    }
    return () => { cancelled = true; hls?.destroy(); audio.pause() }
  }, [station, attempt, autoplay, playRequest])

  // biome-ignore lint/correctness/useExhaustiveDependencies: a new station resets the retry budget
  useEffect(() => { retries.current = 0 }, [station])
  // biome-ignore lint/correctness/useExhaustiveDependencies: `attempt` re-arms the retry timer after each try
  useEffect(() => {
    if (!failed || retries.current >= MAX_RETRIES) return
    const id = setTimeout(() => { retries.current++; setAttempt(a => a + 1) }, RETRY_DELAY_MS)
    return () => clearTimeout(id)
  }, [failed, attempt])

  const retryNow = useCallback(() => { retries.current = 0; setAttempt(a => a + 1) }, [])

  useEffect(() => {
    const onOnline = () => { if (failed) retryNow() }
    window.addEventListener('online', onOnline)
    return () => window.removeEventListener('online', onOnline)
  }, [failed, retryNow])

  useEffect(() => { if (audioRef.current) audioRef.current.volume = volume }, [volume])

  // Sleep timer
  useEffect(() => {
    if (!timerEndsAt) return
    const audio = audioRef.current
    const tick = () => {
      const left = (timerEndsAt - Date.now()) / 1000
      if (left <= 0) { audio?.pause(); setTimerEndsAt(null); nav.current.onTimerEnd?.(); return }
      setTimeLeft(Math.ceil(left))
      if (audio && left <= FADE_SECONDS) audio.volume = volumeRef.current * (left / FADE_SECONDS)
    }
    tick()
    const id = setInterval(tick, 500)
    return () => { clearInterval(id); if (audio) audio.volume = volumeRef.current }
  }, [timerEndsAt])

  // Lock-screen / notification controls
  useEffect(() => {
    if (!station || !('mediaSession' in navigator)) return
    const art = station.favicon?.startsWith('https://') ? station.favicon : new URL(FALLBACK_ART, location.origin).href
    navigator.mediaSession.metadata = new MediaMetadata({
      title: station.name,
      artist: station.country || 'Live radio',
      album: 'Rxdio',
      artwork: [{ src: art, sizes: '512x512' }],
    })
    const audio = audioRef.current
    navigator.mediaSession.setActionHandler('play', () => { audio?.play() })
    navigator.mediaSession.setActionHandler('pause', () => { audio?.pause() })
    navigator.mediaSession.setActionHandler('stop', () => { audio?.pause() })
    navigator.mediaSession.setActionHandler('previoustrack', () => nav.current.onPrev?.())
    navigator.mediaSession.setActionHandler('nexttrack', () => nav.current.onNext?.())
  }, [station])

  useEffect(() => {
    if ('mediaSession' in navigator) navigator.mediaSession.playbackState = playing ? 'playing' : 'paused'
  }, [playing])

  const togglePlay = () => {
    const audio = audioRef.current
    if (!audio || !station) return
    if (failed) retryNow()
    else if (playing) audio.pause()
    else audio.play().catch(() => setFailed(true))
  }

  const toggleMute = () => {
    if (volume > 0) {
      prevVolume.current = volume
      setVolume(0)
    } else {
      setVolume(prevVolume.current || 0.8)
    }
  }

  // Keyboard: space plays/pauses, arrows change station
  const toggleRef = useRef(togglePlay)
  toggleRef.current = togglePlay
  useEffect(() => {
    if (!station) return
    const onKey = (e: KeyboardEvent) => {
      const el = e.target instanceof HTMLElement ? e.target : null
      if (e.metaKey || e.ctrlKey || e.altKey || el?.closest('input, textarea, button, a, [role="dialog"], [contenteditable]')) return
      if (e.key === ' ') { e.preventDefault(); toggleRef.current() }
      else if (e.key === 'ArrowRight') nav.current.onNext?.()
      else if (e.key === 'ArrowLeft') nav.current.onPrev?.()
    }
    window.addEventListener('keydown', onKey)
    return () => window.removeEventListener('keydown', onKey)
  }, [station])

  const startTimer = (minutes: number) => { setTimerEndsAt(Date.now() + minutes * 60_000); setTimerOpen(false) }

  const status = failed
    ? retries.current >= MAX_RETRIES ? 'Stream failed — tap play to retry' : 'Stream dropped — reconnecting…'
    : buffering && !playing ? 'Connecting…' : buffering ? 'Buffering…' : null

  const timerLabel = timerEndsAt ? (timeLeft < 60 ? '<1m' : `${Math.ceil(timeLeft / 60)}m`) : null

  const timerButton = (
    <button
      type="button"
      onClick={() => setTimerOpen(true)}
      aria-label={timerLabel ? `Sleep timer: ${timerLabel} left` : 'Sleep timer'}
      title="Sleep timer"
      className={cn(
        'flex h-10 shrink-0 cursor-pointer items-center justify-center rounded-[2px] font-mono text-[0.64rem] font-semibold transition-colors',
        timerLabel ? 'bg-accent px-2.5 text-accent-fg' : 'w-10 text-foreground-muted hover:bg-surface-muted hover:text-foreground',
      )}
    >
      {timerLabel ?? <Icon name="timer" size={18} />}
    </button>
  )

  const sliderFill = `linear-gradient(to right, var(--c-accent) 0%, var(--c-accent) ${Math.round(volume * 100)}%, var(--c-border) ${Math.round(volume * 100)}%, var(--c-border) 100%)`

  const volumeSlider = (
    <div className="flex items-center gap-1.5 text-foreground-muted">
      <button
        type="button"
        onClick={toggleMute}
        aria-label={volume === 0 ? 'Unmute' : 'Mute'}
        className="flex size-10 cursor-pointer items-center justify-center rounded-[2px] transition-colors hover:bg-surface-muted hover:text-foreground"
      >
        <Icon name={volume === 0 ? 'volumeMute' : 'volume'} size={17} />
      </button>
      <input
        type="range"
        min={0}
        max={1}
        step={0.01}
        value={volume}
        onChange={e => setVolume(+e.target.value)}
        aria-label="Volume"
        style={{ background: sliderFill }}
        className="rx-slider w-24"
      />
    </div>
  )

  const playButton = (size: 'md' | 'lg') => (
    <IconButton
      icon={playing && !failed ? 'pause' : 'play'}
      label={playing && !failed ? 'Pause' : 'Play'}
      size="lg"
      onClick={togglePlay}
      className={cn(size === 'md' && 'size-11 [&_svg]:size-5')}
    />
  )

  const audio = (
    // biome-ignore lint/a11y/useMediaCaption: live radio has no captions
    <audio
      ref={audioRef}
      preload="none"
      onPlay={() => setBuffering(true)}
      onPlaying={() => { setPlaying(true); setBuffering(false); setFailed(false) }}
      onPause={() => setPlaying(false)}
      onWaiting={() => setBuffering(true)}
      onError={e => { const err = e.currentTarget.error; if (err && err.code !== MediaError.MEDIA_ERR_ABORTED) setFailed(true) }}
    />
  )

  const timerDialog = (
    <Dialog open={timerOpen} onClose={() => setTimerOpen(false)} title="Sleep timer">
      <div className="flex flex-col gap-4">
        <p className="-mt-1 font-mono text-[0.6rem] uppercase tracking-[0.15em] text-foreground-muted">Fades audio smoothly over the final 10 seconds</p>
        <div className="grid grid-cols-3 gap-2">
          {TIMER_PRESETS.map(m => (
            <button
              key={m}
              type="button"
              onClick={() => startTimer(m)}
              className="h-11 cursor-pointer rounded-[2px] border border-border bg-surface-muted font-mono text-[0.68rem] font-semibold uppercase tracking-wider transition-colors hover:border-accent hover:bg-surface-raised active:translate-y-px"
            >
              {m} min
            </button>
          ))}
        </div>
        <form
          onSubmit={e => { e.preventDefault(); const m = Number.parseInt(customMinutes, 10); if (m > 0) { startTimer(m); setCustomMinutes('') } }}
          className="flex gap-2"
        >
          <input type="number" min={1} max={720} inputMode="numeric" value={customMinutes} onChange={e => setCustomMinutes(e.target.value)} placeholder="Custom minutes" aria-label="Custom minutes" className="h-11 min-w-0 flex-1 rounded-[2px] border border-border bg-surface px-3.5 text-base outline-none placeholder:text-foreground-muted focus:border-accent" />
          <button type="submit" className="h-11 cursor-pointer rounded-[2px] bg-foreground px-5 font-mono text-[0.68rem] font-semibold uppercase tracking-[0.14em] text-surface transition-colors hover:bg-accent hover:text-accent-fg active:translate-y-px">Set</button>
        </form>
        {timerEndsAt && (
          <button type="button" onClick={() => { setTimerEndsAt(null); setTimerOpen(false) }} className="h-11 cursor-pointer rounded-[2px] border border-border font-mono text-[0.68rem] font-semibold uppercase tracking-[0.12em] text-foreground transition-colors hover:border-foreground hover:bg-surface-muted">
            Turn off ({Math.ceil(timeLeft / 60)} min left)
          </button>
        )}
      </div>
    </Dialog>
  )

  if (!station) return <>{audio}</>

  const countryLabel = station.countrycode ? countryName(station.countrycode, station.country) : station.country || 'Live radio'
  const coords = station.countrycode ? centroidOf(station.countrycode) : undefined
  const metaText = [countryLabel, station.codec || 'LIVE', station.bitrate ? `${station.bitrate}k` : null].filter(Boolean).join(' · ')
  const live = playing && !failed

  if (isDesktop) {
    return (
      <>
        {audio}
        <div className="fixed inset-x-0 bottom-0 z-40 border-t border-border bg-surface shadow-player">
          {/* Razor 1.5px carrier beam along top edge */}
          <div aria-hidden="true" className="pointer-events-none absolute inset-x-0 top-[-1px] h-[2px] overflow-hidden">
            {buffering && !live ? (
              <span className="block h-full w-1/3 bg-accent" style={{ animation: 'carrier-scan 1.1s linear infinite' }} />
            ) : live ? (
              <span className="block h-full w-full bg-accent" />
            ) : null}
          </div>

          <div className="grid h-[72px] grid-cols-[1fr_auto_1fr] items-center gap-4 px-4">
            {/* Left: Station Identity */}
            <div className="flex min-w-0 items-center gap-3">
              <div className="relative shrink-0">
                <StationArt station={station} theme={theme} className={cn('size-11', live && 'border-accent')} />
                {live && <span aria-hidden="true" className="absolute -right-0.5 -top-0.5 size-2 bg-accent ring-2 ring-surface" />}
              </div>
              <div className="min-w-0">
                <div className="flex items-center gap-2">
                  <p key={station.stationuuid} className="animate-tune-in truncate font-sans text-[0.94rem] font-semibold leading-tight text-foreground">
                    {station.name}
                  </p>
                  <OnAirBadge live={live} />
                </div>
                <p className="mt-1 flex items-center gap-2 truncate font-mono text-[0.58rem] uppercase tracking-[0.11em] text-foreground-muted">
                  {station.countrycode && <CountryTag code={station.countrycode} className="h-4 min-w-6 text-[0.54rem]" />}
                  <span className="truncate">{status ?? metaText}</span>
                </p>
              </div>
            </div>

            {/* Center: Precision Transport + Signal Spectrum */}
            <div className="flex items-center gap-4">
              <div className="flex items-center gap-1.5">
                <IconButton icon="prev" label="Previous station" onClick={onPrev} disabled={!onPrev} />
                {playButton('md')}
                <IconButton icon="next" label="Next station" onClick={onNext} disabled={!onNext} />
              </div>
              <SignalSpectrum playing={live} className="hidden lg:flex" />
            </div>

            {/* Right: Save, Playlist, Sleep Timer & Fader */}
            <div className="flex items-center justify-end gap-1">
              <IconButton icon="heart" label={isFavorite ? 'Remove from saved' : 'Save station'} active={isFavorite} filled={isFavorite} onClick={() => onToggleFavorite(station)} />
              <IconButton icon="plus" label="Add to playlist" onClick={() => onAddToPlaylist(station)} />
              {timerButton}
              <span aria-hidden="true" className="mx-1.5 h-5 w-px bg-border" />
              {volumeSlider}
            </div>
          </div>
        </div>
        {timerDialog}
      </>
    )
  }

  if (!expanded) {
    return (
      <>
        {audio}
        <div className="fixed inset-x-0 bottom-0 z-40 border-t border-border bg-surface pb-[env(safe-area-inset-bottom)]">
          <div aria-hidden="true" className="pointer-events-none absolute inset-x-0 top-[-1px] h-[2px] overflow-hidden">
            {live && <span className="block size-full bg-accent" />}
          </div>
          <div className="flex h-[64px] items-center gap-1.5 pl-3 pr-2">
            <button type="button" onClick={() => setExpanded(true)} aria-label={`Now playing: ${station.name}. Open player`} className="flex min-w-0 flex-1 cursor-pointer items-center gap-3 text-left">
              <StationArt station={station} theme={theme} className={cn('size-11', live && 'border-accent')} />
              <span key={station.stationuuid} className="min-w-0 flex-1 animate-tune-in">
                <span className="block truncate font-sans text-[0.92rem] font-semibold leading-tight text-foreground">{station.name}</span>
                <span className="mt-0.5 flex items-center gap-2 truncate font-mono text-[0.56rem] uppercase tracking-[0.11em] text-foreground-muted">
                  <span className="truncate">{status ?? metaText}</span>
                  {live && <EqBars />}
                </span>
              </span>
            </button>
            {playButton('md')}
            <IconButton icon="next" label="Next station" onClick={onNext} disabled={!onNext} />
          </div>
        </div>
        {timerDialog}
      </>
    )
  }

  return (
    <>
      {audio}
      <div
        className="fixed inset-0 z-50 flex animate-slide-up flex-col bg-surface px-5 pb-[max(1.5rem,env(safe-area-inset-bottom))] pt-[calc(env(safe-area-inset-top)+8px)]"
        style={{ transform: drag ? `translateY(${drag.dy}px)` : undefined, transition: drag ? 'none' : 'transform 0.25s ease-out' }}
      >
        {/* Top bar: Swipe down + live receiver status */}
        <div className="relative flex h-12 shrink-0 items-center justify-between border-b border-border">
          <OnAirBadge live={live} />
          <button
            type="button"
            aria-label="Close player"
            onPointerDown={e => { e.currentTarget.setPointerCapture(e.pointerId); setDrag({ startY: e.clientY, dy: 0 }) }}
            onPointerMove={e => setDrag(d => d && { ...d, dy: Math.max(0, e.clientY - d.startY) })}
            onPointerUp={() => { if (drag && (drag.dy > 120 || drag.dy < 6)) setExpanded(false); setDrag(null) }}
            onPointerCancel={() => setDrag(null)}
            onClick={e => { if (e.detail === 0) setExpanded(false) }}
            className="absolute inset-x-12 inset-y-0 flex cursor-grab touch-none items-center justify-center text-foreground-muted"
          >
            <Icon name="chevron" size={24} />
          </button>
          <span className="font-mono text-[0.56rem] uppercase tracking-[0.14em] text-foreground-muted tabular-nums">
            {coords ? formatCoords(coords) : station.countrycode || 'LIVE'}
          </span>
        </div>

        {/* Architectural Framed Artwork (zero neon glow blur) */}
        <div className="relative flex min-h-0 flex-1 items-center justify-center py-6">
          <div className="relative flex aspect-square h-full max-h-[290px] w-auto max-w-full items-center justify-center border border-border bg-surface-raised p-3">
            {/* Corner registration ticks */}
            <span aria-hidden="true" className="absolute -left-px -top-px h-3 w-3 border-l-2 border-t-2 border-accent" />
            <span aria-hidden="true" className="absolute -right-px -top-px h-3 w-3 border-r-2 border-t-2 border-foreground" />
            <span aria-hidden="true" className="absolute -bottom-px -left-px h-3 w-3 border-b-2 border-l-2 border-foreground" />
            <span aria-hidden="true" className="absolute -bottom-px -right-px h-3 w-3 border-b-2 border-r-2 border-accent" />
            <StationArt
              key={station.stationuuid}
              station={station}
              theme={theme}
              className="size-full animate-tune-in rounded-[2px] border-border"
            />
          </div>
        </div>

        {/* Station Editorial Metadata */}
        <div className="mb-5 text-center">
          <h2 key={station.stationuuid} className="animate-tune-in truncate font-serif text-[1.7rem] font-semibold leading-tight tracking-tight text-foreground">
            {station.name}
          </h2>
          <p className="mt-1.5 flex items-center justify-center gap-2 truncate font-mono text-[0.6rem] uppercase tracking-[0.13em] text-foreground-muted">
            {station.countrycode && <CountryTag code={station.countrycode} className="h-4 min-w-6 text-[0.54rem]" />}
            <span className="truncate">{metaText}</span>
          </p>
          <div className="mt-3 flex h-6 items-center justify-center">
            {status ? (
              <span className="font-mono text-[0.64rem] font-semibold uppercase tracking-[0.12em] text-accent">{status}</span>
            ) : (
              <SignalSpectrum playing={live} />
            )}
          </div>
        </div>

        {/* Main Transport Deck */}
        <div className="mb-5 flex items-center justify-between">
          <IconButton icon="heart" label={isFavorite ? 'Remove from saved' : 'Save station'} active={isFavorite} filled={isFavorite} onClick={() => onToggleFavorite(station)} />
          <IconButton icon="prev" label="Previous station" onClick={onPrev} disabled={!onPrev} />
          {playButton('lg')}
          <IconButton icon="next" label="Next station" onClick={onNext} disabled={!onNext} />
          <IconButton icon="plus" label="Add to playlist" onClick={() => onAddToPlaylist(station)} />
        </div>

        {/* Utility Row: Sleep Timer + Volume Fader */}
        <div className="flex items-center justify-between rounded-[2px] border border-border bg-surface-raised px-3 py-1.5">
          {timerButton}
          {volumeSlider}
        </div>
      </div>
      {timerDialog}
    </>
  )
}
