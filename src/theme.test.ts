import { describe, expect, it } from 'vitest'
import { ACCENT, GLOBE_LOOK, THEME_COLOR, THEME_SWATCH, THEMES, accentHex } from './theme'

const channel = (v: number) => {
  const c = v / 255
  return c <= 0.03928 ? c / 12.92 : ((c + 0.055) / 1.055) ** 2.4
}

const luminance = (hex: string) => {
  const [r, g, b] = [1, 3, 5].map(i => Number.parseInt(hex.slice(i, i + 2), 16))
  return 0.2126 * channel(r) + 0.7152 * channel(g) + 0.0722 * channel(b)
}

const contrast = (a: string, b: string) => {
  const [hi, lo] = [luminance(a), luminance(b)].sort((x, y) => y - x)
  return (hi + 0.05) / (lo + 0.05)
}

describe('theme palette', () => {
  it('uses one dark-green accent that passes AA on black, white and as a button fill', () => {
    expect(contrast(ACCENT, '#000000')).toBeGreaterThanOrEqual(4.5)
    expect(contrast(ACCENT, '#ffffff')).toBeGreaterThanOrEqual(4.5)
    expect(contrast('#ffffff', ACCENT)).toBeGreaterThanOrEqual(4.5)
    expect(accentHex('dark')).toBe(ACCENT)
    expect(accentHex('light')).toBe(ACCENT)
  })

  it('keeps the chrome colours monochrome and in sync with the globe looks', () => {
    expect(THEME_COLOR).toEqual({ dark: '#000000', light: '#ffffff' })
    expect(THEMES.map(t => t.mode)).toEqual(['dark', 'light'])
    expect(THEME_SWATCH.dark).toEqual(['#000000', ACCENT])
    expect(THEME_SWATCH.light).toEqual(['#ffffff', ACCENT])
    for (const look of Object.values(GLOBE_LOOK)) {
      expect(look.selected).toBe(ACCENT)
      expect(look.pin).toBe(ACCENT)
      expect(look.tones).toHaveLength(4)
    }
  })
})
