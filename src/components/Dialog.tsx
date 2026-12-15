import { useEffect, type ReactNode } from 'react'
import { Icon } from './icons'

type Props = { open: boolean; onClose: () => void; title: string; children: ReactNode }

/** Frosted bottom sheet on phones, sculpted modal on desktop. */
export function Dialog({ open, onClose, title, children }: Props) {
  useEffect(() => {
    if (!open) return
    const onKey = (e: KeyboardEvent) => { if (e.key === 'Escape') onClose() }
    window.addEventListener('keydown', onKey)
    return () => window.removeEventListener('keydown', onKey)
  }, [open, onClose])

  if (!open) return null
  return (
    <div className="fixed inset-0 z-60 flex items-end justify-center md:items-center md:p-4">
      <button type="button" aria-label="Close dialog" tabIndex={-1} onClick={onClose} className="absolute inset-0 cursor-default bg-black/60 backdrop-blur-sm" />
      <div
        role="dialog"
        aria-modal="true"
        aria-label={title}
        className="relative flex max-h-[86dvh] w-full animate-slide-up flex-col overflow-hidden rounded-t-3xl border border-border bg-surface-raised shadow-panel md:max-w-lg md:rounded-3xl"
      >
        <span aria-hidden="true" className="absolute inset-x-0 top-0 h-[2px] bg-gradient-to-r from-transparent via-accent to-transparent" />
        <div className="mx-auto mt-2.5 h-1 w-10 shrink-0 rounded-full bg-foreground/20 md:hidden" />
        <div className="flex shrink-0 items-center justify-between px-5 pb-3 pt-4 md:px-6 md:pt-6">
          <h2 className="font-serif text-[1.6rem] font-semibold tracking-tight text-foreground">{title}</h2>
          <button
            type="button"
            onClick={onClose}
            aria-label="Close"
            className="flex size-10 items-center justify-center rounded-xl border border-border/80 bg-surface-muted/70 text-foreground transition-colors hover:bg-surface-muted"
          >
            <Icon name="close" size={17} />
          </button>
        </div>
        <div className="scrollbar-hide min-h-0 flex-1 overflow-y-auto px-5 pb-[max(1.25rem,env(safe-area-inset-bottom))] md:px-6">{children}</div>
      </div>
    </div>
  )
}
