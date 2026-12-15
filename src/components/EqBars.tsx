import { cn } from '../lib/cn'

const BARS = [0, 1, 2, 3, 4]

export function EqBars({ playing = true, className }: { playing?: boolean; className?: string }) {
  return (
    <span className={cn('inline-flex h-3 shrink-0 items-end gap-[2px]', className)} aria-hidden="true">
      {BARS.map(i => (
        <span
          key={i}
          className="w-[2px] rounded-t-[1px] bg-accent"
          style={{
            height: playing ? undefined : 3,
            animation: playing ? `eq ${0.42 + i * 0.11}s ease-in-out infinite alternate` : undefined,
            animationDelay: playing ? `${-i * 0.09}s` : undefined,
          }}
        />
      ))}
    </span>
  )
}
