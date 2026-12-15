export type ThemeMode = 'dark' | 'light'

export const THEME_STORAGE_KEY = 'rxdio_theme'

export const THEMES: { mode: ThemeMode; label: string }[] = [
  { mode: 'dark', label: 'Nocturne' },
  { mode: 'light', label: 'Daylight' },
]

export function isThemeMode(value: string | null): value is ThemeMode {
  return value === 'dark' || value === 'light'
}

/* World-Band Observatory: Nocturne (obsidian space + signal vermilion) & Daylight (warm alabaster + lacquer cinnabar). Keep `--c-*` in index.css in sync. */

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
  /** ocean depth gradient from abyss -> open sea -> glowing coastal shelf */
  oceanDeep: string
  oceanMid: string
  oceanShallow: string
  /** procedural terrain biomes */
  landLow: string
  landHigh: string
  landDesert: string
  landSnow: string
  /** crisp country borders & luminous coastline rim */
  border: string
  borderAlpha: number
  coastGlow: string
  coastGlowAlpha: number
  graticule: string
  graticuleAlpha: number
  /** real-time night-side NASA Black Marble city lights */
  cityCore: string
  cityGlow: string
  cityStrength: number
  /** selection & hover highlights */
  selected: string
  outline: string
  hover: string
  /** day/night lighting & sunset terminator */
  night: number
  twilight: string
  twilightStrength: number
  oceanSpec: string
  oceanSpecStrength: number
  /** drifting 3D volumetric cloud sphere */
  cloudColor: string
  cloudTwilight: string
  cloudOpacity: number
  /** Rayleigh atmosphere rim & outer limb corona */
  atmoDay: string
  atmoNight: string
  atmoStrength: number
  haloDay: string
  haloNight: string
  haloStrength: number
  /** 3D radio light pillars, ambient arcs, astrolabe & beacons */
  pin: string
  pillarColor: string
  pillarOpacity: number
  ambientArc: string
  ambientArcOpacity: number
  ring: string
  ringMuted: string
  beacon: string
  beaconSelected: string
  /** deep-space multi-spectral starfield */
  dust: string
  dustWarm: string
  dustOpacity: number
}

export const GLOBE_LOOK: Record<ThemeMode, GlobeLook> = {
  dark: {
    oceanDeep: '#040a1a',
    oceanMid: '#0a1c3d',
    oceanShallow: '#16688f',
    landLow: '#142628',
    landHigh: '#273a44',
    landDesert: '#3b3228',
    landSnow: '#3d4f6b',
    border: '#79b8e8',
    borderAlpha: 0.22,
    coastGlow: '#4fd1ff',
    coastGlowAlpha: 0.56,
    graticule: '#5d93cc',
    graticuleAlpha: 0.055,
    cityCore: '#fff1c7',
    cityGlow: '#ff9642',
    cityStrength: 1.32,
    selected: '#ff7a33',
    outline: '#fff7ed',
    hover: '#63d5ff',
    night: 0.24,
    twilight: '#ff7b47',
    twilightStrength: 0.2,
    oceanSpec: '#a8d8ff',
    oceanSpecStrength: 0.36,
    cloudColor: '#e8f3ff',
    cloudTwilight: '#ffb184',
    cloudOpacity: 0.42,
    atmoDay: '#4cb8ff',
    atmoNight: '#1d4499',
    atmoStrength: 0.56,
    haloDay: '#3fa9ff',
    haloNight: '#1a3880',
    haloStrength: 0.55,
    pin: '#ff7a33',
    pillarColor: '#78dbff',
    pillarOpacity: 0.74,
    ambientArc: '#6bd4ff',
    ambientArcOpacity: 0.36,
    ring: '#3b577d',
    ringMuted: '#5b82b5',
    beacon: '#ff8a47',
    beaconSelected: '#07080c',
    dust: '#c4dcff',
    dustWarm: '#ffd9b0',
    dustOpacity: 0.95,
  },
  light: {
    oceanDeep: '#1a4c78',
    oceanMid: '#2a6c9e',
    oceanShallow: '#48a9bd',
    landLow: '#4f7c58',
    landHigh: '#7a8a6c',
    landDesert: '#c9ae82',
    landSnow: '#eef3f7',
    border: '#1c2b38',
    borderAlpha: 0.24,
    coastGlow: '#d4f4f7',
    coastGlowAlpha: 0.38,
    graticule: '#ffffff',
    graticuleAlpha: 0.075,
    cityCore: '#ffe6a3',
    cityGlow: '#ff9238',
    cityStrength: 0.48,
    selected: '#c4360a',
    outline: '#ffffff',
    hover: '#ff9659',
    night: 0.56,
    twilight: '#f0824a',
    twilightStrength: 0.14,
    oceanSpec: '#ffffff',
    oceanSpecStrength: 0.34,
    cloudColor: '#ffffff',
    cloudTwilight: '#ffd2b3',
    cloudOpacity: 0.44,
    atmoDay: '#7cc7ff',
    atmoNight: '#4a76a8',
    atmoStrength: 0.42,
    haloDay: '#6bb8f5',
    haloNight: '#89a7c7',
    haloStrength: 0.34,
    pin: '#c4360a',
    pillarColor: '#c4360a',
    pillarOpacity: 0.62,
    ambientArc: '#c4360a',
    ambientArcOpacity: 0.28,
    ring: '#8c949e',
    ringMuted: '#aeb5bd',
    beacon: '#c4360a',
    beaconSelected: '#ffffff',
    dust: '#7a828c',
    dustWarm: '#c4360a',
    dustOpacity: 0.16,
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
