import { cn } from '../lib/cn'

const TICKS = Array.from({ length: 24 }, (_, i) => {
  const a = (i * 15 * Math.PI) / 180
  const major = i % 6 === 0
  const r1 = major ? 13.4 : 15
  const r2 = 17.6
  return { x1: 20 + r1 * Math.sin(a), y1: 20 - r1 * Math.cos(a), x2: 20 + r2 * Math.sin(a), y2: 20 - r2 * Math.cos(a), major }
})

/** Precision world-band tuning dial mark with a luminous signal needle. */
export function BrandMark({ className, active = false }: { className?: string; active?: boolean }) {
  return (
    <svg viewBox="0 0 40 40" className={cn('shrink-0 text-foreground', className)} aria-hidden="true">
      <circle cx="20" cy="20" r="17.8" fill="none" stroke="currentColor" strokeOpacity="0.22" strokeWidth="1.2" />
      <circle cx="20" cy="20" r="12.2" fill="none" stroke="currentColor" strokeOpacity="0.12" strokeWidth="1" />
      <path d="M 7.5 14.5 A 13.6 13.6 0 0 1 14.5 7.5" fill="none" stroke="var(--c-accent)" strokeWidth="2" strokeLinecap="round" strokeOpacity={active ? 1 : 0.8} />
      {TICKS.map(t => (
        <line
          key={`${t.x1}-${t.y1}`}
          x1={t.x1}
          y1={t.y1}
          x2={t.x2}
          y2={t.y2}
          stroke="currentColor"
          strokeOpacity={t.major ? 0.72 : 0.28}
          strokeWidth={t.major ? 1.4 : 0.9}
          strokeLinecap="round"
        />
      ))}
      <line x1="20" y1="20" x2="29" y2="11" stroke="var(--c-accent)" strokeWidth="2.1" strokeLinecap="round" />
      <circle cx="29" cy="11" r="2.2" fill="var(--c-accent)" />
      <circle cx="20" cy="20" r="1.4" fill="currentColor" />
      <text x="20" y="27.2" textAnchor="middle" fontSize="11.2" fontWeight="700" fontFamily="Fraunces, Georgia, serif" letterSpacing="-0.4" fill="currentColor">
        Rx
      </text>
    </svg>
  )
}
