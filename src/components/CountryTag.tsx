import { cn } from '../lib/cn'

/** ISO code as a small mono frequency tag, in place of a flag emoji. */
export function CountryTag({ code, className }: { code: string; className?: string }) {
  return (
    <span
      aria-hidden="true"
      className={cn(
        'inline-flex h-5 min-w-8 shrink-0 items-center justify-center rounded-[4px] border border-border bg-surface-raised px-1.5 font-mono text-[0.62rem] font-semibold uppercase leading-none tracking-[0.12em] text-foreground-muted',
        className,
      )}
    >
      {code || '··'}
    </span>
  )
}
