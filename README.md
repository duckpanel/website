# duckpanel.io

The stealth landing page. It is a terminal window that talks to you, takes your
email as a shell command, and then hands you a duck to run with while you wait.

One page. No cookies, no third-party pixels, no session recording. It sends
exactly four events to our own ingest (`@duckpanel/web`): `landing_viewed`,
`waitlist_joined`, `duck_played`, `died` (score only) — enough to read the funnel
and the difficulty, nothing to mine.
It stores your theme choice, your best score, and whether you have already
joined.

## What's in here

```
index.html                 terminal chrome, email field, footer, no-js fallback
src/main.js                theme handling, waitlist form, fallback paths
src/renderer.js            Pixi v8 scene: typed exchange, river, duck, hawks
src/game-core.js           pure game rules (physics, collisions, hp, deaths)
src/game-core.test.js      rules tests
worker/                    Cloudflare Worker + KV waitlist
public/CNAME               duckpanel.io
assets/og.svg              the link-preview card, 1200×630, hand-written SVG
public/og.png              that card, rendered (`npm run og`) — the file that ships
.github/workflows/pages.yml  build + deploy to GitHub Pages
```

## Funnel events (dogfooding)

The page reports four events through `@duckpanel/web` — `landing_viewed`,
`waitlist_joined`, `duck_played`, and `died` (with `{ score }`) — and nothing
else: no `identify()`, no click or scroll tracking. The first three fire at most
once per visit; `died` fires per run, which is what makes a score distribution
readable.

It stays silent unless a key and endpoint are set:

```bash
# .env.local (gitignored)
VITE_DUCKPANEL_ENDPOINT=https://ingest.duckpanel.io
VITE_DUCKPANEL_KEY=dpk_…            # duckpanel admin key create --project prj_egebruolfav3
```

The endpoint is `ingest/`, a small Worker that proxies `/v1/batch` and
`/v1/sourcemaps` to the pilot ingest behind Tailscale Funnel. Going through
Cloudflare matters: on a device that is on the tailnet, the Funnel hostname
resolves into `100.64/10`, and browsers treat that as local-network access and
prompt for permission. Deploy it with `npm run deploy:ingest`. The project is `Duckpanel site`
(`prj_egebruolfav3`), kept separate from the game's project so site traffic
never mixes with gameplay.

Rotate with `duckpanel admin key revoke --key …` then mint a new one — keys
resolve through a 30s cache, so a revoke takes effect within seconds.

For the GitHub Pages build, set the repository **Variables** `DUCKPANEL_KEY` and
`DUCKPANEL_ENDPOINT` (Settings → Secrets and variables → Actions → Variables).
Unset, the SDK is never initialised and the page sends nothing — which is also
what happens in a fork.

## Link previews

Shared links show `public/og.png`, a 1200×630 terminal-window card: the chrome,
the three dots, `one engineer and a duck.`, the duck from the favicon, and the
domain. It is generated, not designed by hand in an editor — edit `assets/og.svg`,
then

```bash
npm run og            # ~1 min: sharp → lossless repack → public/og.png; commit the PNG
```

The repack is `scripts/optimize-png.js`: it reorders the palette, picks the
scanline filter, and deflates with Zopfli (`@gfx/zopfli`, a devDependency) at 15
iterations. Pages come out 8-bit indexed with only IHDR/PLTE/IDAT/IEND, no
ancillary chunks. It is lossless by construction — same palette entries, same
indices — and refuses anything that is not an 8-bit indexed PNG, so a truecolour
export passes through untouched.

`scripts/og-image.test.js` fails if the PNG is not 1200×630, is over 300KB, is
not 8-bit indexed with exactly those four chunks, or if
`index.html` loses a tag, its absolute `https://duckpanel.io/...` URL, or the
`summary_large_image` twitter card. Move the site to another domain and
`index.html` and `assets/og.svg` both need the new name. Platforms cache previews
for days, so re-scrape rather than assume it is broken.

## Local development

```bash
npm install
npm run dev            # http://localhost:5173
npm test               # game rules + worker logic
```

Point the form at a local Worker instead of production:

```bash
cd worker && npx wrangler dev --port 8787        # terminal 1
VITE_WAITLIST_URL=http://localhost:8787/waitlist npm run dev   # terminal 2
```

## Deploying the waitlist Worker

```bash
cd worker
npx wrangler login
npx wrangler kv namespace create WAITLIST     # copy the printed id
# paste that id into worker/wrangler.toml (replacing REPLACE_WITH_...)
npx wrangler deploy
```

The Worker answers `POST /waitlist` with `{ "email": "..." }`:

| Status | Meaning |
|---|---|
| 201 | accepted (deduped by email; a confirmation mail is sent if the address is not yet confirmed) |
| 400 | `email required` / `invalid email` / `bot` (honeypot filled) |
| 429 | `throttled` — one submission per IP per minute |
| 404 | any other path or method |

### How signups are stored

**One key per address, double opt-in.** The key is
`wl:signup:<sha256(normalized email)>` and the value is JSON:

```json
{ "email": "...", "ts": "...", "state": "pending|confirmed", "token": "...", "confirmedAt": "..." }
```

`wl:token:<sha256(token)>` points back at that record, so `/confirm?t=…` can
find it. Only `state: "confirmed"` rows are subscribers — filter on export. Nothing is read-modified-written, nothing grows without bound, and
two concurrent signups cannot clobber each other.

Per-IP throttling uses `wl:ip:<sha256(ip)>` with a 60s TTL.

Export the list (addresses are in the values, not the keys):

```bash
npx wrangler kv key list --binding WAITLIST --prefix wl:signup:   # JSON
npx wrangler kv key get   --binding WAITLIST --prefix wl:signup:  # one key
```

Deleting someone on request is a single `kv key delete`.

Note on privacy: the address itself is stored in plaintext inside the value
(encrypted at rest by Cloudflare, visible to anyone with access to the
namespace). The page sends only the three funnel events above, to our own
ingest; nothing goes to a third party.

If you deploy the Worker somewhere other than `waitlist.duckpanel.io`, update
`WAITLIST_URL` in `src/main.js` (or set `VITE_WAITLIST_URL` at build time).

## Deploying the site

The site runs on Cloudflare (Workers static assets), not GitHub Pages. GitHub
holds the source only.

```bash
npx wrangler login      # once
npm run deploy          # env check + vite build + wrangler deploy
```

`wrangler.jsonc` names the Worker `duckpanel-website`, uploads `dist/`, and
claims `duckpanel.io` as a custom domain — Cloudflare creates the DNS record and
the certificate, because it already hosts the zone. `npm run preview` serves the
built output locally through wrangler.

Set the ingest config first, or the deploy ships a page that reports nothing:

```bash
printf 'VITE_DUCKPANEL_ENDPOINT=https://…\nVITE_DUCKPANEL_KEY=dpk_…\n' > .env.local
```

`npm run deploy` refuses to run without them (`scripts/check-deploy-env.js`).
New Paseo worktrees get `.env.local` copied in from the source checkout via
`.worktreeinclude`.

### The waitlist Worker

`worker/` is a second Worker (`duckpanel-waitlist`). Deploy it with
`cd worker && npx wrangler deploy`, then point the site at it:

```bash
VITE_WAITLIST_URL=https://waitlist.duckpanel.io/waitlist npm run deploy
```

## Notes for future us

- Theme follows the system until someone runs `$ theme` in the title bar; that
  choice is remembered.
- `prefers-reduced-motion` gets a static page with the same waitlist. A browser
  with no WebGL/WebGPU gets the same page as a fallback.
