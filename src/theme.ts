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
    oceanDeep: '#040b1e',
    oceanMid: '#0b224a',
    oceanShallow: '#1b7ca8',
    landLow: '#183335',
    landHigh: '#304a57',
    landDesert: '#4f3f2d',
    landSnow: '#5a7294',
    border: '#8fd0ff',
    borderAlpha: 0.36,
    coastGlow: '#5ce1ff',
    coastGlowAlpha: 0.82,
    graticule: '#6ea8e6',
    graticuleAlpha: 0.08,
    cityCore: '#fff4cf',
    cityGlow: '#ff9a42',
    cityStrength: 1.55,
    selected: '#ff7a33',
    outline: '#ffffff',
    hover: '#6ee0ff',
    night: 0.28,
    twilight: '#ff7b47',
    twilightStrength: 0.24,
    oceanSpec: '#b8e0ff',
    oceanSpecStrength: 0.38,
    cloudColor: '#eef6ff',
    cloudTwilight: '#ffb58a',
    cloudOpacity: 0.36,
    atmoDay: '#52c0ff',
    atmoNight: '#214db0',
    atmoStrength: 0.6,
    haloDay: '#45b0ff',
    haloNight: '#1e4299',
    haloStrength: 0.56,
    pin: '#ff7a33',
    pillarColor: '#7ce0ff',
    pillarOpacity: 0.82,
    ambientArc: '#75dbff',
    ambientArcOpacity: 0.42,
    ring: '#4b6d9c',
    ringMuted: '#729cd4',
    beacon: '#ff8a47',
    beaconSelected: '#07080c',
    dust: '#cde2ff',
    dustWarm: '#ffddb5',
    dustOpacity: 0.95,
  },
  light: {
    oceanDeep: '#184b78',
    oceanMid: '#2870a8',
    oceanShallow: '#4ab5c9',
    landLow: '#4a8055',
    landHigh: '#7c8f6b',
    landDesert: '#d1b380',
    landSnow: '#f5f8fc',
    border: '#132230',
    borderAlpha: 0.36,
    coastGlow: '#e6fbff',
    coastGlowAlpha: 0.55,
    graticule: '#ffffff',
    graticuleAlpha: 0.09,
    cityCore: '#ffebad',
    cityGlow: '#ff9238',
    cityStrength: 0.55,
    selected: '#c4360a',
    outline: '#ffffff',
    hover: '#ff9659',
    night: 0.58,
    twilight: '#f0824a',
    twilightStrength: 0.16,
    oceanSpec: '#ffffff',
    oceanSpecStrength: 0.34,
    cloudColor: '#ffffff',
    cloudTwilight: '#ffd2b3',
    cloudOpacity: 0.38,
    atmoDay: '#7cc7ff',
    atmoNight: '#4a76a8',
    atmoStrength: 0.44,
    haloDay: '#6bb8f5',
    haloNight: '#89a7c7',
    haloStrength: 0.36,
    pin: '#c4360a',
    pillarColor: '#c4360a',
    pillarOpacity: 0.72,
    ambientArc: '#c4360a',
    ambientArcOpacity: 0.32,
    ring: '#828b96',
    ringMuted: '#a2abb5',
    beacon: '#c4360a',
    beaconSelected: '#ffffff',
    dust: '#7a828c',
    dustWarm: '#c4360a',
    dustOpacity: 0.18,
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
