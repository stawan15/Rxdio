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
      className="flex h-10 w-full cursor-pointer items-center gap-3 rounded-[2px] px-2.5 text-left text-[0.86rem] font-medium text-foreground transition-colors hover:bg-surface-muted"
    >
      <Icon name={icon} size={16} className="text-foreground-muted" /> {label}
    </button>
  )

  return (
    <div className="relative flex size-full items-stretch justify-center">
      {email ? (
        <button
          type="button"
          aria-label="Account menu"
          aria-expanded={open}
          onClick={() => setOpen(v => !v)}
          className="flex size-full cursor-pointer items-center justify-center transition-colors hover:bg-surface-raised"
        >
          <span className="flex size-7 items-center justify-center rounded-[2px] bg-foreground font-mono text-[0.7rem] font-semibold uppercase text-surface">
            {email[0]}
          </span>
        </button>
      ) : (
        <button
          type="button"
          aria-label="Menu"
          aria-expanded={open}
          onClick={() => setOpen(v => !v)}
          className={cn(
            'flex size-full cursor-pointer items-center justify-center text-foreground transition-colors hover:bg-surface-raised',
            open && 'bg-surface-raised text-accent',
          )}
        >
          <Icon name="menu" size={19} />
        </button>
      )}
      {open && (
        <>
          <button type="button" aria-label="Close menu" tabIndex={-1} className="fixed inset-0 z-40 cursor-default" onClick={() => setOpen(false)} />
          <div className="absolute right-0 top-[calc(100%+1px)] z-50 w-72 animate-fade-in overflow-hidden rounded-[3px] border border-border bg-surface-raised p-2.5 shadow-dropdown">
            <p className="px-1.5 pb-1.5 font-mono text-[0.56rem] font-semibold uppercase tracking-[0.2em] text-foreground-muted">
              Finish
            </p>
            <fieldset className="m-0 grid grid-cols-2 gap-1 border border-border bg-surface p-1">
              <legend className="sr-only">Theme</legend>
              {THEMES.map(t => (
                <button
                  key={t.mode}
                  type="button"
                  aria-pressed={theme === t.mode}
                  onClick={() => onTheme(t.mode)}
                  className={cn(
                    'flex h-9 cursor-pointer items-center justify-center gap-2 rounded-[2px] font-mono text-[0.62rem] font-semibold uppercase tracking-[0.14em] transition-colors',
                    theme === t.mode ? 'bg-foreground text-surface' : 'text-foreground-muted hover:bg-surface-muted hover:text-foreground',
                  )}
                >
                  <span
                    className="size-3 border border-current/30"
                    style={{ background: `linear-gradient(135deg, ${THEME_SWATCH[t.mode][0]} 50%, ${THEME_SWATCH[t.mode][1]} 50%)` }}
                  />
                  {t.label}
                </button>
              ))}
            </fieldset>
            <div className="mt-2.5 border-t border-border pt-2">
              {email && <p className="truncate px-2.5 pb-1.5 pt-0.5 font-mono text-[0.62rem] text-foreground-muted">{email}</p>}
              {email && item('list', 'Playlists', onPlaylists)}
              {canInstall && item('download', 'Install app', onInstall)}
              {showIosHint && <p className="px-2.5 py-2 text-xs text-foreground-muted">Install: tap Share, then “Add to Home Screen”.</p>}
              {email ? item('logout', 'Sign out', onSignOut) : item('user', 'Sign in', onSignIn)}
            </div>
            <div className="mt-2 hidden border-t border-border px-2.5 pt-2 font-mono text-[0.54rem] uppercase tracking-[0.14em] text-foreground-muted md:flex md:items-center md:justify-between">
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
