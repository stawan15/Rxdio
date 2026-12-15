import { useCallback, useEffect, useMemo, useRef, useState } from 'react'
import { BORDERS, centroidOf, findCountryAt, latLonToXYZ, nearestCountry, type LatLon } from '../../lib/geo'
import { countryName } from '../../lib/country'
import { countryTones } from '../../lib/mapColors'
import { geodesicPoints, MAP_HEIGHT, project, shortestDeltaX, terminatorCurve, unproject, wrapX } from '../../lib/projection'
import { approxLocalTime, solarPhaseAt, subsolarPoint } from '../../lib/sun'
import type { Country } from '../../services/radioApi'
import { MAP_LOOK, type ThemeMode } from '../../theme'
import { CountryTag } from '../CountryTag'
import { EqBars } from '../EqBars'
import { Icon } from '../icons'

// --- pre-compiled Path2D geometry in natural pixel units [0..TILE_W] x [0..TILE_H] --------------------------------
// Using natural pixel coordinates avoids extreme Skia CTM scale factors (e.g. scale(2000) + lineWidth 0.0005)
// which cause multi-second GPU path tessellation freezes in Chromium.

const TILE_W = 3072
const TILE_H = Math.round(TILE_W * MAP_HEIGHT)

type CountryVector = { fill: Path2D; stroke: Path2D; tone: number }

const TONES = countryTones(4)
const COUNTRY_VECTORS = new Map<string, CountryVector>()
const TONE_BATCHES: [Path2D, Path2D, Path2D, Path2D] = [new Path2D(), new Path2D(), new Path2D(), new Path2D()]
const ALL_BORDERS = new Path2D()

for (const { code, rings } of BORDERS) {
  const tone = TONES.get(code) ?? 0
  const fill = new Path2D()
  const stroke = new Path2D()

  for (const ring of rings) {
    const unwrapped: [number, number][] = []
    let shift = 0
    ring.forEach(([lon, lat], i) => {
      if (i > 0 && lon + shift - unwrapped[i - 1][0] > 180) shift -= 360
      else if (i > 0 && lon + shift - unwrapped[i - 1][0] < -180) shift += 360
      unwrapped.push([lon + shift, lat])
    })

    let minLon = Infinity
    let maxLon = -Infinity
    for (const [lon] of unwrapped) {
      if (lon < minLon) minLon = lon
      if (lon > maxLon) maxLon = lon
    }
    const offsets = [0]
    if (minLon < -180) offsets.push(360)
    if (maxLon > 180) offsets.push(-360)

    for (const offset of offsets) {
      unwrapped.forEach(([lon, lat], i) => {
        const [nx, ny] = project(lat, lon + offset)
        const x = nx * TILE_W
        const y = ny * TILE_W
        if (i === 0) fill.moveTo(x, y)
        else fill.lineTo(x, y)
        const [pl, pa] = unwrapped[i - 1] ?? [lon, lat]
        const onSeam = i > 0 && Math.abs(pl) % 360 === 180 && Math.abs(lon) % 360 === 180 && pl === lon
        if (i > 0 && !onSeam) {
          const [pnx, pny] = project(pa, pl + offset)
          stroke.moveTo(pnx * TILE_W, pny * TILE_W)
          stroke.lineTo(x, y)
        }
      })
      fill.closePath()
    }
  }

  COUNTRY_VECTORS.set(code, { fill, stroke, tone })
  TONE_BATCHES[tone].addPath(fill)
  ALL_BORDERS.addPath(stroke)
}

/**
 * Pre-rendered 3072x2092 Retina world tile per theme (rendered ONCE in ~8ms).
 * Dragging/zooming blits this single bitmap in ~0.1ms instead of re-tessellating 175 countries every frame.
 */
const worldTileCache = new Map<ThemeMode, HTMLCanvasElement>()

function getWorldTile(theme: ThemeMode): HTMLCanvasElement {
  let cached = worldTileCache.get(theme)
  if (cached) return cached

  cached = document.createElement('canvas')
  cached.width = TILE_W
  cached.height = TILE_H
  const ctx = cached.getContext('2d')!
  const look = MAP_LOOK[theme]

  for (let tIdx = 0; tIdx < 4; tIdx++) {
    ctx.fillStyle = look.tones[tIdx]
    ctx.fill(TONE_BATCHES[tIdx])
  }

  ctx.strokeStyle = look.coast
  ctx.globalAlpha = theme === 'dark' ? 0.78 : 0.88
  ctx.lineWidth = 1.65
  ctx.lineJoin = 'bevel'
  ctx.stroke(ALL_BORDERS)
  ctx.globalAlpha = 1

  worldTileCache.set(theme, cached)
  return cached
}

// --- precomputed ambient intercontinental shortwave corridors -----------------------------------------------------

const AMBIENT_LINKS: [string, string][] = [
  ['TH', 'JP'],
  ['GB', 'US'],
  ['DE', 'BR'],
  ['FR', 'ZA'],
  ['JP', 'AU'],
  ['IN', 'GB'],
]

const AMBIENT_ARCS = AMBIENT_LINKS.flatMap(([a, b], idx) => {
  const from = centroidOf(a)
  const to = centroidOf(b)
  if (!from || !to) return []
  return [{ pts: geodesicPoints(from, to, 40), phase: idx * 0.19, speed: 0.095 + (idx % 3) * 0.028 }]
})

