# Rxdio 📻

Live radio from around the world on an interactive shortwave world map — built as a phone-first PWA with **React 19**, **TypeScript**, **HTML5 Canvas2D** and **Tailwind v4**.

## Features

- **Interactive 2D World Map** — full-bleed, razor-sharp Retina vector cartography (Miller Cylindrical projection with infinite horizontal wrap-around across the Pacific and Atlantic): pre-compiled Natural Earth `Path2D` vectors baked into a high-resolution composite world sheet for locked 60/120fps panning and zooming, monochrome architectural landmass tones with crisp coastlines & borders, etched mono coordinate labels & `30°×30°` crosshairs, real-time astronomical Day/Night Greyline & subsolar reticle, square architectural radio nodes, ambient intercontinental shortwave corridors, and pulsing station crosshair beacons. Drag to pan with inertia, scroll/pinch to zoom up to 8.5×, tap any country to glide smoothly there.
- **Swiss industrial broadcast console** — flush hairline top instrument strip, docked right station ledger (slides cleanly away in Observatory Mode via `F`), live coordinates & solar time telemetry, instant auto-extracted genre tags, and on-stage zoom/recenter controls. On phones, a crisp architectural bottom sheet (peek / half / full), 44px+ touch targets, and a machined thumb-zone Scan field key.
- **Player** — flush desktop broadcast deck (with razor live carrier beam, rectangular signal spectrum, sleep timer, and machined square-cap volume fader), plus flush mini player and stark architectural full-screen receiver on phones; previous/next, lock-screen controls, auto-reconnect, HLS support.
- **Machined Scan key** — split-compartment monochrome hardware tuner key (`S` on desktop) with crimson signal notch, mechanical hover shutter wipe, and live rolling shortwave frequency telemetry (`MHz`) while locking onto a random global station.
- **Search** — Raycast-style destination picker (`⌘K` / `/` on desktop) with a 2-column primary bands grid showing live solar phase and station counts.
- **Favorites & playlists** — optional account (email + password), stored in Cloudflare D1. Browsing and listening need no account.
- **Picks up where you left off** — reopens on your last country and station, ready to resume.
- **Themes** — **Monolith** (raw carbon `#0c0c0d` + chalk `#f2f2ef` + Swiss Signal Red `#ff4d42`) and **Archive** (architectural concrete `#ecebe6` + jet ink `#0e0e10` + Deep Swiss Crimson `#c92222`): monochrome architectural restraint anchored by one surgical signal-red accent, WCAG AA+ verified, self-hosted Fraunces + IBM Plex Sans Thai + IBM Plex Mono, and a one-click desktop theme switcher.
- **Installable** — works as a PWA (add to home screen); the app shell loads offline.

## Getting started

Requires Node 22+.

```bash
npm install
npm run dev        # http://localhost:3000
```

### Accounts, favorites and playlists (Cloudflare Worker + D1)

Favorites and playlists live in a Cloudflare D1 database behind a small Worker API (`worker/`). Without it the app still works as a guest.

```bash
cp .dev.vars.example .dev.vars    # local secret for signing tokens
npm run db:migrate                # create the tables in the local D1
npm run dev:api                   # Worker + local D1 on :8788 (Vite proxies /api to it)
npm run dev                       # in a second terminal
npm run dev:token -- alice        # prints a test login token; run in the browser console:
                                  #   localStorage.setItem('rxdio_token', '<token>'); location.reload()
```

**Accounts** are email + password, stored in D1. The browser stretches the password (PBKDF2, 600k rounds) and sends only the derived key, so the password never reaches the server and the Worker stays within Cloudflare's 10 ms free-plan CPU limit. There is no email verification or password reset yet. `npm run dev:token` is only a shortcut for testing without signing up.

### Scripts

| Command | What it does |
| --- | --- |
| `npm run dev` | Dev server |
| `npm run build` | Typecheck + production build |
| `npm run typecheck` | `tsc` for the app and the Worker |
| `npm run lint` | Biome |
| `npm run dev:api` / `db:migrate` / `dev:token` | Local Worker, D1 migrations, test token |
| `npm test` | Vitest |
| `npm run preview` | Serve `dist/` |
| `npm run icons` | Regenerate `public/icons/*` from `scripts/icon.svg` (needs `rsvg-convert`) |

## Deploy to Cloudflare (Workers + D1)

1. `npx wrangler login`, then `npx wrangler d1 create rxdio` and paste the printed `database_id` into `wrangler.toml`.
2. `npx wrangler d1 migrations apply rxdio --remote` (applies every pending file in `migrations/`)
3. Merge to `main`. In the Cloudflare dashboard (Workers & Pages → Create → Import a repository) use:
   build command `npm run build`, deploy command `npx wrangler deploy`. The project name must match `name` in `wrangler.toml` (`rxdio`).
4. Add the secret: Worker → Settings → Variables and Secrets → `AUTH_JWT_SECRET` (long random string), or `npx wrangler secret put AUTH_JWT_SECRET`.

Later schema changes go in a new `migrations/000N_*.sql` file; apply it with step 2 before deploying.

## Docker (static only)

`docker compose up --build` (dev) or `docker compose -f docker-compose.prod.yml up --build` (nginx). The image has no `/api`, so there are no accounts there: guests only.

## Data & credits

- Stations: [Radio Browser](https://www.radio-browser.info/)
- Borders: [Natural Earth](https://www.naturalearthdata.com/) via `world-atlas`; centroids via `world-countries`
- Type: [Fraunces](https://fonts.google.com/specimen/Fraunces), [IBM Plex Sans Thai](https://fonts.google.com/specimen/IBM+Plex+Sans+Thai) and [IBM Plex Mono](https://fonts.google.com/specimen/IBM+Plex+Mono), self-hosted in `public/fonts/`

See `AGENTS.md` for architecture notes.

This project is private and intended for personal use. Built with ❤️ by Madam Eve.
