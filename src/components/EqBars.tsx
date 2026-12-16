import { cn } from '../lib/cn'

const BARS = ['e0', 'e1', 'e2', 'e3']

export function EqBars({ playing = true, className }: { playing?: boolean; className?: string }) {
  return (
    <span className={cn('inline-flex h-3.5 shrink-0 items-end gap-[2px]', className)} aria-hidden="true">
      {BARS.map((id, i) => (
        <span
          key={id}
          className="h-full w-[2px] origin-bottom bg-accent"
          style={{
            transform: playing ? undefined : 'scaleY(0.22)',
            animation: playing ? `eq ${0.46 + i * 0.12}s ease-in-out infinite alternate` : undefined,
            animationDelay: playing ? `${-i * 0.11}s` : undefined,
          }}
        />
      ))}
    </span>
  )
}
