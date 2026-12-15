# AGENTS.md

Rxdio — a Vite + React 19 + TypeScript PWA for live radio: an interactive 3D globe (react-three-fiber) to pick a country, Radio Browser API for stations, a Cloudflare Worker + D1 API for favorites/playlists (auth is supplied separately). Private, personal project.

## Commands

- `npm run dev` — Vite dev server on port 3000 (`host: true` for Docker)
- `npm run build` — `tsc && vite build`
- `npm run typecheck` / `npm run lint` (Biome, `src/` only) / `npm test` (Vitest)
- `npm run dev:api` — Worker + local D1 on :8788 (Vite proxies `/api`); `npm run db:migrate` applies `migrations/` locally; `npm run dev:token -- <user>` prints a test token (needs `.dev.vars`)
- `npm run icons` — regenerate `public/icons/*` from `scripts/icon.svg` (needs `rsvg-convert`); bump `CACHE` in `public/sw.js` when icons change
- `docker compose up --build` — static-only dev container (no `/api`)

CI runs lint, test, then build. Run all three after changes. `typecheck` covers both `src/` and `worker/`. `tsconfig.json` is `strict` with `noUnusedLocals`/`noUnusedParameters`. `src/theme.test.ts` pins the accent contrast (AA on black/white and white-on-green).

Tooling notes: TypeScript is v7 (native). `typescript-eslint` doesn't support it yet, which is why linting uses Biome. Node ≥ 22.

## Environment

The frontend has no env vars. The Worker needs `AUTH_JWT_SECRET` (signs login tokens) (`.dev.vars` locally, a Worker secret in production; see `.dev.vars.example`) and the D1 binding `DB` from `wrangler.toml` (replace the placeholder `database_id` after `wrangler d1 create`).

The app is usable without an account. Guests tapping a heart/playlist button get the sign-in dialog.

## Auth

Email + password accounts live in D1 (`users`, `rate_limits`; `worker/accounts.ts`). Design constraints worth knowing:
- Workers' free plan allows **10 ms CPU per request**; PBKDF2 at a safe cost (600k rounds ≈ 70 ms) doesn't fit. So the **browser** derives a 256-bit key (`src/lib/passwordKey.ts`: PBKDF2-SHA256, 600k rounds, salt `rxdio:v1:<email>`) and sends only that. The server stores SHA-256 of the key. The password never reaches the server. Changing the salt scheme or rounds locks out every existing account, so a golden-value test pins it.
- Because of that the password policy (min 8 chars) is enforced client-side in `AuthDialog`.
- `POST /api/auth/signup|login` take `{ email, key }` and return `{ token }`. Login errors are generic and the unknown-email path does the same work as a wrong password. Attempts are throttled per IP and per email via `rate_limits`.
- Tokens: HS256 JWT (`sub` = user id, `email`, 14-day `exp`), sent as `Authorization: Bearer`. `worker/auth.ts` `getUserId` is the only place the API reads identity. The client keeps it in localStorage (`rxdio_token`); a 401 from the API signs the user out. There is no server-side revocation, so rotating `AUTH_JWT_SECRET` signs everyone out.
- Not built: email verification and password reset (both need an email provider). The signup form tells users there is no reset.

## Visual design

