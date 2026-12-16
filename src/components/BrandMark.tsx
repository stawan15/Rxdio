import { cn } from '../lib/cn'

/** Swiss architectural square monogram with corner registration ticks and a single crimson status diode. */
export function BrandMark({ className, active = false }: { className?: string; active?: boolean }) {
  return (
    <svg viewBox="0 0 36 36" className={cn('shrink-0 text-foreground', className)} aria-hidden="true">
      <rect x="1" y="1" width="34" height="34" fill="none" stroke="currentColor" strokeOpacity="0.26" strokeWidth="1.2" />
      <line x1="1" y1="18" x2="4.5" y2="18" stroke="currentColor" strokeOpacity="0.5" strokeWidth="1" />
      <line x1="31.5" y1="18" x2="35" y2="18" stroke="currentColor" strokeOpacity="0.5" strokeWidth="1" />
      <line x1="18" y1="1" x2="18" y2="4.5" stroke="currentColor" strokeOpacity="0.5" strokeWidth="1" />
      <line x1="18" y1="31.5" x2="18" y2="35" stroke="currentColor" strokeOpacity="0.5" strokeWidth="1" />
      <rect x="27.5" y="4.5" width="4" height="4" fill="var(--c-accent)" opacity={active ? 1 : 0.85} />
      <text x="17.5" y="23.5" textAnchor="middle" fontSize="14.5" fontWeight="700" fontFamily="Fraunces, Georgia, serif" letterSpacing="-0.6" fill="currentColor">
        Rx
      </text>
    </svg>
  )
}
