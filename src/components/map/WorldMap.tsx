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

// --- pre-compiled Path2D geometry in crisp 4096px world-sheet space -----------------------------------------------
// Baking the entire static world (ocean, graticule, 175 countries, real-time Greyline, ambient corridors, and
// 175 radio nodes) into ONE 4096x2790 sheet once per minute means every pan/zoom/animation frame is just
// 1-2 hardware drawImage blits + 1-2 vector highlights + 6 dots (<0.5ms per frame -> locked 120fps!).

const SHEET_W = 4096
const SHEET_H = Math.round(SHEET_W * MAP_HEIGHT)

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
        const x = nx * SHEET_W
        const y = ny * SHEET_W
        if (i === 0) fill.moveTo(x, y)
        else fill.lineTo(x, y)
        const [pl, pa] = unwrapped[i - 1] ?? [lon, lat]
        const onSeam = i > 0 && Math.abs(pl) % 360 === 180 && Math.abs(lon) % 360 === 180 && pl === lon
        if (i > 0 && !onSeam) {
          const [pnx, pny] = project(pa, pl + offset)
          stroke.moveTo(pnx * SHEET_W, pny * SHEET_W)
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

type RadioNode = { code: string; x: number; y: number; nx: number; ny: number; nz: number; weight: number }

/** Paint the static base landmass + ocean + graticule sheet ONCE per theme (reused across solar-minute updates). */
const staticLandCache = new Map<ThemeMode, HTMLCanvasElement>()

function getStaticLandSheet(theme: ThemeMode): HTMLCanvasElement {
  let cached = staticLandCache.get(theme)
  if (cached) return cached

  cached = document.createElement('canvas')
  cached.width = SHEET_W
  cached.height = SHEET_H
  const ctx = cached.getContext('2d', { alpha: false })!
  const look = MAP_LOOK[theme]

  // 1. Deep ocean gradient
  const grad = ctx.createLinearGradient(0, 0, 0, SHEET_H)
  grad.addColorStop(0, look.oceanTop)
  grad.addColorStop(0.5, look.oceanMid)
  grad.addColorStop(1, look.oceanBottom)
  ctx.fillStyle = grad
  ctx.fillRect(0, 0, SHEET_W, SHEET_H)

  // 2. Crisp graticule, equator, dashed tropics & architectural intersection ticks
  ctx.strokeStyle = look.graticule
  ctx.lineWidth = 1.5
  ctx.beginPath()
  for (const lon of GRATICULE_LONS) {
    const x = ((lon + 180) / 360) * SHEET_W
    ctx.moveTo(x, 0)
    ctx.lineTo(x, SHEET_H)
  }
  for (const lat of GRATICULE_LATS) {
    if (lat === 0) continue
    const y = project(lat, 0)[1] * SHEET_W
    ctx.moveTo(0, y)
    ctx.lineTo(SHEET_W, y)
  }
  ctx.stroke()

  const eqY = project(0, 0)[1] * SHEET_W
  ctx.strokeStyle = look.equator
  ctx.lineWidth = 1.9
  ctx.beginPath()
  ctx.moveTo(0, eqY)
  ctx.lineTo(SHEET_W, eqY)
  ctx.stroke()

  ctx.save()
  ctx.strokeStyle = look.graticule
  ctx.lineWidth = 1.4
  ctx.setLineDash([10, 16])
  ctx.beginPath()
  for (const lat of TROPIC_LATS) {
    const y = project(lat, 0)[1] * SHEET_W
    ctx.moveTo(0, y)
    ctx.lineTo(SHEET_W, y)
  }
  ctx.stroke()
  ctx.restore()

  // Precision crosshair registration marks at 30-deg grid intersections
  ctx.strokeStyle = look.labelMuted
  ctx.lineWidth = 1.5
  ctx.beginPath()
  for (const lon of GRATICULE_LONS) {
    const x = ((lon + 180) / 360) * SHEET_W
    for (const lat of GRATICULE_LATS) {
      const y = project(lat, 0)[1] * SHEET_W
      ctx.moveTo(x - 7, y)
      ctx.lineTo(x + 7, y)
      ctx.moveTo(x, y - 7)
      ctx.lineTo(x, y + 7)
    }
  }
  ctx.stroke()

  // 3. Four neighbour-safe architectural landmass shades + razor-crisp coastlines & borders
  for (let tIdx = 0; tIdx < 4; tIdx++) {
    ctx.fillStyle = look.tones[tIdx]
    ctx.fill(TONE_BATCHES[tIdx])
  }
  ctx.strokeStyle = look.coast
  ctx.globalAlpha = theme === 'dark' ? 0.82 : 0.9
  ctx.lineWidth = 2
  ctx.lineJoin = 'bevel'
  ctx.stroke(ALL_BORDERS)
  ctx.globalAlpha = 1

  // 3b. Etched Swiss cartographic coordinate labels (baked once into static sheet — zero runtime cost)
  ctx.save()
  ctx.fillStyle = look.labelMuted
  ctx.font = '500 20px "IBM Plex Mono", ui-monospace, Menlo, monospace'
  ctx.textBaseline = 'bottom'
  for (const lat of GRATICULE_LATS) {
    const y = project(lat, 0)[1] * SHEET_W - 8
    const tag = lat === 0 ? '00° EQ' : `${Math.abs(lat)}°${lat > 0 ? 'N' : 'S'}`
    for (const anchorLon of [-150, 30]) {
      const x = ((anchorLon + 180) / 360) * SHEET_W + 10
      ctx.fillText(tag, x, y)
    }
  }
  for (const lon of [-120, -60, 0, 60, 120]) {
    const x = ((lon + 180) / 360) * SHEET_W + 10
    const tag = lon === 0 ? '000°' : `${Math.abs(lon)}°${lon > 0 ? 'E' : 'W'}`
    ctx.fillText(tag, x, eqY - 8)
  }
  ctx.restore()

  // 4. Static ambient shortwave corridor tracks (wrapped cleanly across left/right edges)
  ctx.save()
  ctx.strokeStyle = look.ambientArc
  ctx.globalAlpha = theme === 'dark' ? 0.2 : 0.18
  ctx.lineWidth = 1.8
  ctx.setLineDash([8, 12])
  for (const arc of AMBIENT_ARCS) {
    for (const tileShift of [-1, 0, 1]) {
      ctx.beginPath()
      arc.pts.forEach(([ax, ay], idx) => {
        const sx = (ax + tileShift) * SHEET_W
        const sy = ay * SHEET_W
        if (idx === 0) ctx.moveTo(sx, sy)
        else ctx.lineTo(sx, sy)
      })
      ctx.stroke()
    }
  }
  ctx.restore()

  staticLandCache.set(theme, cached)
  return cached
}

/** Paint the composite world sheet (base land + real-time Greyline + sun + radio constellation). Runs only once/min or on theme/data change! */
function paintCompositeWorldSheet(
  target: HTMLCanvasElement,
  theme: ThemeMode,
  sunPt: LatLon,
  term: ReturnType<typeof terminatorCurve>,
  nodes: RadioNode[],
) {
  if (target.width !== SHEET_W || target.height !== SHEET_H) {
    target.width = SHEET_W
    target.height = SHEET_H
  }
  const ctx = target.getContext('2d', { alpha: false })
  if (!ctx) return
  const look = MAP_LOOK[theme]

  // Copy static land sheet in ~0.2ms
  ctx.drawImage(getStaticLandSheet(theme), 0, 0)

  // Real-time astronomical Day/Night Greyline veil & golden twilight ribbon
  const pts = term.points
  if (pts.length >= 2) {
    ctx.beginPath()
    pts.forEach(([px, py], i) => {
      const sx = px * SHEET_W
      const sy = py * SHEET_W
      if (i === 0) ctx.moveTo(sx, sy)
      else ctx.lineTo(sx, sy)
    })
    const edgeY = term.nightIsNorth ? 0 : SHEET_H
    ctx.lineTo(SHEET_W, edgeY)
    ctx.lineTo(0, edgeY)
    ctx.closePath()
    ctx.fillStyle = look.nightFill
    ctx.fill()

    ctx.beginPath()
    pts.forEach(([px, py], i) => {
      const sx = px * SHEET_W
      const sy = py * SHEET_W
      if (i === 0) ctx.moveTo(sx, sy)
      else ctx.lineTo(sx, sy)
    })
    ctx.save()
    ctx.strokeStyle = look.twilight
    ctx.globalAlpha = theme === 'dark' ? 0.08 : 0.07
    ctx.lineWidth = 10
    ctx.stroke()
    ctx.globalAlpha = theme === 'dark' ? 0.65 : 0.6
    ctx.lineWidth = 2.2
    ctx.setLineDash([14, 10])
    ctx.stroke()
    ctx.restore()
  }

  // Subsolar astronomical crosshair reticle (zero blurry glow)
  const [sunX, sunY] = project(sunPt[0], sunPt[1])
  const sSunX = sunX * SHEET_W
  const sSunY = sunY * SHEET_W
  ctx.save()
  ctx.strokeStyle = look.sunColor
  ctx.fillStyle = look.sunColor
  ctx.globalAlpha = 0.72
  ctx.lineWidth = 2.2
  ctx.beginPath()
  ctx.arc(sSunX, sSunY, 15, 0, Math.PI * 2)
  ctx.moveTo(sSunX - 24, sSunY)
  ctx.lineTo(sSunX - 10, sSunY)
  ctx.moveTo(sSunX + 10, sSunY)
  ctx.lineTo(sSunX + 24, sSunY)
  ctx.moveTo(sSunX, sSunY - 24)
  ctx.lineTo(sSunX, sSunY - 10)
  ctx.moveTo(sSunX, sSunY + 10)
  ctx.lineTo(sSunX, sSunY + 24)
  ctx.stroke()
  ctx.fillRect(sSunX - 3, sSunY - 3, 6, 6)
  ctx.restore()

  // Architectural broadcast nodes: crisp square markers + wireframe registration frames on major hubs
  const [sunNx, sunNy, sunNz] = latLonToXYZ(sunPt[0], sunPt[1], 1)
  ctx.lineWidth = 1.6
  for (const node of nodes) {
    const sx = node.x * SHEET_W
    const sy = node.y * SHEET_W
    const isNight = node.nx * sunNx + node.ny * sunNy + node.nz * sunNz < -0.06
    const half = 2.6 + node.weight * 3.6
    const col = isNight ? look.nodeNight : look.nodeDay

    if (node.weight > 0.56) {
      const box = half + 6
      ctx.strokeStyle = col
      ctx.globalAlpha = theme === 'dark' ? (isNight ? 0.34 : 0.22) : 0.28
      ctx.strokeRect(sx - box, sy - box, box * 2, box * 2)
    }
    ctx.fillStyle = col
    ctx.globalAlpha = isNight ? 0.92 : 0.72
    ctx.fillRect(sx - half, sy - half, half * 2, half * 2)
  }
  ctx.globalAlpha = 1
}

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
  const nodes = useMemo<RadioNode[]>(() => {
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
    zoomAnchorSx: 0,
    zoomAnchorSy: 0,
    zoomEasing: false,
    flying: false,
    vx: 0,
    vy: 0,
    viewRight: rightInset,
    viewBottom: bottomInset,
    initialized: false,
  })

  const sizeRef = useRef({ w: 1280, h: 800, dpr: 2 })
  const [sunMinute, setSunMinute] = useState(0)
  const sunRef = useRef<{ pt: LatLon; term: ReturnType<typeof terminatorCurve> }>({
    pt: subsolarPoint(),
    term: terminatorCurve(subsolarPoint()),
  })
  const worldSheetRef = useRef<HTMLCanvasElement | null>(null)
  const signalArcRef = useRef<{ pts: [number, number][]; start: number } | null>(null)
  const prevSelected = useRef(selectedCode)

  const propsRef = useRef({ theme, selectedCode, playing, bottomInset, rightInset, reduceMotion, compact, spin })
  propsRef.current = { theme, selectedCode, playing, bottomInset, rightInset, reduceMotion, compact, spin }

  const minZoomFor = useCallback((w: number, h: number, rInset: number, bInset: number) => {
    const visW = Math.max(w - rInset, 280)
    const visH = Math.max(h - bInset, 220)
    return Math.max(visW * 0.96, (visH / MAP_HEIGHT) * 1.03, 640)
  }, [])

  const clampCy = useCallback((cy: number, zoom: number, visH: number) => {
    const halfVis = (visH * 0.5) / zoom
    if (halfVis >= MAP_HEIGHT * 0.5) return MAP_HEIGHT * 0.5
    return Math.max(halfVis, Math.min(MAP_HEIGHT - halfVis, cy))
  }, [])

  // Refresh subsolar Greyline once per minute
  useEffect(() => {
    const update = () => {
      const pt = subsolarPoint()
      sunRef.current = { pt, term: terminatorCurve(pt) }
      setSunMinute(m => m + 1)
    }
    const id = setInterval(update, 60_000)
    return () => clearInterval(id)
  }, [])

  // Rebuild composite 4096px world sheet ONLY when theme, countries, or solar minute changes (~12ms once!)
  // biome-ignore lint/correctness/useExhaustiveDependencies: `sunMinute` triggers the 60s Greyline repaint
  useEffect(() => {
    if (!worldSheetRef.current) worldSheetRef.current = document.createElement('canvas')
    paintCompositeWorldSheet(worldSheetRef.current, theme, sunRef.current.pt, sunRef.current.term, nodes)
  }, [theme, nodes, sunMinute])

  // Fly smoothly to newly selected country & launch geodesic signal arc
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
    c.zoomEasing = false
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
    c.targetZoom = Math.max(minZ, Math.min(minZ * 8.5, (c.flying ? c.targetZoom : c.zoom) * factor))
    if (!c.flying) {
      c.targetCx = c.cx
      c.targetCy = clampCy(c.cy, c.targetZoom, Math.max(h - propsRef.current.bottomInset, 220))
    }
    c.flying = true
    c.zoomEasing = false
  }, [zoomCommand, minZoomFor, clampCy])

  // ResizeObserver for crisp native Retina DPR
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
      } else if (cam.current.zoom < minZ) {
        const visH = Math.max(rect.height - propsRef.current.bottomInset, 220)
        cam.current.zoom = minZ
        cam.current.targetZoom = Math.max(cam.current.targetZoom, minZ)
        cam.current.cy = clampCy(cam.current.cy, minZ, visH)
        cam.current.targetCy = clampCy(cam.current.targetCy, cam.current.targetZoom, visH)
      }
    }

    syncSize()
    const ro = new ResizeObserver(syncSize)
    ro.observe(el)
    return () => ro.disconnect()
  }, [minZoomFor, clampCy])

  // Ultra-light 120fps render loop: 1-2 GPU texture blits + 1-2 vector highlights + 6 pulse dots (<0.5ms/frame!)
  useEffect(() => {
    let raf = 0
    let prevT = performance.now()
    const lastBeacon = { x: -1, y: -1, o: -1 }

    const draw = (now: number) => {
      raf = requestAnimationFrame(draw)
      const dt = Math.min((now - prevT) / 1000, 0.05)
      prevT = now

      const canvas = canvasRef.current
      const sheet = worldSheetRef.current
      if (!canvas || !sheet) return
      const ctx = canvas.getContext('2d', { alpha: false })
      if (!ctx) return

      const { w, h, dpr } = sizeRef.current
      const { theme: curTheme, selectedCode: selCode, playing: curPlaying, bottomInset: bIn, rightInset: rIn, reduceMotion: rm, spin: isSpin } = propsRef.current
      const look = MAP_LOOK[curTheme]
      const c = cam.current

      const kOff = rm ? 1 : 1 - Math.exp(-dt * 10)
      c.viewRight += (rIn - c.viewRight) * kOff
      c.viewBottom += (bIn - c.viewBottom) * kOff
      if (Math.abs(rIn - c.viewRight) < 0.3) c.viewRight = rIn
      if (Math.abs(bIn - c.viewBottom) < 0.3) c.viewBottom = bIn

      const visW = Math.max(w - c.viewRight, 240)
      const visH = Math.max(h - c.viewBottom, 200)
      const vcx = visW * 0.5
      const vcy = visH * 0.5

      // Silky camera kinematics: scan sweep, fly-to, cursor-anchored wheel zoom easing, or drag inertia
      if (isSpin && !rm && !c.flying) {
        c.cx = wrapX(c.cx + dt * 0.34)
      } else if (c.flying) {
        const k = rm ? 1 : 1 - Math.exp(-dt * 6.2)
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
      } else {
        if (c.zoomEasing) {
          const kZoom = rm ? 1 : 1 - Math.exp(-dt * 18)
          const prevZoom = c.zoom
          const nextZoom = prevZoom + (c.targetZoom - prevZoom) * kZoom
          const wx = wrapX(c.cx) + (c.zoomAnchorSx - vcx) / prevZoom
          const wy = c.cy + (c.zoomAnchorSy - vcy) / prevZoom
          c.zoom = nextZoom
          c.cx = wrapX(wx - (c.zoomAnchorSx - vcx) / nextZoom)
          c.cy = clampCy(wy - (c.zoomAnchorSy - vcy) / nextZoom, nextZoom, visH)
          if (Math.abs(c.targetZoom - nextZoom) < 0.4) {
            c.zoom = c.targetZoom
            c.zoomEasing = false
          }
        }
        if (Math.abs(c.vx) > 1e-5 || Math.abs(c.vy) > 1e-5) {
          c.cx = wrapX(c.cx + c.vx * dt)
          c.cy = clampCy(c.cy + c.vy * dt, c.zoom, visH)
          const damp = Math.exp(-dt * 7.5)
          c.vx *= damp
          c.vy *= damp
          if (Math.abs(c.vx) < 1e-5) c.vx = 0
          if (Math.abs(c.vy) < 1e-5) c.vy = 0
        }
      }

      if (c.viewBottom === 0 && !c.flying) {
        c.cy = clampCy(c.cy, c.zoom, h)
      }

      const scale = c.zoom
      const normCx = wrapX(c.cx)
      const worldXToScreen = (wx: number) => vcx + (wx - normCx) * scale
      const worldYToScreen = (wy: number) => vcy + (wy - c.cy) * scale
      const minTile = Math.floor(-vcx / scale + normCx)
      const maxTile = Math.ceil((w - vcx) / scale + normCx)
      const mapH = scale * MAP_HEIGHT
      const ty = vcy - c.cy * scale

      ctx.setTransform(dpr, 0, 0, dpr, 0, 0)

      // Fill top/bottom polar ocean margin only if visible
      if (ty > 0) {
        ctx.fillStyle = look.oceanTop
        ctx.fillRect(0, 0, w, Math.ceil(ty) + 1)
      }
      if (ty + mapH < h) {
        ctx.fillStyle = look.oceanBottom
        ctx.fillRect(0, Math.floor(ty + mapH) - 1, w, h - Math.floor(ty + mapH) + 2)
      }

      // 1. Hardware GPU blit of pre-rendered 4096px composite world sheet (1-2 calls total!)
      const tileScale = scale / SHEET_W
      const invTileScale = 1 / tileScale
      const hCode = hoverRef.current

      for (let tile = minTile; tile <= maxTile; tile++) {
        const tx = vcx + (tile - normCx) * scale
        ctx.drawImage(sheet, tx, ty, scale, mapH)

        // 2. Live vector highlight for hovered & selected country (only 1-2 polygons!)
        if (hCode && hCode !== selCode) {
          const hv = COUNTRY_VECTORS.get(hCode)
          if (hv) {
            ctx.save()
            ctx.translate(tx, ty)
            ctx.scale(tileScale, tileScale)
            ctx.fillStyle = look.hover
            ctx.fill(hv.fill)
            ctx.strokeStyle = look.hoverOutline
            ctx.lineWidth = 1.5 * invTileScale
            ctx.lineJoin = 'bevel'
            ctx.stroke(hv.stroke)
            ctx.restore()
          }
        }

        const sv = COUNTRY_VECTORS.get(selCode)
        if (sv) {
          ctx.save()
          ctx.translate(tx, ty)
          ctx.scale(tileScale, tileScale)
          ctx.fillStyle = look.selected
          ctx.fill(sv.fill)
          ctx.strokeStyle = look.selectedOutline
          ctx.lineWidth = 1.8 * invTileScale
          ctx.lineJoin = 'bevel'
          ctx.stroke(sv.stroke)
          ctx.restore()
        }
      }

      // 3. Lightweight square signal packets gliding along ambient shortwave corridors
      const tSec = rm ? 3.5 : now * 0.001
      ctx.fillStyle = look.ambientArc
      ctx.strokeStyle = look.ambientArc
      ctx.lineWidth = 1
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
            ctx.globalAlpha = pulseAlpha * 0.35
            ctx.strokeRect(sx - 4.5, sy - 4.5, 9, 9)
            ctx.globalAlpha = pulseAlpha * 0.9
            ctx.fillRect(sx - 1.75, sy - 1.75, 3.5, 3.5)
          }
        }
      }
      ctx.globalAlpha = 1

      // 4. Active geodesic tuning SignalArc when switching countries or hitting Scan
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
            ctx.lineWidth = 1.75
            ctx.setLineDash([5, 4])
            ctx.stroke()
            ctx.setLineDash([])

            const hx = worldXToScreen(head[0] + tile)
            const hy = worldYToScreen(head[1])
            ctx.strokeStyle = look.signalArc
            ctx.globalAlpha = fade * 0.6
            ctx.lineWidth = 1.25
            ctx.strokeRect(hx - 6, hy - 6, 12, 12)
            ctx.fillStyle = look.signalArc
            ctx.globalAlpha = fade
            ctx.fillRect(hx - 2.5, hy - 2.5, 5, 5)
          }
          ctx.restore()
        }
      }

      // 5. Playing station precision crosshair reticle, telemetry rings & floating DOM beacon tag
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
              const rad = 9 + phase * 52
              ctx.strokeStyle = look.beacon
              ctx.globalAlpha = (1 - phase) ** 1.45 * 0.72
              ctx.lineWidth = 1.25
              ctx.beginPath()
              ctx.arc(sx, sy, rad, 0, Math.PI * 2)
              ctx.stroke()
            }
          } else {
            ctx.strokeStyle = look.beacon
            ctx.globalAlpha = 0.75
            ctx.lineWidth = 1.3
            ctx.strokeRect(sx - 9, sy - 9, 18, 18)
          }
          // Precision 4-arm targeting reticle + square signal diode
          ctx.strokeStyle = look.selectedOutline
          ctx.globalAlpha = 0.9
          ctx.lineWidth = 1.4
          ctx.beginPath()
          ctx.moveTo(sx - 13, sy)
          ctx.lineTo(sx - 6, sy)
          ctx.moveTo(sx + 6, sy)
          ctx.lineTo(sx + 13, sy)
          ctx.moveTo(sx, sy - 13)
          ctx.lineTo(sx, sy - 6)
          ctx.moveTo(sx, sy + 6)
          ctx.lineTo(sx, sy + 13)
          ctx.stroke()
          ctx.fillStyle = look.selectedOutline
          ctx.globalAlpha = 1
          ctx.fillRect(sx - 4, sy - 4, 8, 8)
          ctx.fillStyle = look.beacon
          ctx.fillRect(sx - 2.5, sy - 2.5, 5, 5)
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
  }, [clampCy])

  // --- Pointer, smooth wheel & multi-touch pan/zoom/tap interaction ------------------------------------------------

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
    c.zoomEasing = false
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
            const nextZ = Math.max(minZ, Math.min(minZ * 8.5, c.zoom * factor))
            const wx = wrapX(c.cx) + (mx - visW * 0.5) / c.zoom
            const wy = c.cy + (my - visH * 0.5) / c.zoom
            c.zoom = nextZ
            c.targetZoom = nextZ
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
        const dt = Math.max(e.timeStamp - d.lastT, 8) / 1000
        const visH = Math.max(h - c.viewBottom, 200)
        c.cx = wrapX(c.cx - dx / c.zoom)
        c.cy = clampCy(c.cy - dy / c.zoom, c.zoom, visH)
        // Smooth exponential velocity filter so flick-inertia glides like Apple Maps
        const instVx = (-dx / c.zoom) / dt
        const instVy = (-dy / c.zoom) / dt
        c.vx = c.vx * 0.65 + instVx * 0.35
        c.vy = c.vy * 0.65 + instVy * 0.35
        d.lastX = e.clientX
        d.lastY = e.clientY
        d.lastT = e.timeStamp
        return
      }
    }

    if (e.pointerType === 'touch') return
    if (e.timeStamp - lastHoverCheck.current >= 32) {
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
      } else if (e.timeStamp - d.lastT > 60) {
        // User paused before lifting finger — stop instead of drifting
        cam.current.vx = 0
        cam.current.vy = 0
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
    const minZ = minZoomFor(rect.width, rect.height, c.viewRight, c.viewBottom)

    const delta = e.deltaMode === 1 ? e.deltaY * 18 : e.deltaY
    const zoomFactor = Math.exp(-delta * (e.ctrlKey ? 0.01 : 0.0024))
    const baseZoom = c.zoomEasing ? c.targetZoom : c.zoom
    c.targetZoom = Math.max(minZ, Math.min(minZ * 8.5, baseZoom * zoomFactor))
    c.zoomAnchorSx = mx
    c.zoomAnchorSy = my
    c.zoomEasing = true
  }, [minZoomFor])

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

      {/* Playing station architectural beacon callout */}
      {playing && (
        <div
          ref={beaconRef}
          aria-hidden="true"
          className="pointer-events-none absolute left-0 top-0 z-10 will-change-transform"
          style={{ opacity: 0 }}
        >
          <div className="flex flex-col items-center" style={{ transform: 'translate(-50%, calc(-100% - 10px))' }}>
            <div className="flex max-w-[236px] items-center gap-2 whitespace-nowrap rounded-[2px] border border-border border-l-[3px] border-l-accent bg-surface-raised px-2.5 py-1.5 shadow-dropdown">
              <EqBars playing={playing.isPlaying} />
              <span className="truncate font-sans text-[0.76rem] font-semibold leading-tight text-foreground">{playing.name}</span>
              <span className="border-l border-border pl-2 font-mono text-[0.55rem] font-semibold uppercase tracking-[0.14em] text-accent">
                {playing.code}
              </span>
            </div>
            <span className="h-3 w-px bg-accent" />
          </div>
        </div>
      )}

      {/* Hover country architectural telemetry card */}
      <div ref={tipRef} className="pointer-events-none absolute left-0 top-0 z-20" aria-hidden="true">
        {hoverCode && (
          <div className="flex items-center gap-3 whitespace-nowrap rounded-[2px] border border-border bg-surface-raised px-3 py-2 shadow-dropdown animate-fade-in">
            <CountryTag code={hoverCode} />
            <div className="min-w-0">
              <span className="block font-serif text-[0.96rem] font-semibold leading-tight text-foreground">
                {countryName(hoverCode, hovered?.name)}
              </span>
              <div className="mt-0.5 flex items-center gap-2 font-mono text-[0.56rem] uppercase tracking-[0.14em] text-foreground-muted">
                {hovered && <span>{hovered.stationcount} stations</span>}
                {hoverPhase && hoverTime && (
                  <>
                    <span>·</span>
                    <span className="inline-flex items-center gap-1">
                      <Icon name={hoverPhase === 'day' ? 'sun' : hoverPhase === 'twilight' ? 'twilight' : 'moon'} size={10} className="text-accent" />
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
