import { cn } from '../lib/cn'

const BARS = [0, 1, 2, 3]

export function EqBars({ playing = true, className }: { playing?: boolean; className?: string }) {
  return (
    <span className={cn('inline-flex h-3.5 shrink-0 items-end gap-[2px]', className)} aria-hidden="true">
      {BARS.map(i => (
        <span
          key={i}
          className="h-full w-[2.5px] origin-bottom rounded-full bg-accent"
          style={{
            transform: playing ? undefined : 'scaleY(0.24)',
            animation: playing ? `eq ${0.46 + i * 0.12}s ease-in-out infinite alternate` : undefined,
            animationDelay: playing ? `${-i * 0.11}s` : undefined,
          }}
        />
      ))}
    </span>
  )
}
