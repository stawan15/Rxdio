import { type CSSProperties, useEffect, useState } from 'react'
import { cn } from '../lib/cn'

const SW_FREQS = ['05.94', '07.32', '09.58', '11.84', '13.66', '15.22', '17.78', '21.54']

function useScanFreq(active: boolean) {
  const [idx, setIdx] = useState(0)
  useEffect(() => {
    if (!active) return
    const id = setInterval(() => setIdx(i => (i + 1) % SW_FREQS.length), 65)
    return () => clearInterval(id)
  }, [active])
  return SW_FREQS[idx]
}

/** Custom 16x16 precision aperture reticle (four L-brackets + live signal diode). */
function ScanReticle({ scanning, className }: { scanning: boolean; className?: string }) {
  return (
    <svg viewBox="0 0 16 16" width={15} height={15} fill="none" aria-hidden="true" className={cn('shrink-0', className)}>
      <path
        d="M1.5 5V1.5H5M11 1.5h3.5V5M14.5 11v3.5H11M5 14.5H1.5V11"
        stroke="currentColor"
        strokeWidth="1.4"
        strokeLinecap="square"
      />
      <g className={cn('origin-center', scanning && 'animate-spin')} style={{ transformBox: 'fill-box' }}>
        <path d="M8 3.6v2.1M8 10.3v2.1M3.6 8h2.1M10.3 8h2.1" stroke="currentColor" strokeWidth="1.2" strokeLinecap="square" opacity="0.65" />
      </g>
      <rect
        x="6.75"
        y="6.75"
        width="2.5"
        height="2.5"
        fill={scanning ? 'currentColor' : 'var(--c-accent)'}
        className="transition-colors duration-150 group-hover:fill-current"
      />
    </svg>
  )
}

type DesktopProps = {
  onClick: () => void
  shuffling: boolean
  className?: string
}

/**
 * Machined Swiss-hardware split-compartment tuner key.
 * Stark monochrome inverted slab + 3px signal-red left notch + crimson mechanical shutter wipe on hover + etched [S] keycap.
 */
export function ScanButton({ onClick, shuffling, className }: DesktopProps) {
  const freq = useScanFreq(shuffling)

  return (
    <button
      type="button"
      onClick={onClick}
      disabled={shuffling}
      aria-label="Play a random station"
      title="Tune a random station (S)"
      className={cn(
        'group relative inline-flex h-10 shrink-0 cursor-pointer items-stretch overflow-hidden rounded-[2px] border transition-[border-color,transform] duration-100 active:translate-y-px disabled:cursor-wait',
        shuffling
          ? 'border-accent bg-accent text-accent-fg'
          : 'border-foreground bg-foreground text-surface hover:border-accent hover:text-accent-fg',
        className,
      )}
    >
      {/* Left surgical 3px signal bar */}
      <span
        aria-hidden="true"
        className={cn(
          'relative z-20 w-[3px] shrink-0 transition-colors duration-150',
          shuffling ? 'bg-accent-fg/80' : 'bg-accent group-hover:bg-accent-fg/80',
        )}
      />

      {/* Mechanical solid crimson shutter-wipe layer (zero blur, zero glow) */}
      {!shuffling && (
        <span
          aria-hidden="true"
          className="pointer-events-none absolute inset-0 z-0 origin-left scale-x-0 bg-accent transition-transform duration-200 ease-[cubic-bezier(0.16,1,0.3,1)] group-hover:scale-x-100"
        />
      )}

      {/* Primary reticle + telemetry readout */}
      <span className="relative z-10 flex items-center gap-2.5 px-3.5 font-mono text-[0.68rem] font-semibold uppercase tracking-[0.18em] tabular-nums">
        <ScanReticle scanning={shuffling} />
        <span className="min-w-[4.5ch] text-left">{shuffling ? `${freq}` : 'Scan'}</span>
      </span>

      {/* Right etched shortcut compartment */}
      <span
        aria-hidden="true"
        className={cn(
          'relative z-10 flex w-7 items-center justify-center border-l font-mono text-[0.58rem] font-semibold uppercase tracking-normal transition-colors duration-150',
          shuffling
            ? 'border-accent-fg/25 text-accent-fg/80'
            : 'border-surface/20 text-surface/70 group-hover:border-accent-fg/25 group-hover:text-accent-fg/85',
        )}
      >
        {shuffling ? 'MHz' : 'S'}
      </span>

      {/* Active carrier sweep rail along bottom edge while seeking */}
      {shuffling && (
        <span aria-hidden="true" className="pointer-events-none absolute inset-x-0 bottom-0 z-20 h-[2px] overflow-hidden bg-accent-fg/20">
          <span className="block h-full w-1/3 bg-accent-fg" style={{ animation: 'carrier-scan 0.75s linear infinite' }} />
        </span>
      )}
    </button>
  )
}

type MobileProps = {
  onClick: () => void
  shuffling: boolean
  style?: CSSProperties
}

/** Machined thumb-zone field key for phones (52x52px hardware square with hard registration offset). */
export function MobileScanButton({ onClick, shuffling, style }: MobileProps) {
  const freq = useScanFreq(shuffling)

  return (
    <button
      type="button"
      onClick={onClick}
      disabled={shuffling}
      aria-label="Play a random station"
      style={style}
      className={cn(
        'group absolute right-4 z-20 flex size-[52px] cursor-pointer flex-col items-center justify-center gap-1 rounded-[3px] border transition-[background-color,color,transform] duration-150 active:translate-x-[2px] active:translate-y-[2px] disabled:cursor-wait',
        shuffling
          ? 'border-accent bg-accent text-accent-fg shadow-[3px_3px_0_var(--c-foreground)]'
          : 'border-foreground bg-foreground text-surface shadow-[3px_3px_0_var(--c-accent)]',
      )}
    >
      <span
        aria-hidden="true"
        className={cn(
          'absolute right-1.5 top-1.5 size-1.5',
          shuffling ? 'animate-lamp bg-accent-fg' : 'bg-accent',
        )}
      />
      <ScanReticle scanning={shuffling} />
      <span className="font-mono text-[0.47rem] font-semibold uppercase leading-none tracking-[0.14em] tabular-nums">
        {shuffling ? freq : 'SCAN'}
      </span>
    </button>
  )
}
