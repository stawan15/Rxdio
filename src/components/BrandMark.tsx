import { cn } from '../lib/cn'

const TICKS = Array.from({ length: 24 }, (_, i) => {
  const a = (i * 15 * Math.PI) / 180
  const major = i % 6 === 0
  const r1 = major ? 13.4 : 14.6
  const r2 = 17.2
  return { x1: 20 + r1 * Math.sin(a), y1: 20 - r1 * Math.cos(a), x2: 20 + r2 * Math.sin(a), y2: 20 - r2 * Math.cos(a), major }
})

/** Rx inside a tuning dial with a dark-green signal needle. */
export function BrandMark({ className }: { className?: string }) {
  return (
    <svg viewBox="0 0 40 40" className={cn('shrink-0 text-foreground', className)} aria-hidden="true">
      <circle cx="20" cy="20" r="17.4" fill="none" stroke="currentColor" strokeOpacity="0.28" strokeWidth="1.2" />
      <path d="M27.4 4.2 A17.4 17.4 0 0 1 35.8 12.7" fill="none" stroke="var(--c-accent-3)" strokeWidth="2.2" strokeLinecap="round" />
      <circle cx="20" cy="20" r="12.4" fill="none" stroke="currentColor" strokeOpacity="0.14" strokeWidth="1" />
      {TICKS.map(t => (
        <line
          key={`${t.x1}-${t.y1}`}
          x1={t.x1}
          y1={t.y1}
          x2={t.x2}
          y2={t.y2}
          stroke="currentColor"
          strokeOpacity={t.major ? 0.75 : 0.35}
          strokeWidth={t.major ? 1.5 : 1}
          strokeLinecap="round"
        />
      ))}
      <line x1="20" y1="20" x2="28.2" y2="9.6" stroke="var(--c-accent)" strokeWidth="2.2" strokeLinecap="round" />
      <circle cx="28.2" cy="9.6" r="2" fill="var(--c-accent)" />
      <circle cx="20" cy="20" r="1.5" fill="var(--c-accent-2)" />
      <text x="20" y="27.2" textAnchor="middle" fontSize="11.5" fontWeight="700" fontFamily="Fraunces, Georgia, serif" letterSpacing="-0.4" fill="currentColor">
        Rx
      </text>
    </svg>
  )
}
