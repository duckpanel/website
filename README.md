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
VITE_DUCKPANEL_ENDPOINT=https://jetson-xavier.taile630d6.ts.net:10000
VITE_DUCKPANEL_KEY=dpk_…            # duckpanel admin key create --project prj_egebruolfav3
```

The endpoint is the public Tailscale Funnel in front of the pilot ingest; it
proxies `/v1/batch` only. The project is `Duckpanel site`
(`prj_egebruolfav3`), kept separate from the game's project so site traffic
never mixes with gameplay.

Rotate with `duckpanel admin key revoke --key …` then mint a new one — keys
resolve through a 30s cache, so a revoke takes effect within seconds.

For the GitHub Pages build, set the repository **Variables** `DUCKPANEL_KEY` and
`DUCKPANEL_ENDPOINT` (Settings → Secrets and variables → Actions → Variables).
Unset, the SDK is never initialised and the page sends nothing — which is also
what happens in a fork.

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
| 201 | joined (deduped by email) |
| 400 | `email required` / `invalid email` / `bot` (honeypot filled) |
| 429 | `throttled` — one submission per IP per minute |
| 404 | any other path or method |

### How signups are stored

**One key per address.** The key is `wl:signup:<sha256(normalized email)>` and
the value is `<email>\t<ISO timestamp>` — so the record and its dedupe are the
same write. Nothing is read-modified-written, nothing grows without bound, and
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

1. Create the repo `duckpanel/website` on GitHub and push `main`.
2. Repo → **Settings → Pages → Build and deployment → Source: GitHub Actions**.
3. Push to the default branch (`main` or `master` — the workflow accepts both).
   It runs `npm test`, builds with Vite, and deploys.

### Custom domain (duckpanel.io)

`public/CNAME` already pins the domain. At your DNS provider:

| Type | Name | Value |
|---|---|---|
| A | `@` | `185.199.108.153` |
| A | `@` | `185.199.109.153` |
| A | `@` | `185.199.110.153` |
| A | `@` | `185.199.111.153` |
| CNAME | `www` | `duckpanel.github.io` |
| CNAME | `waitlist` | `duckpanel-waitlist.<your-subdomain>.workers.dev` |

The `waitlist` record is what makes `https://waitlist.duckpanel.io/waitlist`
resolve to the Worker — `worker/wrangler.toml` claims that hostname as a
`custom_domain` route, so `wrangler deploy` needs the DNS record to exist (or
Cloudflare to manage the zone). Without it the form reports "the wire is down".

Then enable **Enforce HTTPS** once GitHub has issued the certificate.

## Notes for future us

- Theme follows the system until someone runs `$ theme` in the title bar; that
  choice is remembered.
- `prefers-reduced-motion` gets a static page with the same waitlist. A browser
  with no WebGL/WebGPU gets the same page as a fallback.
