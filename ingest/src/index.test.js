import { describe, it, expect, beforeEach, vi } from 'vitest';
import worker from './index.js';

const ORIGIN = 'https://upstream.example:10000';

function req(path = '/v1/batch?key=abc', init = {}) {
  return new Request(`https://ingest.duckpanel.io${path}`, { method: 'POST', body: 'x', ...init });
}
const env = { ORIGIN };

let calls;
beforeEach(() => {
  calls = [];
  vi.stubGlobal('fetch', async (url, init) => {
    calls.push({ url: String(url), init });
    return new Response('{"ok":true}', { status: 200, headers: { 'content-type': 'application/json' } });
  });
});

describe('ingest proxy', () => {
  it('forwards the batch path, query and body to the upstream origin', async () => {
    const res = await worker.fetch(req('/v1/batch?key=abc'), env);
    expect(res.status).toBe(200);
    expect(calls).toHaveLength(1);
    expect(calls[0].url).toBe(`${ORIGIN}/v1/batch?key=abc`);
    expect(calls[0].init.method).toBe('POST');
    expect(await new Response(calls[0].init.body).text()).toBe('x');
  });

  it('keeps the content type the SDK sends', async () => {
    await worker.fetch(req('/v1/batch?key=abc', { headers: { 'content-type': 'text/plain' } }), env);
    const sent = new Headers(calls[0].init.headers);
    expect(sent.get('content-type')).toBe('text/plain');
  });

  it('refuses anything that is not an ingest path', async () => {
    const res = await worker.fetch(req('/admin/keys'), env);
    expect(res.status).toBe(404);
    expect(calls).toHaveLength(0);
  });

  it('answers CORS preflight without touching upstream', async () => {
    const res = await worker.fetch(req('/v1/batch', { method: 'OPTIONS', body: undefined }), env);
    expect(res.status).toBe(204);
    expect(res.headers.get('access-control-allow-origin')).toBe('*');
    expect(calls).toHaveLength(0);
  });

  it('adds CORS to proxied responses so the browser can read them', async () => {
    const res = await worker.fetch(req(), env);
    expect(res.headers.get('access-control-allow-origin')).toBe('*');
  });

  it('passes an upstream error status through, with CORS', async () => {
    vi.stubGlobal('fetch', async () => new Response('{"error":"unknown ingest key"}', { status: 401 }));
    const res = await worker.fetch(req(), env);
    expect(res.status).toBe(401);
    expect(res.headers.get('access-control-allow-origin')).toBe('*');
  });

  it('reports an unreachable upstream as a retryable 502', async () => {
    vi.stubGlobal('fetch', async () => { throw new Error('connect timeout'); });
    const res = await worker.fetch(req(), env);
    expect(res.status).toBe(502);
    const body = await res.json();
    expect(body.retryable).toBe(true);
    expect(res.headers.get('access-control-allow-origin')).toBe('*');
  });

  it('has a default origin so a missing var cannot make it an open proxy', async () => {
    const res = await worker.fetch(req(), {});
    expect(res.status).toBe(200);
    expect(calls[0].url).toMatch(/^https:\/\/.+?\/v1\/batch\?key=abc$/);
  });
});
