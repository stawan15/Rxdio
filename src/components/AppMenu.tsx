import { useEffect, useState } from 'react'
import { cn } from '../lib/cn'
import { THEME_SWATCH, THEMES, type ThemeMode } from '../theme'
import { Icon, type IconName } from './icons'
import { IconButton } from './IconButton'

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
      className="flex h-12 w-full cursor-pointer items-center gap-3 rounded-xl px-3 text-left text-sm font-medium transition-colors hover:bg-surface-muted"
    >
      <Icon name={icon} size={19} className="text-foreground-muted" /> {label}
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
          className="flex size-11 cursor-pointer items-center justify-center rounded-lg border border-border bg-surface-raised transition-colors hover:border-foreground-muted active:translate-y-px"
        >
          <span className="flex size-7 items-center justify-center rounded-[4px] bg-accent font-mono text-[0.72rem] font-semibold uppercase text-accent-fg">{email[0]}</span>
        </button>
      ) : (
        <IconButton icon="menu" label="Menu" onClick={() => setOpen(v => !v)} aria-expanded={open} />
      )}
      {open && (
        <>
          <button type="button" aria-label="Close menu" tabIndex={-1} className="fixed inset-0 z-40 cursor-default" onClick={() => setOpen(false)} />
          <div className="absolute right-0 top-[calc(100%+10px)] z-50 w-72 animate-fade-in overflow-hidden rounded-xl border border-border bg-surface-raised p-2 shadow-dropdown">
            <div className="flex items-center justify-between px-2 pb-2 pt-1 font-mono text-[0.56rem] font-semibold uppercase tracking-[0.2em] text-foreground-muted">
              <span>Control panel</span>
              <span className="text-accent-3">Rx</span>
            </div>
            <fieldset className="m-0 grid grid-cols-2 gap-1 rounded-xl border-0 bg-surface-muted p-1">
              <legend className="sr-only">Theme</legend>
              {THEMES.map(t => (
                <button
                  key={t.mode}
                  type="button"
                  aria-pressed={theme === t.mode}
                  onClick={() => onTheme(t.mode)}
                  className={cn(
                    'flex h-11 cursor-pointer items-center justify-center gap-2 rounded-lg font-mono text-[0.66rem] font-semibold uppercase tracking-[0.12em] transition-colors',
                    theme === t.mode ? 'bg-surface-raised text-foreground shadow-sm' : 'text-foreground-muted hover:text-foreground',
                  )}
                >
                  <span
                    className="size-3.5 rounded-[3px] border border-foreground-muted/40"
                    style={{ background: `linear-gradient(135deg, ${THEME_SWATCH[t.mode][0]} 50%, ${THEME_SWATCH[t.mode][1]} 50%)` }}
                  />
                  {t.label}
                </button>
              ))}
            </fieldset>
            <div className="mt-2 border-t border-border pt-2">
              {email && <p className="truncate px-3 pb-1 pt-1 font-mono text-[0.64rem] text-foreground-muted">{email}</p>}
              {email && item('list', 'Playlists', onPlaylists)}
              {canInstall && item('download', 'Install app', onInstall)}
              {showIosHint && <p className="px-3 py-2 text-xs text-foreground-muted">Install: tap Share, then “Add to Home Screen”.</p>}
              {email ? item('logout', 'Sign out', onSignOut) : item('user', 'Sign in', onSignIn)}
            </div>
            <p className="mt-1 border-t border-border px-2 pb-1 pt-2.5 font-mono text-[0.5rem] font-medium uppercase tracking-[0.2em] text-foreground-muted">
              Rxdio / Shortwave Atlas / Vol. 02
            </p>
          </div>
        </>
      )}
    </div>
  )
}
