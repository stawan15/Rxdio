export type ThemeMode = 'dark' | 'light'

export const THEME_STORAGE_KEY = 'rxdio_theme'

export const THEMES: { mode: ThemeMode; label: string }[] = [
  { mode: 'dark', label: 'Nocturne' },
  { mode: 'light', label: 'Daylight' },
]

export function isThemeMode(value: string | null): value is ThemeMode {
  return value === 'dark' || value === 'light'
}

/* World-Band Observatory: Nocturne (obsidian + signal vermilion) & Daylight (warm limestone + lacquer cinnabar). Keep `--c-*` in index.css in sync. */

export const THEME_PALETTE: Record<ThemeMode, { surface: string; accent: string; accentFg: string; foreground: string }> = {
  dark: { surface: '#07080c', accent: '#ff7a33', accentFg: '#07080c', foreground: '#f5f2eb' },
  light: { surface: '#f3efe6', accent: '#c4360a', accentFg: '#ffffff', foreground: '#121318' },
}

/** Browser/PWA chrome color — matches `--c-surface` in index.css */
export const THEME_COLOR: Record<ThemeMode, string> = {
  dark: THEME_PALETTE.dark.surface,
  light: THEME_PALETTE.light.surface,
}

/** Theme signal accent hex */
export function accentHex(mode: ThemeMode): string {
  return THEME_PALETTE[mode].accent
}

/** [surface, accent] pairs for the theme swatches in the menu */
export const THEME_SWATCH: Record<ThemeMode, [string, string]> = {
  dark: [THEME_PALETTE.dark.surface, THEME_PALETTE.dark.accent],
  light: [THEME_PALETTE.light.surface, THEME_PALETTE.light.accent],
}

export type MapLook = {
  oceanTop: string
  oceanMid: string
  oceanBottom: string
  /** four neighbour-safe landmass shades (see lib/mapColors.ts) */
  tones: [string, string, string, string]
  coast: string
  coastGlow: string
  border: string
  graticule: string
  equator: string
  nightFill: string
  twilight: string
  sunColor: string
  selected: string
  selectedOutline: string
  hover: string
  hoverOutline: string
  nodeDay: string
  nodeNight: string
  ambientArc: string
  signalArc: string
  beacon: string
  labelMuted: string
}

export const MAP_LOOK: Record<ThemeMode, MapLook> = {
  dark: {
    oceanTop: '#060a17',
    oceanMid: '#0b162b',
    oceanBottom: '#050914',
    tones: ['#142238', '#182842', '#1d304e', '#233859'],
    coast: '#58d4ff',
    coastGlow: 'rgba(88, 212, 255, 0.22)',
    border: '#35507a',
    graticule: 'rgba(110, 160, 224, 0.11)',
    equator: 'rgba(110, 160, 224, 0.28)',
    nightFill: 'rgba(3, 6, 15, 0.42)',
    twilight: '#ff8547',
    sunColor: '#ffe099',
    selected: '#ff7a33',
    selectedOutline: '#ffffff',
    hover: '#2b4d78',
    hoverOutline: '#73e2ff',
    nodeDay: '#6fd8ff',
    nodeNight: '#ffc46b',
    ambientArc: '#6bd8ff',
    signalArc: '#ff7a33',
    beacon: '#ff7a33',
    labelMuted: 'rgba(148, 174, 214, 0.55)',
  },
  light: {
    oceanTop: '#d4e2ec',
    oceanMid: '#e1ecf3',
    oceanBottom: '#d0dfe9',
    tones: ['#fbf8f1', '#f4efe3', '#ede6d8', '#e6dece'],
    coast: '#2f536e',
    coastGlow: 'rgba(47, 83, 110, 0.14)',
    border: '#b5ada0',
    graticule: 'rgba(62, 98, 128, 0.14)',
    equator: 'rgba(62, 98, 128, 0.34)',
    nightFill: 'rgba(20, 34, 58, 0.13)',
    twilight: '#d96432',
    sunColor: '#d97706',
    selected: '#c4360a',
    selectedOutline: '#ffffff',
    hover: '#f0d6ca',
    hoverOutline: '#c4360a',
    nodeDay: '#2f5a7a',
    nodeNight: '#c4360a',
    ambientArc: '#346487',
    signalArc: '#c4360a',
    beacon: '#c4360a',
    labelMuted: 'rgba(54, 78, 102, 0.6)',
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
