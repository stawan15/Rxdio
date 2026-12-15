import { Suspense, useCallback, useRef, useState } from 'react'
import { Canvas } from '@react-three/fiber'
import { countryName } from '../../lib/country'
import type { Country } from '../../services/radioApi'
import { CountryTag } from '../CountryTag'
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

type Props = Omit<GlobeSceneProps, 'onHover' | 'compact'> & { countries: Country[]; compact: boolean }

export default function GlobeView({ countries, compact, ...scene }: Props) {
  const root = useRef<HTMLDivElement>(null)
  const tip = useRef<HTMLDivElement>(null)
  const [hoverCode, setHoverCode] = useState<string | null>(null)

  const onHover = useCallback((code: string | null, x: number, y: number) => {
    setHoverCode(code)
    const box = root.current?.getBoundingClientRect()
    if (tip.current && box) tip.current.style.transform = `translate(${x - box.left + 14}px, ${y - box.top + 14}px)`
  }, [])

  const hovered = countries.find(c => c.code === hoverCode)

  return (
    <div ref={root} className="absolute inset-0 select-none [-webkit-touch-callout:none]">
      <ErrorBoundary fallback={<Fallback />}>
        <Canvas
          flat
          dpr={[1, compact ? 1.5 : 2]}
          camera={{ position: [0, 0, 7], fov: 45, near: 0.1, far: 200 }}
          gl={{ antialias: true, alpha: true, powerPreference: 'high-performance' }}
          onCreated={({ gl }) => gl.setClearColor(0x000000, 0)}
          style={{ background: 'transparent' }}
          aria-label="Interactive globe. Tap a country to browse its radio stations."
        >
          <Suspense fallback={null}>
            <GlobeScene {...scene} countries={countries} compact={compact} onHover={onHover} />
          </Suspense>
        </Canvas>
      </ErrorBoundary>
      <div ref={tip} className="pointer-events-none absolute left-0 top-0 z-10" aria-hidden="true">
        {hoverCode && (
          <div className="flex items-center gap-2.5 whitespace-nowrap rounded-md border border-foreground bg-foreground px-3 py-2 text-surface shadow-panel">
            <CountryTag code={hoverCode} className="border-surface/30 bg-transparent text-surface" />
            <span className="font-serif text-[0.95rem] font-semibold tracking-tight">{countryName(hoverCode, hovered?.name)}</span>
            {hovered && (
              <span className="flex items-center gap-1.5 font-mono text-[0.6rem] uppercase tracking-wider text-surface/70">
                <span className="size-1.5 rounded-full bg-accent" />
                {hovered.stationcount} stations
              </span>
            )}
          </div>
        )}
      </div>
    </div>
  )
}
