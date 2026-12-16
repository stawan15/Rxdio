import { cn } from '../lib/cn'

/** ISO code as a crisp architectural mono callsign tag. */
export function CountryTag({ code, className }: { code: string; className?: string }) {
  return (
    <span
      aria-hidden="true"
      className={cn(
        'inline-flex h-5 min-w-7 shrink-0 items-center justify-center rounded-[2px] border border-border bg-surface-muted px-1.5 font-mono text-[0.58rem] font-semibold uppercase leading-none tracking-[0.14em] text-foreground-muted transition-colors',
        className,
      )}
    >
      {code || '··'}
    </span>
  )
}
