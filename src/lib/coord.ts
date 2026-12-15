import { centroidOf } from './centroids'

/** Instrument-style coordinate readout for a country, e.g. `38.0°N 097.0°W`. */
export function formatCoord(code: string): string {
  const c = centroidOf(code)
  if (!c) return '—'
  const lat = `${Math.abs(c[0]).toFixed(1).padStart(4, '0')}°${c[0] >= 0 ? 'N' : 'S'}`
  const lon = `${Math.abs(c[1]).toFixed(1).padStart(5, '0')}°${c[1] >= 0 ? 'E' : 'W'}`
  return `${lat} ${lon}`
}
