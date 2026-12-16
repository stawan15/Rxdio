import { useState } from 'react'
import { cn } from '../lib/cn'
import { signIn } from '../services/auth'
import { Dialog } from './Dialog'

const MIN_PASSWORD = 8
const field = 'h-11 w-full rounded-[2px] border border-border bg-surface px-3.5 text-base outline-none transition-colors placeholder:text-foreground-muted focus:border-accent'

export function AuthDialog({ open, onClose }: { open: boolean; onClose: () => void }) {
  const [mode, setMode] = useState<'login' | 'signup'>('login')
  const [busy, setBusy] = useState(false)
  const [email, setEmail] = useState('')
  const [password, setPassword] = useState('')
  const [confirm, setConfirm] = useState('')
  const [showPassword, setShowPassword] = useState(false)
  const [message, setMessage] = useState<{ text: string; ok: boolean } | null>(null)

  const switchMode = (next: typeof mode) => { setMode(next); setMessage(null); setPassword(''); setConfirm('') }

  const submit = async (e: React.FormEvent) => {
    e.preventDefault()
    setMessage(null)
    if (mode === 'signup' && password !== confirm) { setMessage({ text: 'Passwords do not match.', ok: false }); return }
    setBusy(true)
    const error = await signIn(mode, email, password)
    setBusy(false)
    if (error) setMessage({ text: error, ok: false })
  }

  return (
    <Dialog open={open} onClose={onClose} title={mode === 'login' ? 'Sign in' : 'Create account'}>
      <p className="mb-4 text-sm text-foreground-muted">Save stations and build playlists across devices. Listening never requires an account.</p>

      <div className="mb-4 grid grid-cols-2 gap-1 border border-border bg-surface p-1">
        {(['login', 'signup'] as const).map(m => (
          <button
            key={m}
            type="button"
            onClick={() => switchMode(m)}
            className={cn('h-9 cursor-pointer rounded-[2px] font-mono text-[0.66rem] font-semibold uppercase tracking-[0.14em] transition-colors', mode === m ? 'bg-foreground text-surface' : 'text-foreground-muted hover:text-foreground')}
          >
            {m === 'login' ? 'Sign in' : 'Sign up'}
          </button>
        ))}
      </div>

      <form onSubmit={submit} className="flex flex-col gap-3">
        <input className={field} type="email" placeholder="Email" value={email} onChange={e => setEmail(e.target.value)} required autoComplete="email" />
        <div className="relative">
          <input
            className={cn(field, 'pr-20')}
            type={showPassword ? 'text' : 'password'}
            placeholder="Password"
            value={password}
            onChange={e => setPassword(e.target.value)}
            required
            minLength={MIN_PASSWORD}
            autoComplete={mode === 'login' ? 'current-password' : 'new-password'}
          />
          <button
            type="button"
            onClick={() => setShowPassword(v => !v)}
            aria-pressed={showPassword}
            className="absolute right-1 top-1/2 h-9 -translate-y-1/2 cursor-pointer rounded-[2px] px-3 font-mono text-[0.62rem] font-semibold uppercase tracking-wider text-foreground-muted transition-colors hover:text-foreground"
          >
            {showPassword ? 'Hide' : 'Show'}
          </button>
        </div>
        {mode === 'signup' && (
          <>
            <input
              className={field}
              type={showPassword ? 'text' : 'password'}
              placeholder="Confirm password"
              value={confirm}
              onChange={e => setConfirm(e.target.value)}
              required
              minLength={MIN_PASSWORD}
              autoComplete="new-password"
            />
            <p className="text-xs text-foreground-muted">
              At least {MIN_PASSWORD} characters. There's no password reset yet, so keep it somewhere safe.
            </p>
          </>
        )}
        {message && (
          <p
            role="alert"
            className={cn(
              'rounded-[2px] border bg-surface px-3.5 py-2.5 text-sm text-foreground',
              message.ok ? 'border-accent' : 'border-foreground/40',
            )}
          >
            {message.text}
          </p>
        )}
        <button type="submit" disabled={busy} className="mt-1 h-11 cursor-pointer rounded-[2px] bg-foreground font-mono text-[0.7rem] font-semibold uppercase tracking-[0.16em] text-surface transition-colors hover:bg-accent hover:text-accent-fg active:translate-y-px disabled:opacity-50">
          {busy ? 'Securing your password…' : mode === 'login' ? 'Sign in' : 'Create account'}
        </button>
      </form>
    </Dialog>
  )
}
