export type ThemeMode = 'dark' | 'light'

export const THEME_STORAGE_KEY = 'rxdio_theme'

export const THEMES: { mode: ThemeMode; label: string }[] = [
  { mode: 'dark', label: 'Night' },
  { mode: 'light', label: 'Paper' },
]

export function isThemeMode(value: string | null): value is ThemeMode {
  return value === 'dark' || value === 'light'
}

/* Minimal gallery: one accent per theme with a restrained engraved globe. Keep `--c-*` in index.css in sync. */

export const THEME_PALETTE: Record<ThemeMode, { surface: string; accent: string; accentFg: string; foreground: string }> = {
  dark: { surface: '#080a15', accent: '#d4ff3a', accentFg: '#080a15', foreground: '#f4f0e8' },
  light: { surface: '#f5f1e8', accent: '#2445ff', accentFg: '#ffffff', foreground: '#14131c' },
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
  /** engraved hatch ink laid over the land tones */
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
  /** signal trace, astrolabe marker, centroid mark */
  pin: string
  /** astrolabe ring strokes */
  ring: string
  ringMuted: string
  /** beacon / leader ink over normal map areas and over the selected country */
  beacon: string
  beaconSelected: string
  /** luminous fresnel atmosphere around the sphere */
  atmosphere: string
  atmosphereStrength: number
  /** sparse dust/orbit particles behind the globe */
  dust: string
  dustOpacity: number
}

export const GLOBE_LOOK: Record<ThemeMode, GlobeLook> = {
  dark: {
    ocean: '#080b18',
    tones: ['#131c36', '#192440', '#202f52', '#293b63'],
    hatch: '#a6b8ee',
    hatchAlpha: 0.26,
    border: '#060812',
    graticule: '#7f93d9',
    graticuleAlpha: 0.1,
    selected: '#d4ff3a',
    outline: '#ffffff',
    hover: '#d4ff3a',
    rim: '#3d4a7a',
    night: 0.6,
    pin: '#d4ff3a',
    ring: '#3f4c82',
    ringMuted: '#6675b5',
    beacon: '#ffffff',
    beaconSelected: '#080a15',
    atmosphere: '#6f8dff',
    atmosphereStrength: 0.32,
    dust: '#9fb1e6',
    dustOpacity: 0.65,
  },
  light: {
    ocean: '#f5f1e8',
    tones: ['#ece6da', '#e2dbcd', '#d8d0c0', '#cdc4b2'],
    hatch: '#3f3d55',
    hatchAlpha: 0.28,
    border: '#14131c',
    graticule: '#2445ff',
    graticuleAlpha: 0.1,
    selected: '#2445ff',
    outline: '#14131c',
    hover: '#2445ff',
    rim: '#14131c',
    night: 0.88,
    pin: '#2445ff',
    ring: '#2445ff',
    ringMuted: '#9aa3cc',
    beacon: '#14131c',
    beaconSelected: '#ffffff',
    atmosphere: '#2445ff',
    atmosphereStrength: 0.12,
    dust: '#2445ff',
    dustOpacity: 0.18,
  },
}

const AVATAR_COLORS: Record<ThemeMode, [bg: string, fg: string]> = {
  dark: ['#161b33', '#f4f0e8'],
  light: ['#ece6d9', '#14131c'],
}

/** Offline-safe letterplate for stations without a usable favicon */
export function avatarUrl(mode: ThemeMode, name: string) {
  const [bg, fg] = AVATAR_COLORS[mode]
  const letter = (name.trim().charAt(0) || '·').toUpperCase().replace(/[<>&]/g, '')
  const svg = `<svg xmlns="http://www.w3.org/2000/svg" viewBox="0 0 64 64"><rect width="64" height="64" fill="${bg}"/><rect x="1.5" y="1.5" width="61" height="61" fill="none" stroke="${fg}" stroke-opacity="0.18" stroke-width="3"/><text x="32" y="43" font-family="ui-sans-serif,system-ui,sans-serif" font-size="30" font-weight="700" text-anchor="middle" fill="${fg}">${letter}</text></svg>`
  return `data:image/svg+xml,${encodeURIComponent(svg)}`
}
