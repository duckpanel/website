import { describe, it, expect, beforeEach } from 'vitest';
import worker from './index';

type Put = { key: string; value: string; opts?: Record<string, number> };

function makeKV() {
  const store = new Map<string, string>();
  const puts: Put[] = [];
  return {
    store,
    puts,
    async get(key: string) { return store.get(key); },
    async put(key: string, value: string, opts?: Record<string, number>) {
      puts.push({ key, value, opts });
      store.set(key, value);
      return true;
    }
  };
}

function env(kv: ReturnType<typeof makeKV>) {
  return { WAITLIST: kv } as unknown as Env;
}

function request(ip: string, body: unknown, method = 'POST') {
  const init: RequestInit = {
    method,
    headers: { 'Content-Type': 'application/json', 'CF-Connecting-IP': ip }
  };
  if (body !== undefined) init.body = typeof body === 'string' ? body : JSON.stringify(body);
  return new Request('https://worker.test/waitlist', init);
}

async function json(res: Response) {
  return { status: res.status, body: await res.json() };
}

describe('POST /waitlist', () => {
  let kv: ReturnType<typeof makeKV>;
  beforeEach(() => { kv = makeKV(); });

  it('accepts a valid signup: 201 and one pending record', async () => {
    const res = await worker.fetch(request('1.1.1.1', { email: 'a@b.co', website: '' }), env(kv));
    const out = await json(res);
    expect(out.status).toBe(201);
    expect(out.body).toEqual({ ok: true });

    const signups = kv.puts.filter((p) => /^wl:signup:/.test(p.key));
    expect(signups).toHaveLength(1);
    expect(signups[0].key).toMatch(/^wl:signup:[0-9a-f]{64}$/);
    const rec = JSON.parse(signups[0].value);
    expect(rec).toMatchObject({ email: 'a@b.co', state: 'pending' });
    expect(rec.token).toBeTruthy();
    // the whole point of this layout: no shared, ever-growing day list
    expect(kv.puts.some((p) => /^wl:list:/.test(p.key))).toBe(false);
  });

  it('keeps one record per address however it is typed', async () => {
    await worker.fetch(request('1.1.1.1', { email: 'a@b.co' }), env(kv));
    const res2 = await worker.fetch(request('2.2.2.2', { email: 'A@B.CO' }), env(kv));
    expect(res2.status).toBe(201);
    expect([...kv.store.keys()].filter((k) => k.startsWith('wl:signup:'))).toHaveLength(1);
  });

  it('writes only keys scoped to one address, never a shared list', async () => {
    await worker.fetch(request('1.1.1.1', { email: 'a@b.co' }), env(kv));
    await worker.fetch(request('2.2.2.2', { email: 'c@d.co' }), env(kv));
    const shared = [...kv.store.keys()].filter(
      (k) => !/^wl:signup:/.test(k) && !/^wl:token:/.test(k) && !/^wl:ip:/.test(k)
    );
    expect(shared).toEqual([]);
  });

  it('rejects a filled honeypot with 400 bot', async () => {
    const out = await json(await worker.fetch(request('1.1.1.1', { email: 'a@b.co', website: 'http://x' }), env(kv)));
    expect(out.status).toBe(400);
    expect(out.body).toEqual({ ok: false, error: 'bot' });
  });

  it('rejects an invalid email with 400 invalid email', async () => {
    const out = await json(await worker.fetch(request('1.1.1.1', { email: 'nope' }), env(kv)));
    expect(out.status).toBe(400);
    expect(out.body).toEqual({ ok: false, error: 'invalid email' });
  });

  it('rejects an empty body with 400 email required', async () => {
    const out = await json(await worker.fetch(request('1.1.1.1', {}), env(kv)));
    expect(out.status).toBe(400);
    expect(out.body).toEqual({ ok: false, error: 'email required' });
  });

  it('rejects malformed JSON with 400, not a throw', async () => {
    const res = await worker.fetch(request('1.1.1.1', '{not json'), env(kv));
    const out = await json(res);
    expect(out.status).toBe(400);
    expect(out.body).toEqual({ ok: false, error: 'email required' });
  });

  it('throttles a second POST from the same IP within TTL: 429', async () => {
    await worker.fetch(request('9.9.9.9', { email: 'a@b.co' }), env(kv));
    const out = await json(await worker.fetch(request('9.9.9.9', { email: 'c@d.co' }), env(kv)));
    expect(out.status).toBe(429);
    expect(out.body).toEqual({ ok: false, error: 'throttled' });
  });

  it('responds 404 for GET /waitlist', async () => {
    const out = await json(await worker.fetch(request('1.1.1.1', undefined, 'GET'), env(kv)));
    expect(out.status).toBe(404);
    expect(out.body).toEqual({ ok: false, error: 'not found' });
  });

  it('answers CORS preflight OPTIONS with 204 and headers', async () => {
    const res = await worker.fetch(request('1.1.1.1', undefined, 'OPTIONS'), env(kv));
    expect(res.status).toBe(204);
    expect(res.headers.get('Access-Control-Allow-Origin')).toBe('*');
    expect(res.headers.get('Access-Control-Allow-Methods')).toContain('POST');
  });

  it('sets CORS headers on POST responses too', async () => {
    const res = await worker.fetch(request('1.1.1.1', { email: 'a@b.co' }), env(kv));
    expect(res.headers.get('Access-Control-Allow-Origin')).toBe('*');
  });
});
