export type ThemeMode = 'dark' | 'light'

export const THEME_STORAGE_KEY = 'rxdio_theme'

export const THEMES: { mode: ThemeMode; label: string }[] = [
  { mode: 'dark', label: 'Nocturne' },
  { mode: 'light', label: 'Daylight' },
]

export function isThemeMode(value: string | null): value is ThemeMode {
  return value === 'dark' || value === 'light'
}

/* World-band shortwave instrument: Nocturne (obsidian + signal vermilion) and Daylight (warm stone + cinnabar). Keep `--c-*` in index.css in sync. */

export const THEME_PALETTE: Record<ThemeMode, { surface: string; accent: string; accentFg: string; foreground: string }> = {
  dark: { surface: '#07080c', accent: '#ff7a33', accentFg: '#07080c', foreground: '#f5f2eb' },
  light: { surface: '#f3efe6', accent: '#c4360a', accentFg: '#ffffff', foreground: '#121318' },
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
  oceanDeep: string
  /** four land shades; neighbours never share one (see lib/mapColors.ts) */
  tones: [string, string, string, string]
  /** engraved hatch ink laid over the land tones */
  hatch: string
  hatchAlpha: number
  border: string
  coastGlow: string
  graticule: string
  graticuleAlpha: number
  selected: string
  outline: string
  hover: string
  /** thin rim at the sphere's edge */
  rim: string
  /** brightness of the night half, 0..1 */
  night: number
  /** warm atmospheric sunset band along the real-time terminator */
  twilight: string
  twilightStrength: number
  /** subtle sun specular reflection over oceans */
  oceanSpec: string
  oceanSpecStrength: number
  /** signal trace, astrolabe marker, centroid mark */
  pin: string
  /** live world broadcast nodes plotted at every country */
  nodeDay: string
  nodeNight: string
  /** astrolabe ring strokes */
  ring: string
  ringMuted: string
  /** beacon / leader ink over normal map areas and over the selected country */
  beacon: string
  beaconSelected: string
  /** luminous fresnel atmosphere around the sphere */
  atmosphere: string
  atmosphereStrength: number
  /** outer corona halo behind the globe */
  halo: string
  haloStrength: number
  /** sparse orbital stars behind the globe */
  dust: string
  dustWarm: string
  dustOpacity: number
}

export const GLOBE_LOOK: Record<ThemeMode, GlobeLook> = {
  dark: {
    ocean: '#0a0f1d',
    oceanDeep: '#050811',
    tones: ['#161d30', '#1d263d', '#242f4b', '#2c3857'],
    hatch: '#9fb0db',
    hatchAlpha: 0.14,
    border: '#070911',
    coastGlow: '#5e76b0',
    graticule: '#7e91c4',
    graticuleAlpha: 0.08,
    selected: '#ff7a33',
    outline: '#fff6ec',
    hover: '#ffb07c',
    rim: '#566ea8',
    night: 0.56,
    twilight: '#e86f38',
    twilightStrength: 0.12,
    oceanSpec: '#9cb4f0',
    oceanSpecStrength: 0.16,
    pin: '#ff7a33',
    nodeDay: '#ffe0c4',
    nodeNight: '#ff9652',
    ring: '#455173',
    ringMuted: '#7282ad',
    beacon: '#ff9457',
    beaconSelected: '#07080c',
    atmosphere: '#5c7cd4',
    atmosphereStrength: 0.34,
    halo: '#4f6ec4',
    haloStrength: 0.32,
    dust: '#c9d7f5',
    dustWarm: '#ffd5b3',
    dustOpacity: 0.92,
  },
  light: {
    ocean: '#e3ddd0',
    oceanDeep: '#d8d0c0',
    tones: ['#fbf8f1', '#f5f0e5', '#efe8da', '#e8e0cf'],
    hatch: '#3c3a47',
    hatchAlpha: 0.16,
    border: '#2c2b36',
    coastGlow: '#918879',
    graticule: '#827868',
    graticuleAlpha: 0.1,
    selected: '#c4360a',
    outline: '#121318',
    hover: '#d95b2c',
    rim: '#8c8373',
    night: 0.89,
    twilight: '#d96b38',
    twilightStrength: 0.09,
    oceanSpec: '#ffffff',
    oceanSpecStrength: 0.2,
    pin: '#c4360a',
    nodeDay: '#6e6659',
    nodeNight: '#c4360a',
    ring: '#9e9585',
    ringMuted: '#b8b0a0',
    beacon: '#c4360a',
    beaconSelected: '#ffffff',
    atmosphere: '#a6967c',
    atmosphereStrength: 0.15,
    halo: '#c7b89f',
    haloStrength: 0.2,
    dust: '#7a7266',
    dustWarm: '#c4360a',
    dustOpacity: 0.24,
  },
}

const AVATAR_COLORS: Record<ThemeMode, [bg: string, fg: string, accent: string]> = {
  dark: ['#171a24', '#f5f2eb', '#ff7a33'],
  light: ['#ece6d9', '#121318', '#c4360a'],
}

/** Offline-safe letterplate for stations without a usable favicon */
export function avatarUrl(mode: ThemeMode, name: string) {
  const [bg, fg, accent] = AVATAR_COLORS[mode]
  const letter = (name.trim().charAt(0) || '·').toUpperCase().replace(/[<>&]/g, '')
  const svg = `<svg xmlns="http://www.w3.org/2000/svg" viewBox="0 0 64 64"><rect width="64" height="64" fill="${bg}"/><circle cx="52" cy="12" r="3.5" fill="${accent}"/><rect x="1.5" y="1.5" width="61" height="61" fill="none" stroke="${fg}" stroke-opacity="0.12" stroke-width="2"/><text x="32" y="43" font-family="Georgia,serif" font-size="30" font-weight="600" text-anchor="middle" fill="${fg}">${letter}</text></svg>`
  return `data:image/svg+xml,${encodeURIComponent(svg)}`
}
