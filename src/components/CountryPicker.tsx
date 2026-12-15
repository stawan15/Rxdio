import { useState } from 'react'
import { centroidOf } from '../lib/centroids'
import { cn } from '../lib/cn'
import { countryName, isExactCountryMatch, localCountryName, matchesCountry } from '../lib/country'
import { solarPhaseAt } from '../lib/sun'
import type { Country } from '../services/radioApi'
import { CountryTag } from './CountryTag'
import { Dialog } from './Dialog'
import { Icon } from './icons'

const POPULAR = 8

type Props = {
  open: boolean
  countries: Country[]
  selectedCode: string
  onSelect: (code: string) => void
  onClose: () => void
}

export function CountryPicker({ open, countries, selectedCode, onSelect, onClose }: Props) {
  const [query, setQuery] = useState('')
  const q = query.trim()

  const results = countries
    .map(c => ({ ...c, label: countryName(c.code, c.name) }))
    .filter(c => matchesCountry(c.code, c.label, q))

  const byName = (a: { label: string }, b: { label: string }) => a.label.localeCompare(b.label)
  const popular = q ? [] : results.slice(0, POPULAR)
  const rest = [...(q ? results : results.slice(POPULAR))].sort((a, b) => Number(isExactCountryMatch(b.code, q)) - Number(isExactCountryMatch(a.code, q)) || byName(a, b))

  const pick = (code: string) => { onSelect(code); setQuery(''); onClose() }

  const popularCard = (c: (typeof results)[number]) => {
    const selected = c.code === selectedCode
    const centroid = centroidOf(c.code)
    const phase = centroid ? solarPhaseAt(centroid) : null
    return (
      <li key={c.code}>
        <button
          type="button"
          onClick={() => pick(c.code)}
          className={cn(
            'group flex min-h-[68px] w-full cursor-pointer flex-col justify-between rounded-2xl border p-3 text-left transition-all',
            selected
              ? 'border-accent/60 bg-selected'
              : 'border-border/80 bg-surface-muted/45 hover:border-foreground-muted/40 hover:bg-surface-muted/85',
          )}
        >
          <div className="flex w-full items-center justify-between gap-2">
            <CountryTag code={c.code} className={cn(selected && 'border-accent/50 text-accent')} />
            <div className="flex items-center gap-1.5 font-mono text-[0.58rem] tabular-nums text-foreground-muted">
              {phase && <Icon name={phase === 'day' ? 'sun' : phase === 'twilight' ? 'twilight' : 'moon'} size={11} className="text-accent" />}
              <span>{c.stationcount}</span>
            </div>
          </div>
          <span className="mt-2 block truncate font-serif text-[1rem] font-semibold leading-tight tracking-tight text-foreground group-hover:text-accent">
            {c.label}
          </span>
        </button>
      </li>
    )
  }

  const row = (c: (typeof results)[number]) => {
    const local = localCountryName(c.code)
    const selected = c.code === selectedCode
    return (
      <li key={c.code}>
        <button
          type="button"
          onClick={() => pick(c.code)}
          className={cn(
            'flex min-h-13 w-full cursor-pointer items-center gap-3 rounded-xl px-2.5 text-left transition-colors hover:bg-surface-muted/75',
            selected && 'bg-selected ring-1 ring-accent/35',
          )}
        >
          <CountryTag code={c.code} className={cn('w-9', selected && 'border-accent/50 text-accent')} />
          <span className="min-w-0 flex-1 truncate font-sans text-[0.94rem] font-semibold tracking-tight text-foreground">
            {c.label}
            {local && local !== c.label && <span className="ml-2 text-xs font-normal text-foreground-muted">{local}</span>}
          </span>
          <span className="font-mono text-[0.64rem] tabular-nums text-foreground-muted">{c.stationcount}</span>
          {selected && <Icon name="check" size={17} className="text-accent" />}
        </button>
      </li>
    )
  }

  const heading = (text: string) => (
    <h3 className="flex items-center gap-3 px-1 pb-2 pt-4 font-mono text-[0.6rem] font-semibold uppercase tracking-[0.18em] text-foreground-muted">
      <span>{text}</span>
      <span className="h-px flex-1 bg-border/70" />
    </h3>
  )

  return (
    <Dialog open={open} onClose={onClose} title="Tune a destination">
      <form
        onSubmit={e => { e.preventDefault(); const first = q ? rest[0] : (popular[0] ?? rest[0]); if (first) pick(first.code) }}
        className="sticky top-0 z-10 -mx-5 bg-surface-raised/95 px-5 pb-3 pt-1 backdrop-blur-md md:-mx-6 md:px-6"
      >
        <label className="flex h-12 items-center gap-3 rounded-2xl border border-border bg-surface-muted/70 px-3.5 transition-colors focus-within:border-accent focus-within:bg-surface-raised">
          <Icon name="search" size={16} className="shrink-0 text-foreground-muted" />
          <input
            autoFocus
            type="search"
            value={query}
            onChange={e => setQuery(e.target.value)}
            placeholder="Search country, ISO code, or nickname…"
            aria-label="Search countries"
            className="h-full min-w-0 flex-1 bg-transparent text-base font-medium outline-none placeholder:text-foreground-muted/70 md:text-[0.95rem]"
          />
          <kbd className="hidden rounded-md border border-border bg-surface-raised px-1.5 py-0.5 font-mono text-[0.58rem] text-foreground-muted md:inline">
            ↵
          </kbd>
        </label>
      </form>

      {countries.length === 0 && <p className="py-8 text-center text-sm text-foreground-muted">Country list unavailable. Check your connection.</p>}
      {countries.length > 0 && results.length === 0 && <p className="py-8 text-center text-sm text-foreground-muted">No destinations match “{query}”.</p>}

      {popular.length > 0 && (
        <section>
          {heading('Popular signals')}
          <ul className="grid grid-cols-2 gap-2">{popular.map(popularCard)}</ul>
        </section>
      )}
      {rest.length > 0 && (
        <section>
          {!q && heading('All countries')}
          <ul className="space-y-0.5">{rest.map(row)}</ul>
        </section>
      )}
    </Dialog>
  )
}
