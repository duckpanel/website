import { describe, it, expect, beforeEach, vi } from 'vitest';
import worker from './index';
import { signupKey } from './logic';

function makeKV() {
  const store = new Map<string, string>();
  return {
    store,
    async get(key: string) { return store.get(key) ?? null; },
    async put(key: string, value: string) { store.set(key, value); },
    async delete(key: string) { store.delete(key); }
  };
}

const env = (kv: ReturnType<typeof makeKV>, extra: Record<string, unknown> = {}) => ({
  WAITLIST: kv,
  RESEND_API_KEY: 're_test',
  FROM_EMAIL: 'hello@duckpanel.io',
  PUBLIC_URL: 'https://waitlist.duckpanel.io',
  ...extra
}) as never;

let sent: { url: string; body: any }[];
beforeEach(() => {
  sent = [];
  vi.stubGlobal('fetch', async (url: string, init: any) => {
    sent.push({ url: String(url), body: JSON.parse(init.body) });
    return new Response('{"id":"x"}', { status: 200, headers: { 'content-type': 'application/json' } });
  });
});

function join(kv: ReturnType<typeof makeKV>, email = 'a@b.co', ip = '1.1.1.1', extra = {}) {
  return worker.fetch(
    new Request('https://w.test/waitlist', {
      method: 'POST',
      headers: { 'Content-Type': 'application/json', 'CF-Connecting-IP': ip },
      body: JSON.stringify({ email })
    }),
    env(kv, extra)
  );
}

async function recordFor(kv: ReturnType<typeof makeKV>, email = 'a@b.co') {
  const key = [...kv.store.keys()].find((k) => k.startsWith('wl:signup:') && kv.store.get(k)!.includes(email));
  return key ? JSON.parse(kv.store.get(key)!) : null;
}

describe('double opt-in: storing', () => {
  it('stores the signup as pending, with a token', async () => {
    const kv = makeKV();
    const res = await join(kv);
    expect(res.status).toBe(201);
    const rec = await recordFor(kv);
    expect(rec.state).toBe('pending');
    expect(rec.email).toBe('a@b.co');
    expect(rec.token).toMatch(/[A-Za-z0-9_-]{16,}/);
  });

  it('keeps the client contract: {ok:true} and 201', async () => {
    const kv = makeKV();
    const res = await join(kv);
    expect(await res.json()).toEqual({ ok: true });
  });
});

describe('double opt-in: the email', () => {
  it('sends exactly one message, via Resend, to the address given', async () => {
    const kv = makeKV();
    await join(kv);
    expect(sent).toHaveLength(1);
    expect(sent[0].url).toBe('https://api.resend.com/emails');
    expect(sent[0].body.to).toEqual(['a@b.co']);
    expect(sent[0].body.from).toBe('hello@duckpanel.io');
  });

  it('puts a confirm link on the public origin, carrying the token', async () => {
    const kv = makeKV();
    await join(kv);
    const rec = await recordFor(kv);
    const html = sent[0].body.html as string;
    expect(html).toContain(`https://waitlist.duckpanel.io/confirm?t=${rec.token}`);
  });

  it('still stores the signup when the provider key is missing, and does not call out', async () => {
    const kv = makeKV();
    const res = await join(kv, 'a@b.co', '1.1.1.1', { RESEND_API_KEY: undefined });
    expect(res.status).toBe(201);
    expect(sent).toHaveLength(0);
    expect((await recordFor(kv))!.state).toBe('pending');
  });

  it('does not mail a confirmed address again', async () => {
    const kv = makeKV();
    await join(kv);
    const rec = await recordFor(kv);
    await worker.fetch(new Request(`https://w.test/confirm?t=${rec.token}`), env(kv));
    sent.length = 0;
    const again = await join(kv, 'a@b.co', '2.2.2.2');
    expect(again.status).toBe(201);
    expect(sent).toHaveLength(0);
  });

  it('re-sends for an address still pending, so a lost mail is recoverable', async () => {
    const kv = makeKV();
    await join(kv);
    sent.length = 0;
    await join(kv, 'a@b.co', '3.3.3.3');
    expect(sent).toHaveLength(1);
  });
});

describe('double opt-in: confirming', () => {
  it('flips the record to confirmed and thanks the visitor', async () => {
    const kv = makeKV();
    await join(kv);
    const rec = await recordFor(kv);
    const res = await worker.fetch(new Request(`https://w.test/confirm?t=${rec.token}`), env(kv));
    expect(res.status).toBe(200);
    expect(res.headers.get('content-type')).toContain('text/html');
    expect(await res.text()).toMatch(/on the list/i);
    expect((await recordFor(kv))!.state).toBe('confirmed');
    expect((await recordFor(kv))!.confirmedAt).toMatch(/^\d{4}-/);
  });

  it('404s on an unknown token, and on no token', async () => {
    const kv = makeKV();
    expect((await worker.fetch(new Request('https://w.test/confirm?t=nope'), env(kv))).status).toBe(404);
    expect((await worker.fetch(new Request('https://w.test/confirm'), env(kv))).status).toBe(404);
  });

  it('is idempotent: confirming twice is not an error', async () => {
    const kv = makeKV();
    await join(kv);
    const rec = await recordFor(kv);
    await worker.fetch(new Request(`https://w.test/confirm?t=${rec.token}`), env(kv));
    const second = await worker.fetch(new Request(`https://w.test/confirm?t=${rec.token}`), env(kv));
    expect(second.status).toBe(200);
  });

  it('treats a legacy plaintext record as already confirmed', async () => {
    const kv = makeKV();
    kv.store.set(await signupKey('a@b.co'), 'a@b.co\t2026-12-01T00:00:00.000Z');
    sent.length = 0;
    const res = await join(kv, 'a@b.co', '4.4.4.4');
    expect(res.status).toBe(201);
    expect(sent).toHaveLength(0); // no re-verification of someone already listed
  });
});
