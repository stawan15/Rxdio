import type { ReactNode } from 'react'
import { BrandMark } from './BrandMark'
import { CountryTag } from './CountryTag'
import { centroidOf } from '../lib/centroids'
import { Icon } from './icons'

type Props = {
  country: { code: string; name: string }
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
    <div aria-hidden="true" className="dial-rule pointer-events-none absolute inset-x-0 bottom-0 h-3 opacity-75">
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

export function Header({ country, onOpenPicker, onShuffle, shuffling, onSignIn, menu }: Props) {
  return (
    <header className="relative z-30 flex h-[calc(60px+env(safe-area-inset-top))] shrink-0 items-center gap-2 border-b border-border bg-surface px-3 pt-[env(safe-area-inset-top)] md:h-[calc(64px+env(safe-area-inset-top))] md:gap-3 md:px-6">
      <div className="flex shrink-0 items-center gap-2.5">
        <BrandMark className="size-9" />
        <span className="hidden font-serif text-[1.15rem] font-semibold tracking-tight md:inline">Rxdio</span>
      </div>

      <button
        type="button"
        onClick={onOpenPicker}
        aria-label="Choose a country"
        className="flex h-11 min-w-0 flex-1 cursor-pointer items-center gap-2.5 rounded-lg border border-border bg-surface-raised px-3.5 text-left transition-colors hover:border-foreground-muted active:translate-y-px md:max-w-sm md:flex-none md:basis-80"
      >
        <Icon name="search" size={16} className="shrink-0 text-foreground-muted" />
        <CountryTag code={country.code} className="text-foreground" />
        <span className="min-w-0 flex-1 truncate text-sm font-medium">{country.name}</span>
        <kbd className="hidden rounded-[4px] border border-border bg-surface-muted px-1.5 py-0.5 font-mono text-[0.62rem] text-foreground-muted md:inline">⌘K</kbd>
      </button>

      <div className="hidden flex-1 md:block" />

      <button
        type="button"
        onClick={onShuffle}
        disabled={shuffling}
        aria-label="Play a random station"
        className="flex h-11 shrink-0 cursor-pointer items-center justify-center gap-2 rounded-lg border border-black/20 bg-accent px-5 font-mono text-[0.68rem] font-semibold uppercase tracking-[0.14em] text-accent-fg shadow-[0_2px_0_rgba(0,0,0,0.35)] transition-[filter,transform,box-shadow] hover:brightness-110 active:translate-y-[1px] active:shadow-none disabled:opacity-60 max-md:hidden"
      >
        <Icon name="scan" size={17} className={shuffling ? 'animate-spin' : undefined} />
        Scan
      </button>
      {onSignIn && (
        <button
          type="button"
          onClick={onSignIn}
          className="hidden h-11 shrink-0 cursor-pointer items-center rounded-lg border border-border bg-surface-raised px-5 text-sm font-medium transition-colors hover:border-foreground-muted active:translate-y-px md:flex"
        >
          Sign in
        </button>
      )}
      {menu}
      <DialRule code={country.code} />
    </header>
  )
}
