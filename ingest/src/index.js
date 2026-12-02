// A public front door for ingest.
//
// The page cannot post straight to the Funnel hostname: on a device that is on
// the tailnet, that name resolves to 100.64/10, and browsers treat a request to
// a private address as "local network access" (a permission prompt). Proxying
// through Cloudflare means the browser only ever talks to a public IP.
//
// It is deliberately not an open proxy: two paths, one fixed upstream.

const DEFAULT_ORIGIN = 'https://jetson-xavier.taile630d6.ts.net:10000';
const ALLOWED = new Set(['/v1/batch', '/v1/sourcemaps']);

const CORS = {
  'access-control-allow-origin': '*',
  'access-control-allow-methods': 'POST, OPTIONS',
  'access-control-allow-headers': 'Content-Type, Content-Encoding',
  'access-control-max-age': '86400'
};

function json(status, body) {
  return new Response(JSON.stringify(body), {
    status,
    headers: { ...CORS, 'content-type': 'application/json' }
  });
}

export default {
  async fetch(request, env = {}) {
    const url = new URL(request.url);

    if (request.method === 'OPTIONS') {
      return new Response(null, { status: 204, headers: CORS });
    }
    if (!ALLOWED.has(url.pathname)) {
      return json(404, { error: 'not found' });
    }

    const origin = (env && env.ORIGIN) || DEFAULT_ORIGIN;
    const target = origin.replace(/\/+$/, '') + url.pathname + url.search;

    // Only the headers the SDK actually sets; forwarding the rest would let a
    // caller smuggle its own Host or auth upstream.
    const headers = new Headers();
    for (const name of ['content-type', 'content-encoding']) {
      const value = request.headers.get(name);
      if (value) headers.set(name, value);
    }

    const body = request.method === 'GET' || request.method === 'HEAD'
      ? undefined
      : await request.arrayBuffer();

    let upstream;
    try {
      upstream = await fetch(target, { method: request.method, headers, body });
    } catch {
      // retryable, so the SDK keeps the batch in its outbox instead of dropping it
      return json(502, { error: 'bad gateway', retryable: true });
    }

    const out = new Headers(upstream.headers);
    for (const [k, v] of Object.entries(CORS)) out.set(k, v);
    return new Response(upstream.body, { status: upstream.status, headers: out });
  }
};
