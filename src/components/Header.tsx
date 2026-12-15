import type { ReactNode } from 'react'
import { centroidOf } from '../lib/centroids'
import { cn } from '../lib/cn'
import type { ThemeMode } from '../theme'
import { BrandMark } from './BrandMark'
import { CountryTag } from './CountryTag'
import { Icon } from './icons'

type Props = {
  country: { code: string; name: string }
  isPlaying: boolean
  theme: ThemeMode
  onToggleTheme: () => void
  zenMode: boolean
  onToggleZen: () => void
  onOpenPicker: () => void
  onShuffle: () => void
  shuffling: boolean
  menu: ReactNode
}

/** Precision longitude rule embedded at the bottom of the country frequency trigger. */
function LongitudeBar({ code }: { code: string }) {
  const lon = centroidOf(code)?.[1]
  return (
    <span aria-hidden="true" className="pointer-events-none absolute inset-x-3 bottom-0 h-[2px] overflow-hidden rounded-full bg-border/40">
      {lon !== undefined && (
        <span
          className="absolute top-0 h-full w-6 -translate-x-1/2 rounded-full bg-accent"
          style={{ left: `${((lon + 180) / 360) * 100}%`, transition: 'left 0.85s cubic-bezier(0.16, 1, 0.3, 1)' }}
        />
      )}
    </span>
  )
}

export function Header({ country, isPlaying, theme, onToggleTheme, zenMode, onToggleZen, onOpenPicker, onShuffle, shuffling, menu }: Props) {
  return (
    <header className="pointer-events-none fixed inset-x-0 top-0 z-30 flex items-center justify-between gap-2.5 px-3 pb-2 pt-[calc(env(safe-area-inset-top)+10px)] md:px-5 md:pt-4">
      {/* Left: Brand & Global Country Command Pill */}
      <div className="pointer-events-auto flex min-w-0 flex-1 items-center gap-2 md:flex-initial">
        <div className="glass-dock flex h-12 shrink-0 items-center gap-2.5 rounded-2xl px-2.5 md:h-[52px] md:px-3.5">
          <BrandMark className="size-8 md:size-9" active={isPlaying} />
          <div className="hidden flex-col leading-none md:flex">
            <span className="font-serif text-[1.15rem] font-semibold tracking-tight text-foreground">Rxdio</span>
            <span className="mt-0.5 flex items-center gap-1.5 font-mono text-[0.54rem] font-medium uppercase tracking-[0.18em] text-foreground-muted">
              <span className={cn('size-1.5 rounded-full', isPlaying ? 'animate-lamp bg-accent' : 'bg-foreground-muted/50')} />
              {isPlaying ? 'On air' : 'World band'}
            </span>
          </div>
        </div>

        <button
          type="button"
          onClick={onOpenPicker}
          aria-label={`Choose a country. Current: ${country.name}`}
          className="glass-dock group relative flex h-12 min-w-0 flex-1 cursor-pointer items-center gap-2.5 rounded-2xl px-3 text-left transition-[border-color,background-color] hover:border-foreground-muted/40 md:h-[52px] md:min-w-[260px] md:max-w-[340px] md:flex-initial md:px-3.5"
        >
          <CountryTag code={country.code} className="group-hover:border-accent/50 group-hover:text-accent" />
          <span className="min-w-0 flex-1 truncate font-sans text-[0.95rem] font-semibold tracking-tight text-foreground transition-colors group-hover:text-accent">
            {country.name}
          </span>
          <Icon name="search" size={15} className="shrink-0 text-foreground-muted transition-colors group-hover:text-foreground" />
          <kbd className="hidden shrink-0 rounded-md border border-border bg-surface-muted/80 px-1.5 py-0.5 font-mono text-[0.58rem] font-medium text-foreground-muted md:inline-block">
            ⌘K
          </kbd>
          <LongitudeBar code={country.code} />
        </button>
      </div>

      {/* Right: Scan CTA, Observatory Focus, Quick Theme & Menu */}
      <div className="pointer-events-auto flex shrink-0 items-center gap-2">
        <button
          type="button"
          onClick={onShuffle}
          disabled={shuffling}
          aria-label="Play a random station"
          className="hidden h-[52px] shrink-0 cursor-pointer items-center justify-center gap-2 rounded-2xl bg-accent px-5 font-mono text-[0.68rem] font-semibold uppercase tracking-[0.14em] text-accent-fg shadow-[var(--c-shadow-accent)] transition-[opacity,transform] hover:opacity-95 active:scale-95 disabled:opacity-60 md:flex"
        >
          <Icon name="scan" size={17} className={shuffling ? 'animate-spin' : undefined} />
          {shuffling ? 'Scanning' : 'Scan'}
        </button>

        <div className="glass-dock flex h-12 items-center gap-0.5 rounded-2xl p-1 md:h-[52px]">
          <button
            type="button"
            onClick={onToggleZen}
            aria-label={zenMode ? 'Show station panel' : 'Observatory mode: hide station panel'}
            aria-pressed={zenMode}
            title={zenMode ? 'Show station panel (F)' : 'Observatory mode (F)'}
            className={cn(
              'hidden size-10 cursor-pointer items-center justify-center rounded-xl transition-colors md:flex',
              zenMode ? 'bg-selected text-accent' : 'text-foreground-muted hover:bg-surface-muted hover:text-foreground',
            )}
          >
            <Icon name={zenMode ? 'panelRight' : 'panelFull'} size={18} />
          </button>

          <button
            type="button"
            onClick={onToggleTheme}
            aria-label={theme === 'dark' ? 'Switch to Daylight theme' : 'Switch to Nocturne theme'}
            title={theme === 'dark' ? 'Switch to Daylight' : 'Switch to Nocturne'}
            className="hidden size-10 cursor-pointer items-center justify-center rounded-xl text-foreground-muted transition-colors hover:bg-surface-muted hover:text-foreground md:flex"
          >
            <Icon name={theme === 'dark' ? 'sun' : 'moon'} size={18} />
          </button>

          {menu}
        </div>
      </div>
    </header>
  )
}
