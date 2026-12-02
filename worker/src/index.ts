import { validateSignup, signupKey } from './logic';

interface Env {
  WAITLIST: KVNamespace;
  RESEND_API_KEY?: string;
  FROM_EMAIL?: string;
  PUBLIC_URL?: string;
}

const CORS = {
  'Access-Control-Allow-Origin': '*',
  'Access-Control-Allow-Methods': 'POST, OPTIONS',
  'Access-Control-Allow-Headers': 'Content-Type',
  'Content-Type': 'application/json'
};

const DEFAULT_FROM = 'hello@duckpanel.io';
const DEFAULT_PUBLIC = 'https://waitlist.duckpanel.io';

function jsonRes(status: number, body: Record<string, unknown>): Response {
  return new Response(JSON.stringify(body), { status, headers: CORS });
}

async function hashHex(input: string): Promise<string> {
  const digest = await crypto.subtle.digest('SHA-256', new TextEncoder().encode(input));
  return Array.from(new Uint8Array(digest))
    .map((b) => b.toString(16).padStart(2, '0'))
    .join('');
}

interface Signup {
  email: string;
  ts: string;
  state: 'pending' | 'confirmed';
  token: string;
  confirmedAt?: string;
}

/**
 * Records written before double opt-in are plain `email<TAB>timestamp`. They were
 * taken at face value, so they stay confirmed rather than being asked to prove
 * themselves months later.
 */
function parseRecord(raw: string): Signup | null {
  try {
    const parsed = JSON.parse(raw) as Signup;
    if (parsed && typeof parsed.email === 'string') return parsed;
  } catch {
    const [email, ts] = raw.split('\t');
    if (email) return { email, ts: ts || '', state: 'confirmed', token: '' };
  }
  return null;
}

function newToken(): string {
  const bytes = crypto.getRandomValues(new Uint8Array(18));
  return btoa(String.fromCharCode(...bytes)).replace(/\+/g, '-').replace(/\//g, '_').replace(/=+$/, '');
}

function page(title: string, message: string): Response {
  return new Response(
    `<!doctype html><html lang="en"><head><meta charset="utf-8">
<meta name="viewport" content="width=device-width,initial-scale=1"><title>${title}</title>
<style>
 body{margin:0;min-height:100vh;display:grid;place-items:center;background:#0d0f0c;color:#b8e08a;
      font:14px/1.6 ui-monospace,Menlo,monospace;padding:24px}
 .box{border:1px solid #2c3a22;padding:22px 26px;max-width:420px}
 h1{font-size:15px;letter-spacing:.1em;text-transform:uppercase;margin:0 0 10px}
 a{color:#e8d06a}
</style></head><body><div class="box"><h1>${title}</h1><p>${message}</p>
<p><a href="https://duckpanel.io">duckpanel.io</a></p></div></body></html>`,
    { status: 200, headers: { 'Content-Type': 'text/html; charset=utf-8' } }
  );
}

function confirmEmail(email: string, token: string, from: string, publicUrl: string) {
  const link = `${publicUrl}/confirm?t=${token}`;
  return {
    from,
    to: [email],
    subject: 'confirm your duckpanel waitlist spot',
    text: `Click to confirm: ${link}\n\nIf you didn't ask for this, ignore it and you won't be added.`,
    html: `<p>Click to confirm: <a href="${link}">${link}</a></p>
<p>If you didn't ask for this, ignore it and you won't be added.</p>`
  };
}

async function sendConfirm(env: Env, payload: Record<string, unknown>): Promise<boolean> {
  if (!env.RESEND_API_KEY) return false; // no provider configured: stay silent, stay honest
  try {
    const res = await fetch('https://api.resend.com/emails', {
      method: 'POST',
      headers: {
        Authorization: `Bearer ${env.RESEND_API_KEY}`,
        'Content-Type': 'application/json'
      },
      body: JSON.stringify(payload)
    });
    return res.ok;
  } catch {
    return false;
  }
}

export default {
  async fetch(request: Request, env: Env): Promise<Response> {
    const url = new URL(request.url);

    if (request.method === 'OPTIONS') {
      return new Response(null, { status: 204, headers: CORS });
    }

    if (request.method === 'GET' && url.pathname === '/confirm') {
      const token = url.searchParams.get('t') || '';
      if (!token) return new Response('missing token', { status: 404 });
      const key = 'wl:token:' + (await hashHex(token));
      const target = await env.WAITLIST.get(key);
      if (!target) return new Response('unknown link', { status: 404 });

      const raw = await env.WAITLIST.get(target);
      const record = raw ? parseRecord(raw) : null;
      if (!record) return new Response('unknown link', { status: 404 });

      if (record.state !== 'confirmed') {
        record.state = 'confirmed';
        record.confirmedAt = new Date().toISOString();
        await env.WAITLIST.put(target, JSON.stringify(record));
      }
      return page('you are on the list', 'Confirmed. One email at launch, zero spam.');
    }

    if (request.method !== 'POST' || url.pathname !== '/waitlist') {
      return jsonRes(404, { ok: false, error: 'not found' });
    }

    // per-IP throttle: one POST per minute per address
    const ip = request.headers.get('CF-Connecting-IP') || 'unknown';
    const ipKey = 'wl:ip:' + (await hashHex(ip));
    if (await env.WAITLIST.get(ipKey)) {
      return jsonRes(429, { ok: false, error: 'throttled' });
    }
    await env.WAITLIST.put(ipKey, '1', { expirationTtl: 60 });

    let body: unknown = null;
    try {
      body = await request.json();
    } catch {
      body = null;
    }

    const result = validateSignup(body);
    if (!result.ok) {
      return jsonRes(400, { ok: false, error: result.error });
    }

    // One key per address: the record and the dedupe in one write. No shared
    // list, so no read-modify-write race and no value that grows forever.
    const email = result.email;
    const key = await signupKey(email);
    const existingRaw = await env.WAITLIST.get(key);
    const existing = existingRaw ? parseRecord(existingRaw) : null;

    if (existing && existing.state === 'confirmed') {
      return jsonRes(201, { ok: true }); // already verified; nothing to send
    }

    const from = env.FROM_EMAIL || DEFAULT_FROM;
    const publicUrl = (env.PUBLIC_URL || DEFAULT_PUBLIC).replace(/\/+$/, '');
    const record: Signup =
      existing && existing.state === 'pending'
        ? { ...existing, ts: new Date().toISOString() }
        : { email, ts: new Date().toISOString(), state: 'pending', token: newToken() };

    await env.WAITLIST.put(key, JSON.stringify(record));
    // so /confirm can find the record from the token alone
    await env.WAITLIST.put('wl:token:' + (await hashHex(record.token)), key);

    await sendConfirm(env, confirmEmail(email, record.token, from, publicUrl));

    return jsonRes(201, { ok: true });
  }
};