**"World-Band Observatory"** — an immersive, full-bleed 3D planetary shortwave receiver framed by precision-crafted floating frosted glass instrument consoles. Inspired by precision audio hardware and archival cartography: warm obsidian & alabaster surfaces anchored by one unmistakable signal vermilion accent lineage.
- **Nocturne (`dark`)**: volcanic obsidian (`#07080c`), smoked glass (`rgb(13 16 24 / 0.78)`), warm alabaster ink (`#f5f2eb`), radiant signal vermilion (`#ff7a33`, obsidian foreground), muted pewter `#949bb2`, border `#252b3b`.
- **Daylight (`light`)**: warm limestone (`#f3efe6`), frosted vellum (`rgb(251 249 244 / 0.80)`), archival ink (`#121318`), lacquer cinnabar (`#c4360a`, white foreground), muted graphite `#63616e`, border `#d8d0c0`.
- **Contrast-pinned signal accent.** `--c-accent` highlights primary actions (Scan, play, sign-in), ON AIR badges, selected country & spire, active tab underline, genre chips, longitude bar, and astrolabe marker. `theme.test.ts` pins WCAG AA (>= 4.5) for foreground/surface, accent/surface, and accentFg/accent in both themes.
- **Full-bleed stage + floating frosted surfaces.** The 3D globe fills `100vw × 100dvh` with a subtle atmospheric vignette (`.stage-atmosphere`). Desktop panels (`.glass-panel` / `.glass-dock`) float over the stage with `backdrop-filter: blur(22px)` and hairline inner highlights; `CameraRig` uses horizontal `rightInset` + vertical `bottomInset` via `camera.setViewOffset` so the planet stays centered in the open viewport and glides seamlessly to dead-center in Observatory Focus mode (`F`).
- **Type hierarchy.** Fraunces (`font-serif`) for the wordmark, editorial country masthead, popular destination cards, full-screen player title, and dialog headers; IBM Plex Sans Thai (`font-sans`) for station/playlist names, body, and Thai text; IBM Plex Mono for callsign tags, coordinates, solar time, codec/bitrate telemetry, and shortcuts. All fonts are self-hosted woff2 in `public/fonts/`.
- **Plain voice, no emoji.** Countries use `CountryTag` (mono ISO code), never flag emoji. Real-time astronomical telemetry (`solarPhaseAt`, `approxLocalTime`, `formatCoords` in `src/lib/sun.ts`) connects the UI directly to the globe's live day/night terminator.
- **Living Orbital 3D World.** `GlobeScene` + `shaders.ts` render:
  - Packed RGB Natural Earth atlas (`uAtlasMap`: land, subtle country tone, borders) + soft geographic distance/density field (`uFieldMap`: coastal shallow-water shelves, inland distance, broadcast city-light heatmap).
  - Seamless 3D-noise Earth shader (`worldFragment`) with bathymetric oceans & glowing turquoise coastal reefs, bump-shaded 3D continental topography & biomes (polar snow, arid deserts, temperate forests), NASA Black Marble procedural golden city lights on the real-time night hemisphere, luminous coastline rims, sunlit ocean specular glint, golden twilight sunset ribbon, and Rayleigh atmospheric limb scattering + outer `AtmosphereCorona`.
  - `CloudLayer`: drifting 3D domain-warped volumetric cloud sphere catching sunlit ivory & sunset coral along the terminator.
  - `RadioPillarField` (instanced 3D glowing broadcast light spires across the top 90 radio nations), `AmbientRadioNetwork` (live intercontinental shortwave arcs with orbiting signal pulses), 1,100-star multi-spectral bokeh `StarField`, 72-tick `AstrolabeRing`, hero `SignalSpire`, parabolic `SignalArc`, and native 3D-projected floating station beacon pill (`BeaconProjector`).
- **Keyboard shortcuts:** `Space` play/pause, `←`/`→` prev/next, `⌘K` / `/` destination search, `S` scan random station, `F` Observatory Focus mode (desktop).
- **PWA icons:** generated from `scripts/icon.svg` via `npm run icons` (`scripts/generate-icons.sh`, needs `rsvg-convert`); bump `CACHE` in `public/sw.js` (currently `rxdio-v5`) when icons change.

## UX principles

The UI is built around the Laws of UX. Keep these intact when changing things:

| Law | Where it shows up |
| --- | --- |
| Fitts's Law | Scan (random station) is a 56px FAB in the phone thumb zone, riding on top of the sheet; every control is ≥ 44px; the full player closes by swiping down |
| Hick's Law | Phone header is only logo / country / menu; country picker shows 8 "Popular" countries before "All countries"; one visible primary action per surface |
| Jakob's Law | Bottom sheet, mini → full player, heart to save, swipe-down dismiss, ⌘K search: patterns from maps and music apps |
| Miller's Law | Lists are chunked (Popular / All countries, tabs with counts) |
| Doherty Threshold | Optimistic writes, skeleton rows, spinner on the connecting station, haptic tick on play/save, "Connecting…" status |
| Peak–End Rule | Scan announces where you landed; the sleep timer fades the volume out over 10 s and says good night |
| Postel's Law | Country search accepts English or local-language names, ISO codes and nicknames (usa, uk); emails are trimmed and case-folded |
| Zeigarnik / Tesler | The app remembers the last country and station and reopens ready to resume (never auto-plays); locale picks the first country |
| Visibility of status | Tab counts, player state on the row, sleep-timer countdown on its button |
| Von Restorff | The accent color is reserved for the primary action (play, scan, selected country) |
| Learnability | A one-time tip explains the globe; it dismisses itself on first interaction |

## Layout

