import { useState } from 'react'
import { cn } from '../lib/cn'
import { signIn } from '../services/auth'
import { Dialog } from './Dialog'

// The server only ever sees a derived key, so the password policy is enforced here
const MIN_PASSWORD = 8
const field = 'h-12 w-full rounded-lg border border-border bg-surface-muted px-4 text-base outline-none transition-colors placeholder:text-foreground-muted focus:border-accent'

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
    // on success useSession() updates and App closes this dialog
  }

  return (
    <Dialog open={open} onClose={onClose} title={mode === 'login' ? 'Sign in' : 'Create account'}>
      <p className="-mt-1 mb-4 text-sm text-foreground-muted">Save stations and build playlists. Listening never needs an account.</p>

      <div className="mb-4 grid grid-cols-2 gap-1 rounded-xl bg-surface-muted p-1">
        {(['login', 'signup'] as const).map(m => (
          <button
            key={m}
            type="button"
            onClick={() => switchMode(m)}
            className={cn('h-11 cursor-pointer rounded-lg text-sm font-semibold transition-colors', mode === m ? 'bg-surface-raised text-foreground shadow-sm' : 'text-foreground-muted hover:text-foreground')}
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
            className="absolute right-0.5 top-1/2 h-11 -translate-y-1/2 cursor-pointer rounded-lg px-3 font-mono text-[0.65rem] font-semibold uppercase tracking-wider text-foreground-muted transition-colors hover:text-foreground"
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
            <p className="px-1 text-xs text-foreground-muted">
              At least {MIN_PASSWORD} characters. There's no password reset yet, so keep it somewhere safe.
            </p>
          </>
        )}
        {message && (
          <p
            role="alert"
            className={cn(
              'rounded-lg border bg-surface-muted px-4 py-3 text-sm text-foreground',
              message.ok ? 'border-accent' : 'border-foreground/40',
            )}
          >
            {message.text}
          </p>
        )}
        <button type="submit" disabled={busy} className="mt-1 h-12 cursor-pointer rounded-lg bg-accent font-semibold text-accent-fg transition-[opacity,transform] hover:opacity-90 active:translate-y-px disabled:opacity-50">
          {busy ? 'Securing your password…' : mode === 'login' ? 'Sign in' : 'Create account'}
        </button>
      </form>
    </Dialog>
  )
}
