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

**"Shortwave Atlas — Spectrum Edition"** — an editorial broadcast instrument: an engraved riso print atlas crossed with a radio console. Chromatic, not monochrome. Two themes:
- **Night ("Midnight Spectrum")**: midnight-indigo surfaces (`#070914`), cream ink (`#f7f2e8`), primary accent acid lime (`#c6ff32`, ink foreground), supporting cyan `#39e6ff`, coral `#ff5d8f`, amber `#ffb52e`, violet `#9d7bff`.
- **Paper ("Risograph Daylight")**: warm paper (`#f3eee1`), ink (`#151428`), primary ultramarine (`#2947ff`, white foreground), supporting vermilion `#ff4d24`, riso pink `#ff5c9a`, teal `#0a9f9f`, lime `#b7e82e`.
- **Accent roles:** `--c-accent` is the primary signal (buttons, ON AIR, selection, tab underline, big count numerals, needle, heart in Night); `--c-accent-2..5` are supporting inks for dots, square markers, labels on the globe, hatch inks and decorative marks. On Paper keep small text to foreground or ultramarine — accent-2/3/4 are for fills, blocks, large numerals and marks. `theme.test.ts` pins AA for foreground/surface, accent/surface and accentFg/accent in both themes.
- **No frosted glass, decorative gradients or glow/bloom.** Surfaces are flat with hairline borders and subtle shadow tokens. Film grain is one fixed `.grain-layer`; `.grille` dots are reserved for player surfaces; `.stage-grid` draws the blueprint grid behind the globe. Don't add `backdrop-blur`.
- **Squarer shapes.** Radii come from the tokens in `index.css` (4-14px). Only knob-like controls (play, scan FAB, icon buttons) stay circular; hardware keys are rectangular with a pressed translate.
- **Type does the work.** Fraunces (`font-serif`) for the brand wordmark, the huge country masthead and dialog titles (Latin display only); IBM Plex Sans Thai (`font-sans`) for station/playlist names, the player, body and Thai text; IBM Plex Mono for labels, counts, metadata and keys. Station names and content always use `font-sans` so mixed scripts stay legible; `--font-serif` falls back to `system-ui` (never Georgia/Times) so CJK headings render as clean sans, not thin Songti. All faces are self-hosted woff2 in `public/fonts/` with `@font-face` in `index.css`, preloaded in `index.html` — no Google Fonts CDN.
- **Plain voice, no emoji.** Countries use `CountryTag` (mono ISO code), never flag emoji. The random button is "Scan".
- **Editorial instrument layout.** Header = live telemetry ticker (`LIVE`, coordinates, station count, ticking UTC clock, edition) + huge serif country masthead (the country picker trigger) + tuning-scale `DialRule`. Sidebar/sheet = catalogue page: kicker + coordinate, huge serif country name beside an oversized accent count numeral, hairline tab strip with accent underline, numbered station rows (`01`, `02`…), underline filter. Desktop player = broadcast console with an animated marquee strip (`animate-marquee`, paused for reduced motion), big play knob and station info; full-screen player = poster with an offset accent frame and vertical caption. The globe stage has a blueprint grid and small corner captions (`Fig. 01 — Receiver globe`, coordinates, edition). Station logos are shown in full colour on white tiles (no grayscale filter).
- **A readable chromatic engraved globe.** `GlobeScene` paints a grayscale tone mask (ocean 0, four land tones via `lib/mapColors.ts`) and a border coverage mask; `shaders.ts` turns the four tones into procedural hatch patterns (horizontal, diagonal, meridional, stipple) drawn in four riso ink colours (`GLOBE_LOOK.tones` / `.hatches`). Masks use `NoColorSpace` textures; colours arrive as `THREE.Color` uniforms. A camera-facing astrolabe ring has degree ticks, a dark sweep arc to the selected-longitude marker, and degree numerals baked into one transparent CanvasTexture plane (not DOM `Html` portals). The selected country gets a solid `selected` fill + outline, hover a highlight, and the playing station a shader beacon (rippling rings) + label; beacon/leader ink uses `beacon` normally and flips to `beaconSelected` when the playing country is the selected one so it stays readable on any fill. No photo textures, bloom, stars or auto-rotation.
- **Decoration must mean something.** The header ruler is a tuning scale whose accent needle sits at the selected country's longitude; the astrolabe ring, sweep arc and degree numerals repeat it on the globe.
- Keyboard: Space play/pause, arrows prev/next, ⌘K / `/` country search.
- PWA/favicons are generated from `scripts/icon.svg` (Rx inside a chromatic tuning dial: lime arc, pink marker, cyan needle on midnight indigo) via `npm run icons` (`scripts/generate-icons.sh`, needs `rsvg-convert`). If the palette or icons change, regenerate them and bump `CACHE` in `public/sw.js` (icons are cached cache-first; currently `rxdio-v3`).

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

- `src/App.tsx` — composition + app state (country, current station, queue, dialogs); globe stage with blueprint grid + corner captions. Data logic lives in hooks.
- `src/lib/coord.ts` — instrument-style coordinate readout (`38.0°N 097.0°W`) used by the ticker, catalogue and stage captions.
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

- Styling is Tailwind v4 (CSS-first config in `src/index.css`). Use the semantic tokens (`bg-surface`, `bg-surface-raised`, `bg-surface-muted`, `text-foreground`, `text-foreground-muted`, `border-border`, `bg-accent`, `text-accent-fg`, plus `accent-2`…`accent-5`, `text-heart`) and utilities (`.grain-layer`, `.grille`, `.dial-rule`, `.stage-grid`), never raw colors, so both themes work. A new theme needs: `ThemeMode`/`isThemeMode`/`THEMES`/`THEME_PALETTE`/`THEME_COLOR`/`accentHex`/`THEME_SWATCH`/`GLOBE_LOOK`/`AVATAR_COLORS` in `theme.ts`, a `[data-theme]` block (colors, grid line and noise grain) in `index.css`, and the inline theme script in `index.html`.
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
