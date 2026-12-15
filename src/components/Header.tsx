import { type ReactNode, useEffect, useState } from 'react'
import { BrandMark } from './BrandMark'
import { CountryTag } from './CountryTag'
import { centroidOf } from '../lib/centroids'
import { formatCoord } from '../lib/coord'
import type { ThemeMode } from '../theme'
import { Icon } from './icons'

type Props = {
  country: { code: string; name: string }
  stationCount?: number
  theme: ThemeMode
  onOpenPicker: () => void
  onShuffle: () => void
  shuffling: boolean
  /** Shown to guests on desktop; phones use the heart/menu prompts */
  onSignIn?: () => void
  menu: ReactNode
}

/** A tuning scale along the header edge; the dark-green needle sits at the selected country's longitude. */
function DialRule({ code }: { code: string }) {
  const lon = centroidOf(code)?.[1]
  return (
    <div aria-hidden="true" className="dial-rule pointer-events-none absolute inset-x-0 bottom-0 h-3">
      {lon !== undefined && (
        <span
          className="absolute bottom-0 top-0 w-[2px] -translate-x-1/2 bg-accent"
          style={{ left: `${((lon + 180) / 360) * 100}%`, transition: 'left 0.9s cubic-bezier(0.2, 0.8, 0.2, 1)' }}
        >
          <span className="absolute -top-0.5 left-1/2 size-1.5 -translate-x-1/2 rotate-45 bg-accent" />
        </span>
      )}
    </div>
  )
}

function utcClock(date = new Date()) {
  return date.toISOString().slice(11, 19)
}

export function Header({ country, stationCount, theme, onOpenPicker, onShuffle, shuffling, onSignIn, menu }: Props) {
  const [clock, setClock] = useState(() => utcClock())
  useEffect(() => {
    const id = setInterval(() => setClock(utcClock()), 1000)
    return () => clearInterval(id)
  }, [])

  return (
    <header className="relative z-30 shrink-0 bg-surface">
      {/* live telemetry strip */}
      <div className="flex h-6 items-center gap-3 overflow-hidden border-b border-border/70 px-3 font-mono text-[0.54rem] font-medium uppercase tracking-[0.18em] text-foreground-muted md:px-6">
        <span className="flex shrink-0 items-center gap-1.5 text-foreground">
          <span aria-hidden="true" className="size-1 animate-lamp rounded-full bg-accent" />
          Live
        </span>
        <span className="hidden shrink-0 sm:inline">Rxdio / Shortwave Atlas</span>
        <span className="truncate">{formatCoord(country.code)}</span>
        <span className="ml-auto hidden shrink-0 items-center gap-1.5 tabular-nums md:flex">
          <span aria-hidden="true" className="size-1.5 bg-accent-2" />
          <span className="text-accent">{stationCount !== undefined ? String(stationCount).padStart(3, '0') : '···'} stations</span>
        </span>
        <span className="shrink-0 tabular-nums">UTC {clock}</span>
        <span className="hidden shrink-0 items-center gap-1.5 text-accent lg:flex">
          <span aria-hidden="true" className="size-1.5 bg-accent-3" />
          {theme === 'dark' ? 'Night' : 'Paper'} edition
        </span>
      </div>

      <div className="relative">
        <div className="flex h-[60px] items-center gap-2 px-3 md:h-[68px] md:gap-4 md:px-6">
          <div className="flex shrink-0 items-center gap-2">
            <BrandMark className="size-9 md:size-10" />
            <span className="hidden font-serif text-[1.35rem] font-semibold tracking-tight lg:inline">
              Rxdio<span className="text-accent-3">.</span>
            </span>
          </div>

          {/* the country is the masthead headline and the country picker trigger */}
          <button
            type="button"
            onClick={onOpenPicker}
            aria-label="Choose a country"
            className="group flex min-w-0 flex-1 cursor-pointer items-center gap-2.5 text-left md:gap-3"
          >
            <CountryTag code={country.code} className="hidden text-foreground sm:inline-flex" />
            <span className="min-w-0 flex-1">
              <span className="block truncate font-serif text-[1.6rem] font-semibold leading-none tracking-tight transition-colors group-hover:text-accent md:text-[2.05rem]">
                {country.name}
              </span>
              <span className="mt-1 hidden items-center gap-2 font-mono text-[0.55rem] font-semibold uppercase tracking-[0.18em] text-foreground-muted md:flex">
                <span>Select country</span>
                <span aria-hidden="true">/</span>
                <span>{formatCoord(country.code)}</span>
                <kbd className="rounded-[3px] border border-border px-1.5 py-0.5 text-[0.52rem] font-medium">⌘K</kbd>
              </span>
            </span>
          </button>

          <button
            type="button"
            onClick={onShuffle}
            disabled={shuffling}
            aria-label="Play a random station"
            className="flex h-11 shrink-0 cursor-pointer items-center justify-center gap-2 rounded-lg border border-black/25 bg-accent px-4 font-mono text-[0.66rem] font-semibold uppercase tracking-[0.16em] text-accent-fg shadow-[0_3px_0_rgba(0,0,0,0.35)] transition-[filter,transform,box-shadow] hover:brightness-110 active:translate-y-[1px] active:shadow-none disabled:opacity-60 md:h-12 md:px-6 md:text-[0.7rem] max-md:hidden"
          >
            <Icon name="scan" size={18} className={shuffling ? 'animate-spin' : undefined} />
            Scan
          </button>
          {onSignIn && (
            <button
              type="button"
              onClick={onSignIn}
              className="hidden h-11 shrink-0 cursor-pointer items-center font-mono text-[0.62rem] font-semibold uppercase tracking-[0.16em] text-foreground-muted underline decoration-border underline-offset-4 transition-colors hover:text-foreground md:flex"
            >
              Sign in
            </button>
          )}
          {menu}
        </div>
        <DialRule code={country.code} />
      </div>
    </header>
  )
}