const GRATICULE_LONS = Array.from({ length: 12 }, (_, i) => -180 + i * 30)
const GRATICULE_LATS = [-60, -30, 0, 30, 60]
const TROPIC_LATS = [-23.44, 23.44]

export type WorldMapProps = {
  theme: ThemeMode
  countries: Country[]
  selectedCode: string
  focusKey: number
  playing: { code: string; name: string; isPlaying: boolean } | null
  bottomInset: number
  rightInset: number
  reduceMotion: boolean
  compact: boolean
  spin: boolean
  zoomCommand: { seq: number; delta: number }
  onSelectCountry: (code: string) => void
}

export default function WorldMap({
  theme,
  countries,
  selectedCode,
  focusKey,
  playing,
  bottomInset,
  rightInset,
  reduceMotion,
  compact,
  spin,
  zoomCommand,
  onSelectCountry,
}: WorldMapProps) {
  const containerRef = useRef<HTMLDivElement>(null)
  const canvasRef = useRef<HTMLCanvasElement>(null)
  const tipRef = useRef<HTMLDivElement>(null)
  const beaconRef = useRef<HTMLDivElement>(null)

  const [hoverCode, setHoverCode] = useState<string | null>(null)
  const hoverRef = useRef<string | null>(null)
  const lastHoverCheck = useRef(0)

  const known = useMemo(() => new Set(countries.map(c => c.code)), [countries])
  const nodes = useMemo(() => {
    const valid = countries
      .map(c => ({ code: c.code, count: c.stationcount, latLon: centroidOf(c.code) }))
      .filter((c): c is { code: string; count: number; latLon: LatLon } => Boolean(c.latLon))
    const maxLog = Math.log10(Math.max(10, ...valid.map(v => v.count)) + 1)
    return valid.map(v => {
      const [x, y] = project(v.latLon[0], v.latLon[1])
      const [nx, ny, nz] = latLonToXYZ(v.latLon[0], v.latLon[1], 1)
      return {
        code: v.code,
        x,
        y,
        nx,
        ny,
        nz,
        weight: Math.min(1, Math.log10(v.count + 1) / maxLog),
      }
    })
  }, [countries])

  const initLatLon = centroidOf(selectedCode) ?? ([15, 100] as LatLon)
  const [initX, initY] = project(initLatLon[0], initLatLon[1])
  const cam = useRef({
    cx: initX,
    cy: initY,
    zoom: 1200,
    targetCx: initX,
    targetCy: initY,
    targetZoom: 1200,
    flying: false,
    vx: 0,
    vy: 0,
    viewRight: rightInset,
    viewBottom: bottomInset,
    initialized: false,
  })

  const sizeRef = useRef({ w: 1280, h: 800, dpr: 2 })
  const sunRef = useRef<{ pt: LatLon; term: ReturnType<typeof terminatorCurve> }>({
    pt: subsolarPoint(),
    term: terminatorCurve(subsolarPoint()),
  })
  const signalArcRef = useRef<{ pts: [number, number][]; start: number } | null>(null)
  const prevSelected = useRef(selectedCode)

  const propsRef = useRef({ theme, selectedCode, playing, bottomInset, rightInset, reduceMotion, compact, spin, nodes })
  propsRef.current = { theme, selectedCode, playing, bottomInset, rightInset, reduceMotion, compact, spin, nodes }

  const minZoomFor = useCallback((w: number, h: number, rInset: number, bInset: number) => {
    const visW = Math.max(w - rInset, 280)
    const visH = Math.max(h - bInset, 220)
    return Math.max(visW * 0.92, (visH / MAP_HEIGHT) * 0.96, 620)
  }, [])

  const clampCy = useCallback((cy: number, zoom: number, visH: number) => {
    const halfVis = (visH * 0.5) / zoom
    if (halfVis >= MAP_HEIGHT * 0.5) return MAP_HEIGHT * 0.5
    return Math.max(halfVis, Math.min(MAP_HEIGHT - halfVis, cy))
  }, [])

  // Update real-time subsolar terminator once per minute
  useEffect(() => {
    const update = () => {
      const pt = subsolarPoint()
      sunRef.current = { pt, term: terminatorCurve(pt) }
    }
    update()
    const id = setInterval(update, 60_000)
    return () => clearInterval(id)
  }, [])

  // Fly smoothly to newly selected country & trigger geodesic signal arc
  // biome-ignore lint/correctness/useExhaustiveDependencies: `focusKey` intentionally re-centers on the current country when clicked
  useEffect(() => {
    const ll = centroidOf(selectedCode)
    if (!ll) return
    const [tx, ty] = project(ll[0], ll[1])
    const c = cam.current
    const { w, h } = sizeRef.current
    const minZ = minZoomFor(w, h, propsRef.current.rightInset, propsRef.current.bottomInset)
    const idealZoom = propsRef.current.compact ? minZ * 1.45 : minZ * 1.28

    c.targetCx = c.cx + shortestDeltaX(c.cx, tx)
    c.targetCy = clampCy(ty, Math.max(c.zoom, idealZoom), Math.max(h - propsRef.current.bottomInset, 220))
    c.targetZoom = Math.min(minZ * 7.5, Math.max(c.zoom, idealZoom))
    c.flying = true
    c.vx = 0
    c.vy = 0

    const prev = centroidOf(prevSelected.current)
    prevSelected.current = selectedCode
    if (prev && (prev[0] !== ll[0] || prev[1] !== ll[1]) && !propsRef.current.reduceMotion) {
      signalArcRef.current = { pts: geodesicPoints(prev, ll, 48), start: performance.now() }
    }
  }, [selectedCode, focusKey, minZoomFor, clampCy])

  // Stage zoom +/- button commands
  useEffect(() => {
    if (zoomCommand.seq === 0) return
    const c = cam.current
    const { w, h } = sizeRef.current
    const minZ = minZoomFor(w, h, propsRef.current.rightInset, propsRef.current.bottomInset)
    const factor = zoomCommand.delta < 0 ? 1.42 : 1 / 1.42
    c.targetZoom = Math.max(minZ * 0.9, Math.min(minZ * 8.5, (c.flying ? c.targetZoom : c.zoom) * factor))
    if (!c.flying) {
      c.targetCx = c.cx
      c.targetCy = clampCy(c.cy, c.targetZoom, Math.max(h - propsRef.current.bottomInset, 220))
    }
    c.flying = true
  }, [zoomCommand, minZoomFor, clampCy])

  // ResizeObserver for crisp Retina sizing
  useEffect(() => {
    const el = containerRef.current
    const canvas = canvasRef.current
    if (!el || !canvas) return

    const syncSize = () => {
      const rect = el.getBoundingClientRect()
      const dpr = Math.min(window.devicePixelRatio || 1, 2)
      sizeRef.current = { w: rect.width, h: rect.height, dpr }
      canvas.width = Math.max(1, Math.round(rect.width * dpr))
      canvas.height = Math.max(1, Math.round(rect.height * dpr))

      const minZ = minZoomFor(rect.width, rect.height, propsRef.current.rightInset, propsRef.current.bottomInset)
      if (!cam.current.initialized) {
        cam.current.initialized = true
        const startZ = propsRef.current.compact ? minZ * 1.45 : minZ * 1.18
        cam.current.zoom = startZ
        cam.current.targetZoom = startZ
        cam.current.cy = clampCy(cam.current.cy, startZ, Math.max(rect.height - propsRef.current.bottomInset, 220))
        cam.current.targetCy = cam.current.cy
      } else if (cam.current.zoom < minZ * 0.9) {
        cam.current.zoom = minZ * 0.9
        cam.current.targetZoom = Math.max(cam.current.targetZoom, minZ * 0.9)
      }
    }

    syncSize()
    const ro = new ResizeObserver(syncSize)
    ro.observe(el)
    return () => ro.disconnect()
  }, [minZoomFor, clampCy])

  // Main render loop: blits pre-rendered 3072px Retina world tile in ~0.1ms (zero path-tessellation stalls!)
  useEffect(() => {
    let raf = 0
    let prevT = performance.now()
    const lastBeacon = { x: -1, y: -1, o: -1 }
    const baseCanvas = document.createElement('canvas')
    let baseKey = ''

    const draw = (now: number) => {
      raf = requestAnimationFrame(draw)
      const dt = Math.min((now - prevT) / 1000, 0.05)
      prevT = now

      const canvas = canvasRef.current
      if (!canvas) return
      const ctx = canvas.getContext('2d', { alpha: false })
      if (!ctx) return

      const { w, h, dpr } = sizeRef.current
      const { theme: curTheme, selectedCode: selCode, playing: curPlaying, bottomInset: bIn, rightInset: rIn, reduceMotion: rm, spin: isSpin, nodes: countryNodes } = propsRef.current
      const look = MAP_LOOK[curTheme]
      const c = cam.current
      const minZ = minZoomFor(w, h, rIn, bIn)

      const kOff = rm ? 1 : 1 - Math.exp(-dt * 8)
      c.viewRight += (rIn - c.viewRight) * kOff
      c.viewBottom += (bIn - c.viewBottom) * kOff
      if (Math.abs(rIn - c.viewRight) < 0.3) c.viewRight = rIn
      if (Math.abs(bIn - c.viewBottom) < 0.3) c.viewBottom = bIn

      const visW = Math.max(w - c.viewRight, 240)
      const visH = Math.max(h - c.viewBottom, 200)
      const vcx = visW * 0.5
      const vcy = visH * 0.5

      if (isSpin && !rm && !c.flying) {
        c.cx = wrapX(c.cx + dt * 0.34)
      } else if (c.flying) {
        const k = rm ? 1 : 1 - Math.exp(-dt * 5.2)
        c.cx += (c.targetCx - c.cx) * k
        c.cy += (c.targetCy - c.cy) * k
        c.zoom += (c.targetZoom - c.zoom) * k
        if (Math.abs(c.targetCx - c.cx) < 1e-4 && Math.abs(c.targetCy - c.cy) < 1e-4 && Math.abs(c.targetZoom - c.zoom) < 0.5) {
          c.cx = wrapX(c.targetCx)
          c.targetCx = c.cx
          c.cy = c.targetCy
          c.zoom = c.targetZoom
          c.flying = false
        }
      } else if (Math.abs(c.vx) > 1e-5 || Math.abs(c.vy) > 1e-5) {
        c.cx = wrapX(c.cx + c.vx * dt)
        c.cy = clampCy(c.cy + c.vy * dt, c.zoom, visH)
        const damp = Math.exp(-dt * 6.5)
        c.vx *= damp
        c.vy *= damp
        if (Math.abs(c.vx) < 1e-5) c.vx = 0
        if (Math.abs(c.vy) < 1e-5) c.vy = 0
      }

      const scale = c.zoom
      const normCx = wrapX(c.cx)
      const worldXToScreen = (wx: number) => vcx + (wx - normCx) * scale
      const worldYToScreen = (wy: number) => vcy + (wy - c.cy) * scale

      const minTile = Math.floor(-vcx / scale + normCx)
      const maxTile = Math.ceil((w - vcx) / scale + normCx)

      const { pt: sunPt, term } = sunRef.current
      const hCode = hoverRef.current ?? ''
      const settledDeepZoom = !c.flying && c.vx === 0 && c.vy === 0 && !dragState.current.active && scale > TILE_W * 0.9
      const nextKey = `${canvas.width}x${canvas.height}:${curTheme}:${selCode}:${hCode}:${countryNodes.length}:${sunPt[0].toFixed(2)}:${sunPt[1].toFixed(1)}:${normCx.toFixed(5)}:${c.cy.toFixed(5)}:${scale.toFixed(2)}:${vcx.toFixed(1)}:${vcy.toFixed(1)}:${settledDeepZoom ? 1 : 0}`

      if (nextKey !== baseKey) {
        baseKey = nextKey
        if (baseCanvas.width !== canvas.width || baseCanvas.height !== canvas.height) {
          baseCanvas.width = canvas.width
          baseCanvas.height = canvas.height
        }
        const bctx = baseCanvas.getContext('2d', { alpha: false })
        if (bctx) {
          bctx.setTransform(dpr, 0, 0, dpr, 0, 0)

          // 1. Ocean gradient
          const oceanGrad = bctx.createLinearGradient(0, 0, 0, h)
          oceanGrad.addColorStop(0, look.oceanTop)
          oceanGrad.addColorStop(0.5, look.oceanMid)
          oceanGrad.addColorStop(1, look.oceanBottom)
          bctx.fillStyle = oceanGrad
          bctx.fillRect(0, 0, w, h)

          // 2. Crisp 1px Retina graticule
          const topY = Math.max(0, worldYToScreen(0))
          const botY = Math.min(h, worldYToScreen(MAP_HEIGHT))
          bctx.lineWidth = 1
          bctx.strokeStyle = look.graticule
          bctx.beginPath()
          for (let tile = minTile; tile <= maxTile; tile++) {
            for (const lon of GRATICULE_LONS) {
              const sx = Math.round(worldXToScreen((lon + 180) / 360 + tile)) + 0.5
              if (sx < -2 || sx > w + 2) continue
              bctx.moveTo(sx, topY)
              bctx.lineTo(sx, botY)
            }
          }
          for (const lat of GRATICULE_LATS) {
            if (lat === 0) continue
            const sy = Math.round(worldYToScreen(project(lat, 0)[1])) + 0.5
            if (sy < -2 || sy > h + 2) continue
            bctx.moveTo(0, sy)
            bctx.lineTo(w, sy)
          }
          bctx.stroke()

          const eqY = Math.round(worldYToScreen(project(0, 0)[1])) + 0.5
          if (eqY >= 0 && eqY <= h) {
            bctx.strokeStyle = look.equator
            bctx.beginPath()
            bctx.moveTo(0, eqY)
            bctx.lineTo(w, eqY)
            bctx.stroke()
          }

          bctx.save()
          bctx.strokeStyle = look.graticule
          bctx.setLineDash([4, 6])
          bctx.beginPath()
          for (const lat of TROPIC_LATS) {
            const sy = Math.round(worldYToScreen(project(lat, 0)[1])) + 0.5
            if (sy >= 0 && sy <= h) {
              bctx.moveTo(0, sy)
              bctx.lineTo(w, sy)
            }
          }
          bctx.stroke()
          bctx.restore()

          // 3. Continents & borders: instant 3072px Retina bitmap blit during pan/zoom; crisp live vector on deep zoom!
          const tileImg = getWorldTile(curTheme)
          const tileScale = scale / TILE_W
          const invTileScale = 1 / tileScale

          for (let tile = minTile; tile <= maxTile; tile++) {
            const tx = vcx + (tile - normCx) * scale
            const ty = vcy - c.cy * scale

            if (settledDeepZoom) {
              bctx.save()
              bctx.translate(tx, ty)
              bctx.scale(tileScale, tileScale)
              for (let tIdx = 0; tIdx < 4; tIdx++) {
                bctx.fillStyle = look.tones[tIdx]
                bctx.fill(TONE_BATCHES[tIdx])
              }
              bctx.strokeStyle = look.coast
              bctx.globalAlpha = curTheme === 'dark' ? 0.78 : 0.88
              bctx.lineWidth = 1.0 * invTileScale
              bctx.lineJoin = 'bevel'
              bctx.stroke(ALL_BORDERS)
              bctx.globalAlpha = 1
              bctx.restore()
            } else {
              bctx.drawImage(tileImg, tx, ty, scale, scale * MAP_HEIGHT)
            }

            // Live razor-sharp vector highlight for hover & selected country (only 1-2 polygons!)
            if (hCode && hCode !== selCode) {
              const hv = COUNTRY_VECTORS.get(hCode)
              if (hv) {
                bctx.save()
                bctx.translate(tx, ty)
                bctx.scale(tileScale, tileScale)
                bctx.fillStyle = look.hover
                bctx.fill(hv.fill)
                bctx.strokeStyle = look.hoverOutline
                bctx.lineWidth = 1.5 * invTileScale
                bctx.lineJoin = 'bevel'
                bctx.stroke(hv.stroke)
                bctx.restore()
              }
            }

            const sv = COUNTRY_VECTORS.get(selCode)
            if (sv) {
              bctx.save()
              bctx.translate(tx, ty)
              bctx.scale(tileScale, tileScale)
              bctx.fillStyle = look.selected
              bctx.fill(sv.fill)
              bctx.strokeStyle = look.selectedOutline
              bctx.lineWidth = 1.75 * invTileScale
              bctx.lineJoin = 'bevel'
              bctx.stroke(sv.stroke)
              bctx.restore()
            }
          }

          // 4. Real-time astronomical Day/Night Greyline terminator & night veil
          for (let tile = minTile; tile <= maxTile; tile++) {
            const pts = term.points
            if (pts.length < 2) continue

            bctx.beginPath()
            pts.forEach(([px, py], i) => {
              const sx = worldXToScreen(px + tile)
              const sy = worldYToScreen(py)
              if (i === 0) bctx.moveTo(sx, sy)
              else bctx.lineTo(sx, sy)
            })
            const edgeY = worldYToScreen(term.nightIsNorth ? 0 : MAP_HEIGHT)
            bctx.lineTo(worldXToScreen(1 + tile), edgeY)
            bctx.lineTo(worldXToScreen(tile), edgeY)
            bctx.closePath()
            bctx.fillStyle = look.nightFill
            bctx.fill()

            bctx.beginPath()
            pts.forEach(([px, py], i) => {
              const sx = worldXToScreen(px + tile)
              const sy = worldYToScreen(py)
              if (i === 0) bctx.moveTo(sx, sy)
              else bctx.lineTo(sx, sy)
            })
            bctx.save()
            bctx.globalAlpha = curTheme === 'dark' ? 0.2 : 0.14
            bctx.strokeStyle = look.twilight
            bctx.lineWidth = 7
            bctx.stroke()
            bctx.globalAlpha = curTheme === 'dark' ? 0.82 : 0.72
            bctx.lineWidth = 1.4
            bctx.stroke()
            bctx.restore()

            const [sunX, sunY] = project(sunPt[0], sunPt[1])
            const sSunX = worldXToScreen(sunX + tile)
            const sSunY = worldYToScreen(sunY)
            if (sSunX > -20 && sSunX < w + 20 && sSunY > -20 && sSunY < h + 20) {
              bctx.save()
              bctx.strokeStyle = look.sunColor
              bctx.fillStyle = look.sunColor
              bctx.globalAlpha = 0.22
              bctx.beginPath()
              bctx.arc(sSunX, sSunY, 12, 0, Math.PI * 2)
              bctx.fill()
              bctx.globalAlpha = 0.85
              bctx.lineWidth = 1.2
              bctx.beginPath()
              bctx.arc(sSunX, sSunY, 5.5, 0, Math.PI * 2)
              bctx.stroke()
              bctx.beginPath()
              bctx.arc(sSunX, sSunY, 2, 0, Math.PI * 2)
              bctx.fill()
              bctx.restore()
            }
          }

          // 5. Static ambient shortwave corridor tracks + live world broadcast constellation
          bctx.save()
          bctx.strokeStyle = look.ambientArc
          bctx.globalAlpha = curTheme === 'dark' ? 0.2 : 0.18
          bctx.lineWidth = 1.1
          for (const arc of AMBIENT_ARCS) {
            for (let tile = minTile; tile <= maxTile; tile++) {
              bctx.beginPath()
              arc.pts.forEach(([ax, ay], idx) => {
                const sx = worldXToScreen(ax + tile)
                const sy = worldYToScreen(ay)
                if (idx === 0) bctx.moveTo(sx, sy)
                else bctx.lineTo(sx, sy)
              })
              bctx.stroke()
            }
          }
          bctx.restore()

          const [sunNx, sunNy, sunNz] = latLonToXYZ(sunPt[0], sunPt[1], 1)
          const zoomFactor = Math.min(1.5, Math.max(0.85, scale / minZ))
          for (let tile = minTile; tile <= maxTile; tile++) {
            for (const node of countryNodes) {
              const sx = worldXToScreen(node.x + tile)
              if (sx < -12 || sx > w + 12) continue
              const sy = worldYToScreen(node.y)
              if (sy < -12 || sy > h + 12) continue
              const isNight = node.nx * sunNx + node.ny * sunNy + node.nz * sunNz < -0.06
              const r = (1.35 + node.weight * 2.15) * zoomFactor
              const col = node.code === selCode ? look.selectedOutline : isNight ? look.nodeNight : look.nodeDay

              if (node.weight > 0.55 || isNight) {
                bctx.fillStyle = col
                bctx.globalAlpha = curTheme === 'dark' ? (isNight ? 0.24 : 0.16) : 0.14
                bctx.beginPath()
                bctx.arc(sx, sy, r * 2.5, 0, Math.PI * 2)
                bctx.fill()
              }
              bctx.fillStyle = col
              bctx.globalAlpha = node.code === selCode ? 0.95 : isNight ? 0.9 : 0.72
              bctx.beginPath()
              bctx.arc(sx, sy, r, 0, Math.PI * 2)
              bctx.fill()
            }
          }
          bctx.globalAlpha = 1
        }
      }

      // Fast opaque GPU blit of Retina base canvas (~0.08ms)
      ctx.setTransform(1, 0, 0, 1, 0, 0)
      ctx.drawImage(baseCanvas, 0, 0)
      ctx.setTransform(dpr, 0, 0, dpr, 0, 0)

      // 6. Lightweight animated signal pulses gliding along ambient arcs
      const tSec = rm ? 3.5 : now * 0.001
      ctx.save()
      for (const arc of AMBIENT_ARCS) {
        const u = (tSec * arc.speed + arc.phase) % 1
        const f = u * (arc.pts.length - 1)
        const i0 = Math.min(arc.pts.length - 2, Math.floor(f))
        const frac = f - i0
        const px = arc.pts[i0][0] + (arc.pts[i0 + 1][0] - arc.pts[i0][0]) * frac
        const py = arc.pts[i0][1] + (arc.pts[i0 + 1][1] - arc.pts[i0][1]) * frac
        const pulseAlpha = Math.sin(u * Math.PI)

        for (let tile = minTile; tile <= maxTile; tile++) {
          const sx = worldXToScreen(px + tile)
          const sy = worldYToScreen(py)
          if (sx > -16 && sx < w + 16 && sy > -16 && sy < h + 16) {
            ctx.fillStyle = look.ambientArc
            ctx.globalAlpha = pulseAlpha * 0.28
            ctx.beginPath()
            ctx.arc(sx, sy, 6.5, 0, Math.PI * 2)
            ctx.fill()
            ctx.globalAlpha = pulseAlpha * 0.95
            ctx.beginPath()
            ctx.arc(sx, sy, 2.3, 0, Math.PI * 2)
            ctx.fill()
          }
        }
      }
      ctx.restore()

      // 7. Active geodesic tuning SignalArc when switching countries or hitting Scan
      const activeArc = signalArcRef.current
      if (activeArc) {
        const age = (now - activeArc.start) / 1000
        if (age > 2.1) {
          signalArcRef.current = null
        } else {
          const drawFrac = Math.min(1, age / 0.85)
          const fade = age > 1.25 ? Math.max(0, 1 - (age - 1.25) / 0.85) : 1
          const maxIdx = Math.max(1, Math.floor(drawFrac * (activeArc.pts.length - 1)))
          const head = activeArc.pts[maxIdx]

          ctx.save()
          for (let tile = minTile; tile <= maxTile; tile++) {
            ctx.beginPath()
            for (let i = 0; i <= maxIdx; i++) {
              const sx = worldXToScreen(activeArc.pts[i][0] + tile)
              const sy = worldYToScreen(activeArc.pts[i][1])
              if (i === 0) ctx.moveTo(sx, sy)
              else ctx.lineTo(sx, sy)
            }
            ctx.strokeStyle = look.signalArc
            ctx.globalAlpha = fade * 0.95
            ctx.lineWidth = 2
            ctx.setLineDash([6, 4])
            ctx.stroke()
            ctx.setLineDash([])

            const hx = worldXToScreen(head[0] + tile)
            const hy = worldYToScreen(head[1])
            ctx.fillStyle = look.signalArc
            ctx.globalAlpha = fade * 0.35
            ctx.beginPath()
            ctx.arc(hx, hy, 10, 0, Math.PI * 2)
            ctx.fill()
            ctx.globalAlpha = fade
            ctx.beginPath()
            ctx.arc(hx, hy, 3.8, 0, Math.PI * 2)
            ctx.fill()
          }
          ctx.restore()
        }
      }

      // 8. Playing station pulsing radio ripples & floating DOM beacon tag
      let beaconVisible = false
      let beaconX = 0
      let beaconY = 0
      const playingCentroid = curPlaying?.code ? centroidOf(curPlaying.code) : undefined
      if (curPlaying && playingCentroid) {
        const [bx, by] = project(playingCentroid[0], playingCentroid[1])
        let bestDist = Infinity
        for (let tile = minTile; tile <= maxTile; tile++) {
          const sx = worldXToScreen(bx + tile)
          const sy = worldYToScreen(by)
          const distToCenter = Math.abs(sx - vcx)
          if (distToCenter < bestDist && sx > 24 && sx < w - 24 && sy > 24 && sy < h - 24) {
            bestDist = distToCenter
            beaconX = sx
            beaconY = sy
            beaconVisible = true
          }

          if (sx < -80 || sx > w + 80 || sy < -80 || sy > h + 80) continue
          ctx.save()
          if (curPlaying.isPlaying && !rm) {
            for (let rIdx = 0; rIdx < 3; rIdx++) {
              const phase = (tSec * 0.42 + rIdx / 3) % 1
              const rad = 8 + phase * 58
              ctx.strokeStyle = look.beacon
              ctx.globalAlpha = (1 - phase) ** 1.4 * 0.78
              ctx.lineWidth = 1.6
              ctx.beginPath()
              ctx.arc(sx, sy, rad, 0, Math.PI * 2)
              ctx.stroke()
            }
          } else {
            ctx.strokeStyle = look.beacon
            ctx.globalAlpha = 0.75
            ctx.lineWidth = 1.5
            ctx.beginPath()
            ctx.arc(sx, sy, 14, 0, Math.PI * 2)
            ctx.stroke()
          }
          ctx.fillStyle = look.selectedOutline
          ctx.globalAlpha = 1
          ctx.beginPath()
          ctx.arc(sx, sy, 5, 0, Math.PI * 2)
          ctx.fill()
          ctx.fillStyle = look.beacon
          ctx.beginPath()
          ctx.arc(sx, sy, 3.2, 0, Math.PI * 2)
          ctx.fill()
          ctx.restore()
        }
      }

      const bEl = beaconRef.current
      if (bEl) {
        const targetO = beaconVisible ? 1 : 0
        if (Math.abs(beaconX - lastBeacon.x) > 0.25 || Math.abs(beaconY - lastBeacon.y) > 0.25 || targetO !== lastBeacon.o) {
          lastBeacon.x = beaconX
          lastBeacon.y = beaconY
          lastBeacon.o = targetO
          bEl.style.opacity = String(targetO)
          if (beaconVisible) bEl.style.transform = `translate3d(${beaconX.toFixed(1)}px, ${beaconY.toFixed(1)}px, 0)`
        }
      }
    }

    raf = requestAnimationFrame(draw)
    return () => cancelAnimationFrame(raf)
  }, [minZoomFor, clampCy])

  // --- Pointer, wheel & multi-touch pan/zoom/tap interaction -------------------------------------------------------

  const screenToLatLon = useCallback((clientX: number, clientY: number): LatLon | null => {
    const rect = containerRef.current?.getBoundingClientRect()
    if (!rect) return null
    const sx = clientX - rect.left
    const sy = clientY - rect.top
    const c = cam.current
    const visW = Math.max(rect.width - c.viewRight, 240)
    const visH = Math.max(rect.height - c.viewBottom, 200)
    const wx = wrapX(c.cx) + (sx - visW * 0.5) / c.zoom
    const wy = c.cy + (sy - visH * 0.5) / c.zoom
    return unproject(wx, wy)
  }, [])

  const codeAtPoint = useCallback((clientX: number, clientY: number): string | null => {
    const ll = screenToLatLon(clientX, clientY)
    if (!ll) return null
    const hit = findCountryAt(ll[0], ll[1])
    if (hit && (known.size === 0 || known.has(hit))) return hit
    return nearestCountry(ll[0], ll[1], known, 3)
  }, [screenToLatLon, known])

  const pointers = useRef(new Map<number, { x: number; y: number }>())
  const dragState = useRef<{
    active: boolean
    startX: number
    startY: number
    lastX: number
    lastY: number
    lastT: number
    moved: number
    pinchDist: number | null
  }>({ active: false, startX: 0, startY: 0, lastX: 0, lastY: 0, lastT: 0, moved: 0, pinchDist: null })

  const onPointerDown = (e: React.PointerEvent<HTMLCanvasElement>) => {
    e.currentTarget.setPointerCapture(e.pointerId)
    pointers.current.set(e.pointerId, { x: e.clientX, y: e.clientY })
    const c = cam.current
    c.flying = false
    c.vx = 0
    c.vy = 0

    if (pointers.current.size === 2) {
      const [p1, p2] = [...pointers.current.values()]
      dragState.current.pinchDist = Math.hypot(p2.x - p1.x, p2.y - p1.y)
      dragState.current.moved = 99
    } else {
      dragState.current = {
        active: true,
        startX: e.clientX,
        startY: e.clientY,
        lastX: e.clientX,
        lastY: e.clientY,
        lastT: e.timeStamp,
        moved: 0,
        pinchDist: null,
      }
    }
  }

  const onPointerMove = (e: React.PointerEvent<HTMLCanvasElement>) => {
    const d = dragState.current
    const c = cam.current
    const { w, h } = sizeRef.current

    if (pointers.current.has(e.pointerId)) {
      pointers.current.set(e.pointerId, { x: e.clientX, y: e.clientY })
      if (pointers.current.size === 2) {
        const [p1, p2] = [...pointers.current.values()]
        const dist = Math.hypot(p2.x - p1.x, p2.y - p1.y)
        if (d.pinchDist && d.pinchDist > 10) {
          const factor = dist / d.pinchDist
          const rect = containerRef.current?.getBoundingClientRect()
          if (rect) {
            const mx = (p1.x + p2.x) * 0.5 - rect.left
            const my = (p1.y + p2.y) * 0.5 - rect.top
            const visW = Math.max(w - c.viewRight, 240)
            const visH = Math.max(h - c.viewBottom, 200)
            const minZ = minZoomFor(w, h, c.viewRight, c.viewBottom)
            const nextZ = Math.max(minZ * 0.9, Math.min(minZ * 8.5, c.zoom * factor))
            const wx = wrapX(c.cx) + (mx - visW * 0.5) / c.zoom
            const wy = c.cy + (my - visH * 0.5) / c.zoom
            c.zoom = nextZ
            c.cx = wrapX(wx - (mx - visW * 0.5) / nextZ)
            c.cy = clampCy(wy - (my - visH * 0.5) / nextZ, nextZ, visH)
          }
        }
        d.pinchDist = dist
        return
      }

      if (d.active) {
        const dx = e.clientX - d.lastX
        const dy = e.clientY - d.lastY
        d.moved += Math.hypot(dx, dy)
        const dt = Math.max(e.timeStamp - d.lastT, 4) / 1000
        const visH = Math.max(h - c.viewBottom, 200)
        c.cx = wrapX(c.cx - dx / c.zoom)
        c.cy = clampCy(c.cy - dy / c.zoom, c.zoom, visH)
        c.vx = (-dx / c.zoom) / dt * 0.45
        c.vy = (-dy / c.zoom) / dt * 0.45
        d.lastX = e.clientX
        d.lastY = e.clientY
        d.lastT = e.timeStamp
        return
      }
    }

    // Mouse hover country hit-test (throttled ~30Hz)
    if (e.pointerType === 'touch') return
    if (e.timeStamp - lastHoverCheck.current >= 30) {
      lastHoverCheck.current = e.timeStamp
      const code = codeAtPoint(e.clientX, e.clientY)
      if (code !== hoverRef.current) {
        hoverRef.current = code
        setHoverCode(code)
      }
    }
    const box = containerRef.current?.getBoundingClientRect()
    if (tipRef.current && box && hoverRef.current) {
      const clampedX = Math.min(e.clientX - box.left + 16, box.width - 240)
      const clampedY = Math.min(Math.max(e.clientY - box.top + 16, 76), box.height - 96)
      tipRef.current.style.transform = `translate3d(${clampedX}px, ${clampedY}px, 0)`
    }
  }

  const onPointerUp = (e: React.PointerEvent<HTMLCanvasElement>) => {
    pointers.current.delete(e.pointerId)
    const d = dragState.current
    if (pointers.current.size < 2) d.pinchDist = null
    if (pointers.current.size === 0 && d.active) {
      d.active = false
      if (d.moved < 6) {
        cam.current.vx = 0
        cam.current.vy = 0
        const code = codeAtPoint(e.clientX, e.clientY)
        if (code) {
          navigator.vibrate?.(8)
          onSelectCountry(code)
        }
      }
    }
  }

  const onPointerLeave = () => {
    hoverRef.current = null
    setHoverCode(null)
  }

  const onWheel = useCallback((e: WheelEvent) => {
    e.preventDefault()
    const rect = containerRef.current?.getBoundingClientRect()
    if (!rect) return
    const c = cam.current
    c.flying = false
    c.vx = 0
    c.vy = 0
    const mx = e.clientX - rect.left
    const my = e.clientY - rect.top
    const visW = Math.max(rect.width - c.viewRight, 240)
    const visH = Math.max(rect.height - c.viewBottom, 200)
    const minZ = minZoomFor(rect.width, rect.height, c.viewRight, c.viewBottom)

    const zoomFactor = Math.exp(-e.deltaY * (e.ctrlKey ? 0.01 : 0.0022))
    const nextZ = Math.max(minZ * 0.9, Math.min(minZ * 8.5, c.zoom * zoomFactor))
    const wx = wrapX(c.cx) + (mx - visW * 0.5) / c.zoom
    const wy = c.cy + (my - visH * 0.5) / c.zoom
    c.zoom = nextZ
    c.cx = wrapX(wx - (mx - visW * 0.5) / nextZ)
    c.cy = clampCy(wy - (my - visH * 0.5) / nextZ, nextZ, visH)
  }, [minZoomFor, clampCy])

  useEffect(() => {
    const canvas = canvasRef.current
    if (!canvas) return
    canvas.addEventListener('wheel', onWheel, { passive: false })
    return () => canvas.removeEventListener('wheel', onWheel)
  }, [onWheel])

  const hovered = countries.find(c => c.code === hoverCode)
  const hoverCentroid = hoverCode ? centroidOf(hoverCode) : undefined
  const hoverPhase = hoverCentroid ? solarPhaseAt(hoverCentroid) : null
  const hoverTime = hoverCentroid ? approxLocalTime(hoverCentroid[1]) : null

  return (
    <div ref={containerRef} className="absolute inset-0 select-none overflow-hidden [-webkit-touch-callout:none]">
      <canvas
        ref={canvasRef}
        onPointerDown={onPointerDown}
        onPointerMove={onPointerMove}
        onPointerUp={onPointerUp}
        onPointerCancel={onPointerUp}
        onPointerLeave={onPointerLeave}
        aria-label="Interactive world map. Drag to pan, scroll to zoom, tap any country to browse its radio stations."
        className="block size-full cursor-grab touch-none active:cursor-grabbing"
      />

      {/* Playing station floating beacon pill */}
      {playing && (
        <div
          ref={beaconRef}
          aria-hidden="true"
          className="pointer-events-none absolute left-0 top-0 z-10 will-change-transform"
          style={{ opacity: 0 }}
        >
          <div className="flex flex-col items-center" style={{ transform: 'translate(-50%, calc(-100% - 10px))' }}>
            <div className="flex max-w-[230px] items-center gap-2 whitespace-nowrap rounded-xl border border-border bg-surface-raised/95 px-3 py-1.5 shadow-dropdown">
              <EqBars playing={playing.isPlaying} />
              <span className="truncate font-sans text-[0.78rem] font-semibold leading-tight text-foreground">{playing.name}</span>
              <span className="rounded bg-surface-muted px-1.5 py-0.5 font-mono text-[0.55rem] font-semibold uppercase tracking-[0.14em] text-accent">
                {playing.code}
              </span>
            </div>
            <span className="h-3 w-[1.5px] bg-accent/90" />
          </div>
        </div>
      )}

      {/* Hover country telemetry tooltip */}
      <div ref={tipRef} className="pointer-events-none absolute left-0 top-0 z-20" aria-hidden="true">
        {hoverCode && (
          <div className="flex items-center gap-3 whitespace-nowrap rounded-xl border border-border bg-surface-raised/95 px-3.5 py-2.5 shadow-dropdown animate-fade-in">
            <CountryTag code={hoverCode} />
            <div className="min-w-0">
              <span className="block font-serif text-[0.98rem] font-semibold leading-tight text-foreground">
                {countryName(hoverCode, hovered?.name)}
              </span>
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
