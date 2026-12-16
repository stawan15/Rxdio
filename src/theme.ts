export type ThemeMode = 'dark' | 'light'

export const THEME_STORAGE_KEY = 'rxdio_theme'

export const THEMES: { mode: ThemeMode; label: string }[] = [
  { mode: 'dark', label: 'Monolith' },
  { mode: 'light', label: 'Archive' },
]

export function isThemeMode(value: string | null): value is ThemeMode {
  return value === 'dark' || value === 'light'
}

/* Anti-AI-slop Swiss industrial hardware palette: Monolith (raw carbon + chalk + Swiss signal red) & Archive (architectural concrete + ink + deep crimson). Keep `--c-*` in index.css in sync. */

export const THEME_PALETTE: Record<ThemeMode, { surface: string; accent: string; accentFg: string; foreground: string }> = {
  dark: { surface: '#0c0c0d', accent: '#ff4d42', accentFg: '#0c0c0d', foreground: '#f2f2ef' },
  light: { surface: '#ecebe6', accent: '#c92222', accentFg: '#ffffff', foreground: '#0e0e10' },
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
  /** four neighbour-safe architectural landmass shades */
  tones: [string, string, string, string]
  coast: string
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
    oceanTop: '#080809',
    oceanMid: '#0b0b0d',
    oceanBottom: '#070708',
    tones: ['#151518', '#1a1a1e', '#1f1f24', '#25252b'],
    coast: '#5c5c68',
    border: '#34343c',
    graticule: 'rgba(242, 242, 239, 0.06)',
    equator: 'rgba(242, 242, 239, 0.2)',
    nightFill: 'rgba(0, 0, 0, 0.36)',
    twilight: '#e0e0da',
    sunColor: '#f2f2ef',
    selected: '#ff4d42',
    selectedOutline: '#ffffff',
    hover: '#2d2d34',
    hoverOutline: '#f2f2ef',
    nodeDay: '#8e8e98',
    nodeNight: '#f2f2ef',
    ambientArc: '#9e9ea8',
    signalArc: '#ff4d42',
    beacon: '#ff4d42',
    labelMuted: 'rgba(242, 242, 239, 0.32)',
  },
  light: {
    oceanTop: '#deddd7',
    oceanMid: '#e4e3dd',
    oceanBottom: '#dad9d3',
    tones: ['#f9f8f4', '#f3f2ed', '#ecebe5', '#e6e4de'],
    coast: '#1c1c20',
    border: '#b8b7b0',
    graticule: 'rgba(14, 14, 16, 0.075)',
    equator: 'rgba(14, 14, 16, 0.24)',
    nightFill: 'rgba(14, 14, 16, 0.11)',
    twilight: '#18181b',
    sunColor: '#0e0e10',
    selected: '#c92222',
    selectedOutline: '#0e0e10',
    hover: '#dfddd5',
    hoverOutline: '#0e0e10',
    nodeDay: '#707078',
    nodeNight: '#0e0e10',
    ambientArc: '#44444c',
    signalArc: '#c92222',
    beacon: '#c92222',
    labelMuted: 'rgba(14, 14, 16, 0.42)',
  },
}

const AVATAR_COLORS: Record<ThemeMode, [bg: string, fg: string, accent: string]> = {
  dark: ['#151518', '#f2f2ef', '#ff4d42'],
  light: ['#e4e3dd', '#0e0e10', '#c92222'],
}

/** Offline-safe architectural letterplate for stations without a usable favicon */
export function avatarUrl(mode: ThemeMode, name: string) {
  const [bg, fg, accent] = AVATAR_COLORS[mode]
  const letter = (name.trim().charAt(0) || '·').toUpperCase().replace(/[<>&]/g, '')
  const svg = `<svg xmlns="http://www.w3.org/2000/svg" viewBox="0 0 64 64"><rect width="64" height="64" fill="${bg}"/><rect x="52" y="8" width="4" height="4" fill="${accent}"/><text x="32" y="43" font-family="Georgia,serif" font-size="29" font-weight="600" text-anchor="middle" fill="${fg}">${letter}</text></svg>`
  return `data:image/svg+xml,${encodeURIComponent(svg)}`
}
