import type { ReactNode } from 'react'
import { BrandMark } from './BrandMark'
import { centroidOf } from '../lib/centroids'
import { Icon } from './icons'

type Props = {
  country: { code: string; name: string }
  onOpenPicker: () => void
  onShuffle: () => void
  shuffling: boolean
  menu: ReactNode
}

/** A single hairline tick at the selected country's longitude. */
function DialRule({ code }: { code: string }) {
  const lon = centroidOf(code)?.[1]
  return (
    <div aria-hidden="true" className="pointer-events-none absolute inset-x-0 bottom-0 h-px">
      {lon !== undefined && (
        <span
          className="absolute -top-1.5 h-3 w-[3px] -translate-x-1/2 rounded-full bg-accent"
          style={{ left: `${((lon + 180) / 360) * 100}%`, transition: 'left 0.9s cubic-bezier(0.2, 0.8, 0.2, 1)' }}
        />
      )}
    </div>
  )
}

export function Header({ country, onOpenPicker, onShuffle, shuffling, menu }: Props) {
  return (
    <header className="relative z-30 flex h-[64px] shrink-0 items-center gap-3 border-b border-border/60 bg-surface px-4 pt-[env(safe-area-inset-top)] md:h-[76px] md:gap-5 md:px-8">
      <div className="flex shrink-0 items-center gap-2.5">
        <BrandMark className="size-8 md:size-9" />
        <span className="hidden font-serif text-[1.25rem] font-semibold tracking-tight md:inline">Rxdio</span>
      </div>

      <button
        type="button"
        onClick={onOpenPicker}
        aria-label="Choose a country"
        className="group flex h-12 min-w-0 flex-1 cursor-pointer items-center text-left"
      >
        <span className="truncate font-serif text-[1.75rem] font-semibold leading-none tracking-tight transition-colors group-hover:text-accent md:text-[2.5rem]">
          {country.name}
        </span>
      </button>

      <button
        type="button"
        onClick={onShuffle}
        disabled={shuffling}
        aria-label="Play a random station"
        className="flex h-11 shrink-0 cursor-pointer items-center justify-center gap-2 rounded-lg bg-accent px-4 font-mono text-[0.65rem] font-semibold uppercase tracking-[0.14em] text-accent-fg transition-[opacity,transform] hover:opacity-90 active:scale-95 disabled:opacity-60 md:px-5 max-md:hidden"
      >
        <Icon name="scan" size={17} className={shuffling ? 'animate-spin' : undefined} />
        Scan
      </button>
      {menu}
      <DialRule code={country.code} />
    </header>
  )
}
