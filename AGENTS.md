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

**"Shortwave Atlas — Gallery Edition"** — minimal, editorial and instrument-like: a huge engraved globe on an empty stage, one oversized serif country masthead, a quiet text catalogue and one accent colour per theme. Restraint is the point: no tickers, grids, badges, index numbers, marquee strips or decorative captions.
- **Night**: midnight indigo (`#080a15`), cream ink (`#f4f0e8`), single accent acid lime (`#d4ff3a`, ink foreground), muted `#8f97b8`, border `#222a4a`.
- **Paper**: warm paper (`#f5f1e8`), ink (`#14131c`), single accent ultramarine (`#2445ff`, white foreground), muted `#69667a`, border `#dcd4c4`.
- **One accent per theme.** `--c-accent` is used sparingly: primary action (Scan, play, sign-in buttons), ON AIR / playing marks, selected country, tab underline, active count/heart, longitude needle and astrolabe marker. Resolve everything else with foreground / muted / border. `theme.test.ts` pins AA for foreground/surface, accent/surface and accentFg/accent in both themes.
- **No frosted glass, decorative gradients, glow/bloom, blueprint grids or extra hues.** Surfaces are flat with hairline borders and subtle shadow tokens. Film grain is one faint fixed `.grain-layer`. Don't add `backdrop-blur`.
- **Squarer shapes.** Radii come from tokens in `index.css` (4-14px). Only knob-like controls (play, scan FAB, icon buttons) stay circular; buttons are rectangular with pressed translate.
- **Type does the work.** Fraunces (`font-serif`) only for the brand wordmark, the huge country masthead and dialog titles (Latin display only); IBM Plex Sans Thai (`font-sans`) for station/playlist names, player, body and Thai text; IBM Plex Mono for small uppercase metadata, counts and labels. Station names/content always use `font-sans` for mixed-script legibility; `--font-serif` falls back to `system-ui` (never Georgia/Times) so CJK headings render as clean sans. All faces are self-hosted woff2 in `public/fonts/` with `@font-face` in `index.css`, preloaded in `index.html` — no Google Fonts CDN.
- **Plain voice, no emoji.** Countries use `CountryTag` (mono ISO code), never flag emoji. The random button is "Scan".
- **Minimal gallery layout.** Header = BrandMark + `Rxdio` wordmark, huge serif country name (the country picker trigger), accent **Scan** button, menu icon, plus one small accent `DialRule` tick on the bottom border at the selected country's longitude. Sidebar/sheet = huge serif country name, one muted meta line (`CountryTag` + station count), text-only tab strip with accent underline on the active tab, underline filter, and plain text rows (station name in sans + mono meta, heart at right; playing row gets an accent left bar + accent EqBars/spinner). No station logos in the list. Desktop player = simple 72px bar with a small grayscale StationArt, name/meta/ON AIR, transport and actions. Full-screen player = poster artwork (full colour), title, meta, status, transport, timer/volume — no marquee, side captions, grille or offset frame. Stage = plain surface with only the globe and a small dismissible hint pill; hover tooltip is a quiet panel.
- **Engraved globe (the hero).** `GlobeScene` paints a grayscale tone mask (ocean 0, four subtle land tones via `lib/mapColors.ts`) and a border coverage mask; `shaders.ts` turns the four tones into procedural hatch patterns (horizontal, diagonal, meridional, stipple) in one restrained `GLOBE_LOOK.hatch` ink. Masks use `NoColorSpace` textures; colours arrive as `THREE.Color` uniforms. Depth comes from a soft fresnel atmosphere (`atmosphere` / `atmosphereStrength`, inside the earth shader and on a slightly larger back-side `Halo` sphere with additive blending) plus a sparse slowly drifting `DustField` of faint points behind the globe. A single thin camera-facing ring carries 24 sparse ticks and an accent dot marker at the selected longitude (no numerals, no sweep arc). The selected country keeps its engraved hatch as a tone-on-tone accent texture plus a crisp outline; hover tints with the accent; the playing station gets a fine shader beacon (small core, soft halo, thin rippling rings) + label whose ink (`beacon`) flips to `beaconSelected` when the playing country is the selected one. No photo textures, heavy bloom or auto-rotation.
- **Decoration must mean something.** The header tick and the ring marker both sit at the selected country's longitude.
- Keyboard: Space play/pause, arrows prev/next, ⌘K / `/` country search.
- PWA/favicons are generated from `scripts/icon.svg` (Rx inside a minimal dial: cream ring/ticks and lime needle/arc on midnight indigo) via `npm run icons` (`scripts/generate-icons.sh`, needs `rsvg-convert`). If the palette or icons change, regenerate them and bump `CACHE` in `public/sw.js` (icons are cached cache-first; currently `rxdio-v4`).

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