- `src/App.tsx` — composition + app state (country, current station, queue, dialogs); plain globe stage with the hint pill. Data logic lives in hooks.
- `src/lib/passwordKey.ts` — browser-side password stretching (see Auth). `src/lib/haptics.ts` — vibration tick.
- `src/hooks/` — `useLibrary` (favorites/playlists via `/api`, recents in localStorage, optimistic with rollback), `useRadio` (countries, stations; aborts stale requests), `useTheme`, `useMediaQuery`, `useInstallPrompt`.
- `src/components/globe/` — `GlobeView` (Canvas, hover callout, error fallback; lazy-loaded) and `GlobeScene` (tone/border/highlight masks, `Earth` shader sphere, `AstrolabeRing`, `BeaconLabel`, `SignalArc`, `CameraRig` with scan spin). Fragment/vertex shaders in `shaders.ts`.
- `src/components/` — `StationList`, `BottomSheet` (phone: peek/half/full), `AudioPlayer` (desktop transport deck / mobile mini + full-screen receiver), `Header` + `BrandMark`, `AppMenu`, `CountryPicker`, `Playlists`, `AuthDialog`, `Dialog`, `StationArt`, `EqBars`, `CountryTag`, `IconButton`, `Toast`, `icons`.
- `src/lib/geo.ts` — lat/lon ↔ 3D, point-in-country lookup, nearest centroid. `src/lib/sun.ts` — subsolar point for the day/night terminator. Both are unit-tested.
- `src/data/` — `borders.json` (Natural Earth 110m via world-atlas, keyed by ISO alpha-2) and `centroids.json` (world-countries). Generated once; edit by regenerating, not by hand.
- `src/services/` — `radioApi.ts` (Radio Browser), `libraryApi.ts` (typed `/api` client), `auth.ts` (token + session store).
- `worker/` — Cloudflare Worker: `index.ts` (REST routes over D1, per-user quotas, ownership checks), `accounts.ts` (signup/login + throttling), `auth.ts` (JWT sign/verify, `getUserId`), `http.ts` (response helpers). Served with `[assets]` from `wrangler.toml`; only `/api/*` runs the Worker.
- `migrations/` — D1 schema (`wrangler d1 migrations`); never edit an applied file, add a new one.
- `public/sw.js` — hand-written service worker (app shell offline; never touches streams/API). Bump `CACHE` if caching rules change.

## Conventions

- Styling is Tailwind v4 (CSS-first config in `src/index.css`). Use the semantic tokens (`bg-surface`, `bg-surface-raised`, `bg-surface-muted`, `text-foreground`, `text-foreground-muted`, `border-border`, `bg-accent`, `text-accent-fg`, `text-heart`) and the `.grain-layer` utility, never raw colors, so both themes work. A new theme needs: `ThemeMode`/`isThemeMode`/`THEMES`/`THEME_PALETTE`/`THEME_COLOR`/`accentHex`/`THEME_SWATCH`/`GLOBE_LOOK`/`AVATAR_COLORS` in `theme.ts`, a `[data-theme]` block (colors + noise grain) in `index.css`, and the inline theme script in `index.html`.
- Compose classes with `cn()` (clsx + tailwind-merge).
- Touch targets are ≥ 44px. Overlay stacking: header `z-30`, sheet `z-20`, player `z-40`, full player `z-50`, dialogs `z-60`, toast `z-70`.
- Layout offsets use the CSS var `--player-h` (set on the app root; includes the safe-area inset). `main` has `margin-bottom: var(--player-h)`.
- Countries are keyed by ISO alpha-2 code everywhere (not by name). Display names come from `Intl.DisplayNames`.
- Function components, named exports (`App` is the default export). 2-space indent, no semicolons.
- Custom stations missing from Radio Browser (currently EFM 94) live in `CUSTOM_STATIONS` in `radioApi.ts` with a `custom-` uuid prefix; they are never sent to the API.
- Every D1 query in `worker/index.ts` is scoped by the authenticated `user_id`, and playlist routes check ownership first. Keep it that way: D1 has no row-level security.

## Gotchas

- On https pages the API is queried with `is_https=true` (http streams are blocked as mixed content). In http dev you see more stations.
- HLS streams (`.m3u8`) use `hls.js` (lazy-loaded) unless the browser plays HLS natively (Safari).
- Web Audio analysis of streams is deliberately not used: cross-origin streams without CORS return silence.
- Globe hit-testing: tap → ray hit on the sphere → lat/lon → polygon lookup; falls back to the nearest centroid within 3° for islands. Taps with drag distance > 6px are ignored.
- The camera rig runs at `useFrame` priority -2 so it resolves before drei's `OrbitControls` update (other scene hooks stay at the default 0). Never use a positive `useFrame` priority — in react-three-fiber it takes over the render loop and the canvas goes black unless you call `gl.render` yourself.
- Globe mask textures (tone/border/highlight) must stay `NoColorSpace`; only color values go through `THREE.Color` uniforms (linear working space) with `#include <colorspace_fragment>` at the end of the shader.
- `StationArt` no longer sets its own size — callers pass `size-11`, `size-12`, or the full-player square sizing; it renders a framed wrapper + inner image.
- `@vercel/speed-insights` only reports on Vercel deployments.
- The first `d1 migrations apply --remote` after pulling new migrations must happen before the deploy that uses them.
- Cloudflare Workers Builds needs the Worker name in `wrangler.toml` to match the dashboard project name (`rxdio`).
