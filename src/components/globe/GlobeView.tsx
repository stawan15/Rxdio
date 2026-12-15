import { Suspense, useCallback, useRef, useState } from 'react'
import { Canvas } from '@react-three/fiber'
import { centroidOf } from '../../lib/centroids'
import { countryName } from '../../lib/country'
import { approxLocalTime, solarPhaseAt } from '../../lib/sun'
import type { Country } from '../../services/radioApi'
import { CountryTag } from '../CountryTag'
import { EqBars } from '../EqBars'
import { ErrorBoundary } from '../ErrorBoundary'
import { Icon } from '../icons'
import { GlobeScene, type GlobeSceneProps } from './GlobeScene'

function Fallback() {
  return (
    <div className="absolute inset-0 flex flex-col items-center justify-center gap-4 p-8 text-center text-foreground-muted">
      <span className="flex size-16 items-center justify-center rounded-full border border-border text-foreground">
        <Icon name="globe" size={32} />
      </span>
      <p className="max-w-xs text-sm">The 3D globe isn't available on this device. Use the country search at the top to pick a station.</p>
    </div>
  )
}

type Props = Omit<GlobeSceneProps, 'onHover' | 'onBeaconProject' | 'compact'> & { countries: Country[]; compact: boolean }

export default function GlobeView({ countries, compact, ...scene }: Props) {
  const root = useRef<HTMLDivElement>(null)
  const tip = useRef<HTMLDivElement>(null)
  const beaconEl = useRef<HTMLDivElement>(null)
  const lastHover = useRef<string | null>(null)
  const [hoverCode, setHoverCode] = useState<string | null>(null)

  const onHover = useCallback((code: string | null, x: number, y: number) => {
    if (code !== lastHover.current) {
      lastHover.current = code
      setHoverCode(code)
    }
    const box = root.current?.getBoundingClientRect()
    if (tip.current && box && code) {
      const clampedX = Math.min(x - box.left + 16, box.width - 240)
      const clampedY = Math.min(Math.max(y - box.top + 16, 76), box.height - 96)
      tip.current.style.transform = `translate3d(${clampedX}px, ${clampedY}px, 0)`
    }
  }, [])

  const onBeaconProject = useCallback((x: number, y: number, opacity: number) => {
    const el = beaconEl.current
    if (!el) return
    el.style.opacity = opacity.toFixed(3)
    if (opacity > 0.001) {
      el.style.transform = `translate3d(${x.toFixed(1)}px, ${y.toFixed(1)}px, 0)`
    }
  }, [])

  const hovered = countries.find(c => c.code === hoverCode)
  const hoverCentroid = hoverCode ? centroidOf(hoverCode) : undefined
  const hoverPhase = hoverCentroid ? solarPhaseAt(hoverCentroid) : null
  const hoverTime = hoverCentroid ? approxLocalTime(hoverCentroid[1]) : null

  return (
    <div ref={root} className="stage-atmosphere absolute inset-0 select-none [-webkit-touch-callout:none]">
      <ErrorBoundary fallback={<Fallback />}>
        <Canvas
          flat
          dpr={[1, compact ? 1.25 : 1.5]}
          camera={{ position: [0, 0, 7], fov: 44, near: 0.1, far: 200 }}
          gl={{ antialias: true, alpha: true, powerPreference: 'high-performance' }}
          onCreated={({ gl }) => gl.setClearColor(0x000000, 0)}
          style={{ background: 'transparent' }}
          aria-label="Interactive globe. Tap a country to browse its radio stations."
        >
          <Suspense fallback={null}>
            <GlobeScene {...scene} countries={countries} compact={compact} onHover={onHover} onBeaconProject={onBeaconProject} />
          </Suspense>
        </Canvas>
      </ErrorBoundary>

      {/* Native 3D-projected floating beacon pill (solid surface — avoids costly per-frame backdrop blur) */}
      {scene.playing && (
        <div
          ref={beaconEl}
          aria-hidden="true"
          className="pointer-events-none absolute left-0 top-0 z-10 will-change-transform"
          style={{ opacity: 0 }}
        >
          <div className="flex flex-col items-center" style={{ transform: 'translate(-50%, calc(-100% - 6px))' }}>
            <div className="flex max-w-[230px] items-center gap-2 whitespace-nowrap rounded-xl border border-border bg-surface-raised/95 px-3 py-1.5 shadow-dropdown">
              <EqBars playing={scene.playing.isPlaying} />
              <span className="truncate font-sans text-[0.78rem] font-semibold leading-tight text-foreground">{scene.playing.name}</span>
              <span className="rounded bg-surface-muted px-1.5 py-0.5 font-mono text-[0.55rem] font-semibold uppercase tracking-[0.14em] text-accent">
                {scene.playing.code}
              </span>
            </div>
            <span className="h-3 w-[1.5px] bg-accent/85" />
          </div>
        </div>
      )}

      {/* Hover telemetry callout (solid surface — avoids costly per-frame backdrop blur) */}
      <div ref={tip} className="pointer-events-none absolute left-0 top-0 z-20" aria-hidden="true">
        {hoverCode && (
          <div className="flex items-center gap-3 whitespace-nowrap rounded-xl border border-border bg-surface-raised/95 px-3.5 py-2.5 shadow-dropdown animate-fade-in">
            <CountryTag code={hoverCode} />
            <div className="min-w-0">
              <div className="flex items-center gap-2">
                <span className="font-serif text-[0.98rem] font-semibold leading-tight text-foreground">
                  {countryName(hoverCode, hovered?.name)}
                </span>
              </div>
              <div className="mt-0.5 flex items-center gap-2 font-mono text-[0.58rem] uppercase tracking-[0.14em] text-foreground-muted">
                {hovered && <span>{hovered.stationcount} stations</span>}
                {hoverPhase && hoverTime && (
                  <>
                    <span>·</span>
                    <span className="inline-flex items-center gap-1">
                      <Icon name={hoverPhase === 'day' ? 'sun' : hoverPhase === 'twilight' ? 'twilight' : 'moon'} size={11} className="text-accent" />
                      {hoverTime}
                    </span>
                  </>
                )}
              </div>
            </div>
          </div>
        )}
      </div>
    </div>
  )
}
