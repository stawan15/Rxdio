import type { LatLon } from './centroids'
import { latLonToXYZ } from './geo'

/** Point on Earth where the sun is directly overhead (declination + equation of time). */
export function subsolarPoint(date = new Date()): LatLon {
  const dayOfYear = (date.getTime() - Date.UTC(date.getUTCFullYear(), 0, 0)) / 864e5
  const declination = -23.44 * Math.cos(((2 * Math.PI) / 365) * (dayOfYear + 10))
  const b = ((2 * Math.PI) / 364) * (dayOfYear - 81)
  const eqTimeMin = 9.87 * Math.sin(2 * b) - 7.53 * Math.cos(b) - 1.5 * Math.sin(b)
  const utcHours = date.getUTCHours() + date.getUTCMinutes() / 60 + date.getUTCSeconds() / 3600
  const lon = (12 - utcHours - eqTimeMin / 60) * 15
  return [declination, ((lon + 540) % 360) - 180]
}

export type SolarPhase = 'day' | 'twilight' | 'night'

/** Real-time astronomical light phase at a given lat/lon based on the subsolar vector. */
export function solarPhaseAt([lat, lon]: LatLon, date = new Date()): SolarPhase {
  const [px, py, pz] = latLonToXYZ(lat, lon, 1)
  const [sx, sy, sz] = latLonToXYZ(...subsolarPoint(date), 1)
  const dot = px * sx + py * sy + pz * sz
  if (dot > 0.08) return 'day'
  if (dot > -0.14) return 'twilight'
  return 'night'
}

/** Approximate solar local wall-clock time (HH:MM) derived from longitude. */
export function approxLocalTime(lon: number, date = new Date()): string {
  const offsetHours = Math.round(lon / 15)
  const utcMins = date.getUTCHours() * 60 + date.getUTCMinutes()
  const localMins = ((utcMins + offsetHours * 60) % 1440 + 1440) % 1440
  const hh = String(Math.floor(localMins / 60)).padStart(2, '0')
  const mm = String(localMins % 60).padStart(2, '0')
  return `${hh}:${mm}`
}

/** Compact formatted coordinates like "15.9°N · 101.0°E". */
export function formatCoords([lat, lon]: LatLon): string {
  const ns = lat >= 0 ? 'N' : 'S'
  const ew = lon >= 0 ? 'E' : 'W'
  return `${Math.abs(lat).toFixed(1)}°${ns} · ${Math.abs(lon).toFixed(1)}°${ew}`
}
