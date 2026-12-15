import { useEffect, useState } from 'react'
import { cn } from '../lib/cn'
import { THEME_SWATCH, THEMES, type ThemeMode } from '../theme'
import { Icon, type IconName } from './icons'

type Props = {
  theme: ThemeMode
  onTheme: (mode: ThemeMode) => void
  email?: string
  onSignIn: () => void
  onSignOut: () => void
  onPlaylists: () => void
  canInstall: boolean
  onInstall: () => void
  showIosHint: boolean
}

export function AppMenu({ theme, onTheme, email, onSignIn, onSignOut, onPlaylists, canInstall, onInstall, showIosHint }: Props) {
  const [open, setOpen] = useState(false)

  useEffect(() => {
    if (!open) return
    const onKey = (e: KeyboardEvent) => { if (e.key === 'Escape') setOpen(false) }
    window.addEventListener('keydown', onKey)
    return () => window.removeEventListener('keydown', onKey)
  }, [open])

  const item = (icon: IconName, label: string, action: () => void) => (
    <button
      type="button"
      onClick={() => { setOpen(false); action() }}
      className="flex h-11 w-full cursor-pointer items-center gap-3 rounded-xl px-3 text-left text-sm font-medium transition-colors hover:bg-surface-muted"
    >
      <Icon name={icon} size={18} className="text-foreground-muted" /> {label}
    </button>
  )

  return (
    <div className="relative">
      {email ? (
        <button
          type="button"
          aria-label="Account menu"
          aria-expanded={open}
          onClick={() => setOpen(v => !v)}
          className="flex size-10 cursor-pointer items-center justify-center rounded-xl transition-colors hover:bg-surface-muted active:scale-95"
        >
          <span className="flex size-7 items-center justify-center rounded-lg bg-accent font-mono text-[0.72rem] font-semibold uppercase text-accent-fg">{email[0]}</span>
        </button>
      ) : (
        <button
          type="button"
          aria-label="Menu"
          aria-expanded={open}
          onClick={() => setOpen(v => !v)}
          className="flex size-10 cursor-pointer items-center justify-center rounded-xl text-foreground transition-colors hover:bg-surface-muted active:scale-95"
        >
          <Icon name="menu" size={20} />
        </button>
      )}
      {open && (
        <>
          <button type="button" aria-label="Close menu" tabIndex={-1} className="fixed inset-0 z-40 cursor-default" onClick={() => setOpen(false)} />
          <div className="glass-dock absolute right-0 top-[calc(100%+12px)] z-50 w-72 animate-fade-in overflow-hidden rounded-2xl p-2.5">
            <p className="px-2 pb-1.5 font-mono text-[0.58rem] font-semibold uppercase tracking-[0.18em] text-foreground-muted">Appearance</p>
            <fieldset className="m-0 grid grid-cols-2 gap-1.5 rounded-xl border-0 bg-surface-muted/75 p-1">
              <legend className="sr-only">Theme</legend>
              {THEMES.map(t => (
                <button
                  key={t.mode}
                  type="button"
                  aria-pressed={theme === t.mode}
                  onClick={() => onTheme(t.mode)}
                  className={cn(
                    'flex h-10 cursor-pointer items-center justify-center gap-2 rounded-lg font-mono text-[0.64rem] font-semibold uppercase tracking-[0.12em] transition-all',
                    theme === t.mode ? 'bg-surface-raised text-foreground shadow-sm ring-1 ring-border' : 'text-foreground-muted hover:text-foreground',
                  )}
                >
                  <span
                    className="size-3.5 rounded-full border border-foreground-muted/30"
                    style={{ background: `linear-gradient(135deg, ${THEME_SWATCH[t.mode][0]} 50%, ${THEME_SWATCH[t.mode][1]} 50%)` }}
                  />
                  {t.label}
                </button>
              ))}
            </fieldset>
            <div className="mt-2.5 border-t border-border/70 pt-2">
              {email && <p className="truncate px-3 pb-1.5 pt-0.5 font-mono text-[0.64rem] text-foreground-muted">{email}</p>}
              {email && item('list', 'Playlists', onPlaylists)}
              {canInstall && item('download', 'Install app', onInstall)}
              {showIosHint && <p className="px-3 py-2 text-xs text-foreground-muted">Install: tap Share, then “Add to Home Screen”.</p>}
              {email ? item('logout', 'Sign out', onSignOut) : item('user', 'Sign in', onSignIn)}
            </div>
            <div className="mt-2 hidden border-t border-border/70 px-3 pt-2 font-mono text-[0.56rem] uppercase tracking-[0.12em] text-foreground-muted md:flex md:items-center md:justify-between">
              <span>Space · Play</span>
              <span>S · Scan</span>
              <span>F · Focus</span>
            </div>
          </div>
        </>
      )}
    </div>
  )
}
