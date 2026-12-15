import { describe, expect, it } from 'vitest'
import { GLOBE_LOOK, THEME_COLOR, THEME_PALETTE, THEME_SWATCH, THEMES, accentHex } from './theme'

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
  it('keeps both themes readable: foreground, accent text and accent buttons pass AA', () => {
    for (const mode of ['dark', 'light'] as const) {
      const { surface, accent, accentFg, foreground } = THEME_PALETTE[mode]
      expect(contrast(foreground, surface)).toBeGreaterThanOrEqual(4.5)
      expect(contrast(accent, surface)).toBeGreaterThanOrEqual(4.5)
      expect(contrast(accentFg, accent)).toBeGreaterThanOrEqual(4.5)
    }
    expect(accentHex('dark')).toBe('#ff7a33')
    expect(accentHex('light')).toBe('#c4360a')
  })

  it('keeps chrome colours and globe looks in sync with each theme', () => {
    expect(THEME_COLOR).toEqual({ dark: '#07080c', light: '#f3efe6' })
    expect(THEMES.map(t => t.mode)).toEqual(['dark', 'light'])
    expect(THEME_SWATCH.dark).toEqual(['#07080c', '#ff7a33'])
    expect(THEME_SWATCH.light).toEqual(['#f3efe6', '#c4360a'])
    for (const mode of ['dark', 'light'] as const) {
      const look = GLOBE_LOOK[mode]
      expect(look.selected).toBe(THEME_PALETTE[mode].accent)
      for (const ink of [
        look.oceanDeep,
        look.oceanMid,
        look.oceanShallow,
        look.landLow,
        look.landHigh,
        look.landDesert,
        look.landSnow,
        look.border,
        look.coastGlow,
        look.cityCore,
        look.cityGlow,
        look.selected,
        look.outline,
        look.hover,
        look.twilight,
        look.oceanSpec,
        look.cloudColor,
        look.cloudTwilight,
        look.atmoDay,
        look.atmoNight,
        look.haloDay,
        look.haloNight,
        look.pin,
        look.pillarColor,
        look.ambientArc,
        look.beacon,
        look.beaconSelected,
        look.dust,
        look.dustWarm,
      ]) {
        expect(ink).toMatch(/^#[0-9a-f]{6}$/i)
      }
    }
  })
})
