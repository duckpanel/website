import { validateSignup, signupKey } from './logic';

interface Env {
  WAITLIST: KVNamespace;
}

const CORS = {
  'Access-Control-Allow-Origin': '*',
  'Access-Control-Allow-Methods': 'POST, OPTIONS',
  'Access-Control-Allow-Headers': 'Content-Type',
  'Content-Type': 'application/json'
};

function jsonRes(status: number, body: Record<string, unknown>): Response {
  return new Response(JSON.stringify(body), { status, headers: CORS });
}

async function hashHex(input: string): Promise<string> {
  const digest = await crypto.subtle.digest('SHA-256', new TextEncoder().encode(input));
  return Array.from(new Uint8Array(digest))
    .map((b) => b.toString(16).padStart(2, '0'))
    .join('');
}

export default {
  async fetch(request: Request, env: Env): Promise<Response> {
    if (request.method === 'OPTIONS') {
      return new Response(null, { status: 204, headers: CORS });
    }

    const path = new URL(request.url).pathname;
    if (request.method !== 'POST' || path !== '/waitlist') {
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
      return jsonRes(result.error === 'bot' ? 400 : 400, { ok: false, error: result.error });
    }

    // One key per address: the record and the dedupe in one write. No shared
    // list, so no read-modify-write race and no value that grows forever.
    const email = result.email;
    const key = await signupKey(email);
    if (!(await env.WAITLIST.get(key))) {
      await env.WAITLIST.put(key, email + '\t' + new Date().toISOString());
    }

    return jsonRes(201, { ok: true });
  }
};
