export type ThemeMode = 'dark' | 'light'

export const THEME_STORAGE_KEY = 'rxdio_theme'

export const THEMES: { mode: ThemeMode; label: string }[] = [
  { mode: 'dark', label: 'Night' },
  { mode: 'light', label: 'Paper' },
]

export function isThemeMode(value: string | null): value is ThemeMode {
  return value === 'dark' || value === 'light'
}

/* Chromatic riso-editorial. Keep `--c-*` in index.css in sync. */

export const THEME_PALETTE: Record<ThemeMode, { surface: string; accent: string; accentFg: string; foreground: string }> = {
  dark: { surface: '#070914', accent: '#c6ff32', accentFg: '#070914', foreground: '#f7f2e8' },
  light: { surface: '#f3eee1', accent: '#2947ff', accentFg: '#ffffff', foreground: '#151428' },
}

/** Browser/PWA chrome color — matches `--c-surface` in index.css */
export const THEME_COLOR: Record<ThemeMode, string> = {
  dark: THEME_PALETTE.dark.surface,
  light: THEME_PALETTE.light.surface,
}

/** Three.js / canvas — theme signal accent */
export function accentHex(mode: ThemeMode): string {
  return THEME_PALETTE[mode].accent
}

/** [surface, accent] pairs for the theme swatches in the menu */
export const THEME_SWATCH: Record<ThemeMode, [string, string]> = {
  dark: [THEME_PALETTE.dark.surface, THEME_PALETTE.dark.accent],
  light: [THEME_PALETTE.light.surface, THEME_PALETTE.light.accent],
}

type GlobeLook = {
  ocean: string
  /** four land shades; neighbours never share one (see lib/mapColors.ts) */
  tones: [string, string, string, string]
  /** four riso ink colours for the engraved hatch patterns, one per land tone */
  hatches: [string, string, string, string]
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
  /** signal trace, astrolabe marker, centroid mark */
  pin: string
  /** astrolabe ring strokes */
  ring: string
  ringMuted: string
  /** beacon / leader ink over normal map areas and over the selected country */
  beacon: string
  beaconSelected: string
}

export const GLOBE_LOOK: Record<ThemeMode, GlobeLook> = {
  dark: {
    ocean: '#070b1c',
    tones: ['#1b2a66', '#321e63', '#0e3b52', '#4d1d4e'],
    hatches: ['#4be7ff', '#a98bff', '#69ffd6', '#ff7ab8'],
    hatchAlpha: 0.5,
    border: '#060916',
    graticule: '#6e8cff',
    graticuleAlpha: 0.17,
    selected: '#c6ff32',
    outline: '#ffffff',
    hover: '#7df3ff',
    rim: '#5a6cff',
    night: 0.62,
    pin: '#ff5d8f',
    ring: '#4b5be6',
    ringMuted: '#7c8bff',
    beacon: '#ffffff',
    beaconSelected: '#070914',
  },
  light: {
    ocean: '#f3eee1',
    tones: ['#f8d8c7', '#f5e8ae', '#cfe9d1', '#d6dcfb'],
    hatches: ['#ff4d24', '#0a9f9f', '#2b46ff', '#d13b8f'],
    hatchAlpha: 0.55,
    border: '#151428',
    graticule: '#2947ff',
    graticuleAlpha: 0.13,
    selected: '#2947ff',
    outline: '#151428',
    hover: '#151428',
    rim: '#151428',
    night: 0.88,
    pin: '#ff4d24',
    ring: '#2947ff',
    ringMuted: '#8e9cf0',
    beacon: '#151428',
    beaconSelected: '#ffffff',
  },
}

const AVATAR_COLORS: Record<ThemeMode, [bg: string, fg: string]> = {
  dark: ['#171e3d', '#f7f2e8'],
  light: ['#eae2cf', '#151428'],
}

/** Offline-safe letterplate for stations without a usable favicon */
export function avatarUrl(mode: ThemeMode, name: string) {
  const [bg, fg] = AVATAR_COLORS[mode]
  const letter = (name.trim().charAt(0) || '·').toUpperCase().replace(/[<>&]/g, '')
  const svg = `<svg xmlns="http://www.w3.org/2000/svg" viewBox="0 0 64 64"><rect width="64" height="64" fill="${bg}"/><rect x="1.5" y="1.5" width="61" height="61" fill="none" stroke="${fg}" stroke-opacity="0.18" stroke-width="3"/><text x="32" y="43" font-family="ui-sans-serif,system-ui,sans-serif" font-size="30" font-weight="700" text-anchor="middle" fill="${fg}">${letter}</text></svg>`
  return `data:image/svg+xml,${encodeURIComponent(svg)}`
}
