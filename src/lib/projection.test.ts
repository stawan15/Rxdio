import { describe, expect, it } from 'vitest'
import { geodesicPoints, MAP_HEIGHT, project, shortestDeltaX, terminatorCurve, unproject } from './projection'

describe('projection', () => {
  it('round-trips lat/lon through Miller Cylindrical projection', () => {
    for (const [lat, lon] of [[13.75, 100.5], [-33.87, 151.21], [51.5, -0.12], [64.15, -21.94], [0, 0]] as const) {
      const [x, y] = project(lat, lon)
      expect(x).toBeGreaterThanOrEqual(0)
      expect(x).toBeLessThanOrEqual(1)
      expect(y).toBeGreaterThanOrEqual(0)
      expect(y).toBeLessThanOrEqual(MAP_HEIGHT)
      const back = unproject(x, y)
      expect(back).not.toBeNull()
      expect(back![0]).toBeCloseTo(lat, 5)
      expect(back![1]).toBeCloseTo(lon, 5)
    }
  })

  it('wraps longitudes seamlessly on unproject and shortestDeltaX', () => {
    const [, y] = project(15, 100)
    expect(unproject(1.25, y)![1]).toBeCloseTo(-90, 5)
    expect(shortestDeltaX(0.9, 0.1)).toBeCloseTo(0.2, 5)
    expect(shortestDeltaX(0.1, 0.9)).toBeCloseTo(-0.2, 5)
  })

  it('places polar night on the north pole in December and south pole in June', () => {
    const dec = terminatorCurve([-23.3, 0])
    const jun = terminatorCurve([23.4, 0])
    expect(dec.nightIsNorth).toBe(true)
    expect(jun.nightIsNorth).toBe(false)
    expect(dec.points.length).toBe(181)
  })

  it('unwraps trans-Pacific geodesic paths smoothly without jumping across the map', () => {
    const pts = geodesicPoints([35.68, 139.69], [34.05, -118.24], 32)
    for (let i = 1; i < pts.length; i++) {
      expect(Math.abs(pts[i][0] - pts[i - 1][0])).toBeLessThan(0.1)
    }
  })
})
