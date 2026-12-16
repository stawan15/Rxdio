import { latLonToXYZ, xyzToLatLon, type LatLon } from './geo'

const RAD = Math.PI / 180
const DEG = 180 / Math.PI
const MAX_LAT = 82

function millerY(latDeg: number): number {
  const clamped = Math.max(-MAX_LAT, Math.min(MAX_LAT, latDeg))
  return 1.25 * Math.log(Math.tan(Math.PI / 4 + 0.4 * clamped * RAD))
}

const Y_MAX = millerY(MAX_LAT)

/** Normalized map height for width = 1 (isotropic 1:1 scale at the equator). */
export const MAP_HEIGHT = Y_MAX / Math.PI

/** Project [lat, lon] to normalized Miller Cylindrical coordinates [x ∈ 0..1, y ∈ 0..MAP_HEIGHT]. */
export function project(lat: number, lon: number): [number, number] {
  const x = (lon + 180) / 360
  const y = (Y_MAX - millerY(lat)) / (2 * Math.PI)
  return [x, y]
}

/** Inverse Miller projection back to [lat, lon], wrapping x seamlessly across ±180°. */
export function unproject(x: number, y: number): LatLon | null {
  if (y < 0 || y > MAP_HEIGHT) return null
  const wrappedX = ((x % 1) + 1) % 1
  const lon = wrappedX * 360 - 180
  const my = Y_MAX - y * 2 * Math.PI
  const lat = 2.5 * (Math.atan(Math.exp(0.8 * my)) - Math.PI / 4) * DEG
  return [lat, lon]
}

/** Wrap a normalized X coordinate into [0, 1). */
export function wrapX(x: number): number {
  return ((x % 1) + 1) % 1
}

/** Shortest signed horizontal delta from `fromX` to `toX` in wrapped [0, 1) world space. */
export function shortestDeltaX(fromX: number, toX: number): number {
  let d = wrapX(toX) - wrapX(fromX)
  if (d > 0.5) d -= 1
  else if (d < -0.5) d += 1
  return d
}

/**
 * Compute the real-time astronomical day/night terminator curve across lon ∈ [-180, 180].
 * Returns projected [x, y] points along the terminator plus `nightIsNorth` (true in northern winter).
 */
export function terminatorCurve([sunLat, sunLon]: LatLon, steps = 180): { points: [number, number][]; nightIsNorth: boolean } {
  const safeLat = Math.abs(sunLat) < 0.08 ? (sunLat >= 0 ? 0.08 : -0.08) : sunLat
  const tanSun = Math.tan(safeLat * RAD)
  const points: [number, number][] = []
  for (let i = 0; i <= steps; i++) {
    const lon = -180 + (i / steps) * 360
    const lat = Math.atan(-Math.cos((lon - sunLon) * RAD) / tanSun) * DEG
    points.push(project(lat, lon))
  }
  return { points, nightIsNorth: sunLat < 0 }
}

/** Sample a smooth geodesic (great-circle) path with continuous unwrapped X coordinates (crosses Pacific/Atlantic cleanly). */
export function geodesicPoints(from: LatLon, to: LatLon, steps = 48): [number, number][] {
  const [ax, ay, az] = latLonToXYZ(from[0], from[1], 1)
  const [bx, by, bz] = latLonToXYZ(to[0], to[1], 1)
  const dot = Math.max(-1, Math.min(1, ax * bx + ay * by + az * bz))
  const omega = Math.acos(dot)
  const sinOmega = Math.sin(omega)

  const pts: [number, number][] = []
  let shift = 0
  let prevRawX = 0

  for (let i = 0; i <= steps; i++) {
    const t = i / steps
    let px: number
    let py: number
    let pz: number
    if (sinOmega < 1e-4) {
      px = ax + (bx - ax) * t
      py = ay + (by - ay) * t
      pz = az + (bz - az) * t
    } else {
      const w0 = Math.sin((1 - t) * omega) / sinOmega
      const w1 = Math.sin(t * omega) / sinOmega
      px = ax * w0 + bx * w1
      py = ay * w0 + by * w1
      pz = az * w0 + bz * w1
    }
    const [lat, lon] = xyzToLatLon(px, py, pz)
    const [rawX, y] = project(lat, lon)
    if (i > 0) {
      if (rawX - prevRawX > 0.5) shift -= 1
      else if (rawX - prevRawX < -0.5) shift += 1
    }
    prevRawX = rawX
    pts.push([rawX + shift, y])
  }
  return pts
}
