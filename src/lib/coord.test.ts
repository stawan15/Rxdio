import { describe, expect, it } from 'vitest'
import { formatCoord } from './coord'

describe('formatCoord', () => {
  it('formats hemispheres with instrument-style zero padding', () => {
    expect(formatCoord('US')).toBe('38.0°N 097.0°W')
    expect(formatCoord('TH')).toBe('15.0°N 100.0°E')
    expect(formatCoord('BR')).toBe('10.0°S 055.0°W')
  })

  it('falls back to an em dash for unknown codes', () => {
    expect(formatCoord('ZZ')).toBe('—')
  })
})
