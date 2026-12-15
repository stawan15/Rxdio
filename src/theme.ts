export type ThemeMode = 'dark' | 'light'

export const THEME_STORAGE_KEY = 'rxdio_theme'

export const THEMES: { mode: ThemeMode; label: string }[] = [
  { mode: 'dark', label: 'Night' },
  { mode: 'light', label: 'Paper' },
]

export function isThemeMode(value: string | null): value is ThemeMode {
  return value === 'dark' || value === 'light'
}

/* Black & white with one dark-green signal accent. Keep `--c-*` in index.css in sync. */

export const ACCENT = '#1a8748'

/** Browser/PWA chrome color — matches `--c-surface` in index.css */
export const THEME_COLOR: Record<ThemeMode, string> = { dark: '#000000', light: '#ffffff' }

/** Three.js / canvas — signal green (same in both themes) */
export function accentHex(_mode: ThemeMode): string {
  return ACCENT
}

/** [surface, accent] pairs for the theme swatches in the menu */
export const THEME_SWATCH: Record<ThemeMode, [string, string]> = {
  dark: ['#000000', ACCENT],
  light: ['#ffffff', ACCENT],
}

type GlobeLook = {
  ocean: string
  /** four land shades; neighbours never share one (see lib/mapColors.ts) */
  tones: [string, string, string, string]
  /** engraved line work laid over the land tones */
  hatch: string
  hatchAlpha: number
  border: string
  graticule: string
  graticuleAlpha: number
  selected: string
  outline: string
  hover: string
  /** thin rim at the sphere's edge */
  rim: string
  /** brightness of the night half, 0..1 */
  night: number
  /** beacon, signal trace, astrolabe marker */
  pin: string
  /** astrolabe ring strokes */
  ring: string
  ringMuted: string
}

export const GLOBE_LOOK: Record<ThemeMode, GlobeLook> = {
  dark: {
    ocean: '#000000',
    tones: ['#171717', '#222222', '#2f2f2f', '#3d3d3d'],
    hatch: '#d4d4d4',
    hatchAlpha: 0.28,
    border: '#000000',
    graticule: '#ffffff',
    graticuleAlpha: 0.09,
    selected: ACCENT,
    outline: '#ffffff',
    hover: '#ffffff',
    rim: '#5a5a5a',
    night: 0.5,
    pin: ACCENT,
    ring: '#666666',
    ringMuted: '#474747',
  },
  light: {
    ocean: '#ffffff',
    tones: ['#ececec', '#dedede', '#d0d0d0', '#c2c2c2'],
    hatch: '#0a0a0a',
    hatchAlpha: 0.38,
    border: '#0a0a0a',
    graticule: '#0a0a0a',
    graticuleAlpha: 0.09,
    selected: ACCENT,
    outline: '#0a0a0a',
    hover: '#0a0a0a',
    rim: '#0a0a0a',
    night: 0.88,
    pin: ACCENT,
    ring: '#8a8a8a',
    ringMuted: '#b0b0b0',
  },
}

const AVATAR_COLORS: Record<ThemeMode, [bg: string, fg: string]> = {
  dark: ['#161616', '#ffffff'],
  light: ['#f0f0f0', '#0a0a0a'],
}

/** Offline-safe letterplate for stations without a usable favicon */
export function avatarUrl(mode: ThemeMode, name: string) {
  const [bg, fg] = AVATAR_COLORS[mode]
  const letter = (name.trim().charAt(0) || '·').toUpperCase().replace(/[<>&]/g, '')
  const svg = `<svg xmlns="http://www.w3.org/2000/svg" viewBox="0 0 64 64"><rect width="64" height="64" fill="${bg}"/><rect x="1.5" y="1.5" width="61" height="61" fill="none" stroke="${fg}" stroke-opacity="0.18" stroke-width="3"/><text x="32" y="43" font-family="ui-sans-serif,system-ui,sans-serif" font-size="30" font-weight="700" text-anchor="middle" fill="${fg}">${letter}</text></svg>`
  return `data:image/svg+xml,${encodeURIComponent(svg)}`
}
