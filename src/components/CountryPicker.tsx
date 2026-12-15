import { useState } from 'react'
import { cn } from '../lib/cn'
import { countryName, isExactCountryMatch, localCountryName, matchesCountry } from '../lib/country'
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

  // Without a query, offer a short "popular" chunk first, then everything A–Z, instead of one long list
  const byName = (a: { label: string }, b: { label: string }) => a.label.localeCompare(b.label)
  const popular = q ? [] : results.slice(0, POPULAR)
  const rest = [...(q ? results : results.slice(POPULAR))].sort((a, b) => Number(isExactCountryMatch(b.code, q)) - Number(isExactCountryMatch(a.code, q)) || byName(a, b))

  const pick = (code: string) => { onSelect(code); setQuery(''); onClose() }

  const row = (c: (typeof results)[number]) => {
    const local = localCountryName(c.code)
    return (
      <li key={c.code}>
        <button
          type="button"
          onClick={() => pick(c.code)}
          className={cn('flex min-h-14 w-full cursor-pointer items-center gap-3 rounded-lg px-2.5 text-left transition-colors hover:bg-surface-muted', c.code === selectedCode && 'bg-selected')}
        >
          <CountryTag code={c.code} className="w-9" />
          <span className="min-w-0 flex-1 truncate font-serif text-[1.05rem] font-semibold tracking-tight">
            {c.label}
            {local && local !== c.label && <span className="ml-2 font-sans text-xs font-normal text-foreground-muted">{local}</span>}
          </span>
          <span className="font-mono text-[0.66rem] tabular-nums text-foreground-muted">{c.stationcount}</span>
          {c.code === selectedCode && <Icon name="check" size={17} className="text-accent" />}
        </button>
      </li>
    )
  }

  const heading = (text: string) => (
    <h3 className="flex items-center gap-3 px-2 pb-1 pt-4 font-mono text-[0.62rem] font-semibold uppercase tracking-[0.2em] text-foreground-muted">
      <span>{text}</span>
      <span className="h-px flex-1 bg-border" />
    </h3>
  )

  return (
    <Dialog open={open} onClose={onClose} title="Tune a country">
      <form onSubmit={e => { e.preventDefault(); const first = popular[0] ?? rest[0]; if (first) pick((q ? rest[0] : first).code) }} className="sticky top-0 z-10 -mx-5 bg-surface-raised px-5 pb-2 md:-mx-6 md:px-6">
        <label className="flex h-12 items-center gap-2.5 border-b border-border transition-colors focus-within:border-accent">
          <span className="shrink-0 font-mono text-[0.55rem] font-semibold uppercase tracking-[0.18em] text-foreground-muted">Search</span>
          <input
            autoFocus
            type="search"
            value={query}
            onChange={e => setQuery(e.target.value)}
            placeholder="country, code or nickname"
            aria-label="Search countries"
            className="h-full min-w-0 flex-1 bg-transparent text-base font-medium outline-none placeholder:text-foreground-muted/60 md:text-lg"
          />
          <Icon name="search" size={16} className="shrink-0 text-foreground-muted" />
        </label>
      </form>

      {countries.length === 0 && <p className="py-8 text-center text-sm text-foreground-muted">Country list unavailable. Check your connection.</p>}
      {countries.length > 0 && results.length === 0 && <p className="py-8 text-center text-sm text-foreground-muted">No countries match “{query}”.</p>}

      {popular.length > 0 && <section>{heading('Popular')}<ul>{popular.map(row)}</ul></section>}
      {rest.length > 0 && <section>{!q && heading('All countries')}<ul>{rest.map(row)}</ul></section>}
    </Dialog>
  )
}
