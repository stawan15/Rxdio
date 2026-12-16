import type { ReactNode } from 'react'
import { centroidOf } from '../lib/centroids'
import { cn } from '../lib/cn'
import { formatCoords } from '../lib/sun'
import type { ThemeMode } from '../theme'
import { BrandMark } from './BrandMark'
import { CountryTag } from './CountryTag'
import { Icon } from './icons'
import { ScanButton } from './ScanButton'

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

/** Razor-sharp longitude indicator flush along the bottom edge of the destination cell. */
function LongitudeBar({ code }: { code: string }) {
  const lon = centroidOf(code)?.[1]
  return (
    <span aria-hidden="true" className="pointer-events-none absolute inset-x-0 bottom-0 h-[2px] overflow-hidden bg-transparent">
      {lon !== undefined && (
        <span
          className="absolute top-0 h-full w-6 -translate-x-1/2 bg-accent"
          style={{ left: `${((lon + 180) / 360) * 100}%`, transition: 'left 0.75s cubic-bezier(0.16, 1, 0.3, 1)' }}
        />
      )}
    </span>
  )
}

export function Header({ country, isPlaying, theme, onToggleTheme, zenMode, onToggleZen, onOpenPicker, onShuffle, shuffling, menu }: Props) {
  const centroid = centroidOf(country.code)
  const coords = centroid ? formatCoords(centroid) : null

  return (
    <header className="fixed inset-x-0 top-0 z-30 border-b border-border bg-surface pt-[env(safe-area-inset-top)]">
      <div className="flex h-14 items-stretch divide-x divide-border">
        {/* Cell 1: Brand & Carrier Telemetry */}
        <div className="flex shrink-0 items-center gap-2.5 px-3 md:px-4">
          <BrandMark className="size-8" active={isPlaying} />
          <div className="hidden flex-col leading-none md:flex">
            <span className="font-serif text-[1.12rem] font-semibold tracking-tight text-foreground">Rxdio</span>
            <span className="mt-1 flex items-center gap-1.5 font-mono text-[0.52rem] font-semibold uppercase tracking-[0.18em] text-foreground-muted">
              <span className={cn('size-1.5', isPlaying ? 'animate-lamp bg-accent' : 'bg-foreground-muted/45')} />
              {isPlaying ? 'TX · LIVE' : 'RX · STBY'}
            </span>
          </div>
        </div>

        {/* Cell 2: Global Destination Selector */}
        <button
          type="button"
          onClick={onOpenPicker}
          aria-label={`Choose a country. Current: ${country.name}`}
          className="group relative flex min-w-0 flex-1 cursor-pointer items-center gap-2.5 px-3 text-left transition-colors hover:bg-surface-raised md:max-w-[390px] md:px-4"
        >
          <CountryTag code={country.code} className="group-hover:border-accent group-hover:text-accent" />
          <span className="min-w-0 flex-1 truncate font-sans text-[0.92rem] font-semibold tracking-tight text-foreground transition-colors group-hover:text-accent">
            {country.name}
          </span>
          {coords && (
            <span className="hidden shrink-0 font-mono text-[0.58rem] tabular-nums tracking-[0.06em] text-foreground-muted lg:inline">
              {coords}
            </span>
          )}
          <Icon name="search" size={14} className="shrink-0 text-foreground-muted transition-colors group-hover:text-foreground" />
          <kbd className="hidden shrink-0 rounded-[2px] border border-border bg-surface-muted px-1.5 py-0.5 font-mono text-[0.56rem] font-medium text-foreground-muted md:inline-block">
            ⌘K
          </kbd>
          <LongitudeBar code={country.code} />
        </button>

        {/* Cell 3: Architectural Negative Space / Band Identifier */}
        <div className="hidden flex-1 items-center justify-end px-4 md:flex">
          <span className="hidden font-mono text-[0.55rem] font-medium uppercase tracking-[0.22em] text-foreground-muted/70 xl:inline">
            SW-01 · WORLD BAND ATLAS
          </span>
        </div>

        {/* Cell 4: Machined Hardware Scan Key (desktop) */}
        <div className="hidden shrink-0 items-center px-3 md:flex">
          <ScanButton onClick={onShuffle} shuffling={shuffling} />
        </div>

        {/* Cell 5: Instrument Toggles & App Menu */}
        <div className="flex shrink-0 items-stretch divide-x divide-border">
          <button
            type="button"
            onClick={onToggleZen}
            aria-label={zenMode ? 'Show station panel' : 'Observatory mode: hide station panel'}
            aria-pressed={zenMode}
            title={zenMode ? 'Show station panel (F)' : 'Observatory mode (F)'}
            className={cn(
              'relative hidden w-14 cursor-pointer items-center justify-center transition-colors md:flex',
              zenMode ? 'bg-selected text-accent' : 'text-foreground-muted hover:bg-surface-raised hover:text-foreground',
            )}
          >
            {zenMode && <span aria-hidden="true" className="absolute inset-x-0 bottom-0 h-[2px] bg-accent" />}
            <Icon name={zenMode ? 'panelRight' : 'panelFull'} size={17} />
          </button>

          <button
            type="button"
            onClick={onToggleTheme}
            aria-label={theme === 'dark' ? 'Switch to Archive theme' : 'Switch to Monolith theme'}
            title={theme === 'dark' ? 'Switch to Archive (light)' : 'Switch to Monolith (dark)'}
            className="hidden w-14 cursor-pointer items-center justify-center text-foreground-muted transition-colors hover:bg-surface-raised hover:text-foreground md:flex"
          >
            <Icon name={theme === 'dark' ? 'sun' : 'moon'} size={17} />
          </button>

          <div className="flex w-14 items-stretch justify-center">{menu}</div>
        </div>
      </div>
    </header>
  )
}
