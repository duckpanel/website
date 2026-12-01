export type SignupResult =
  | { ok: true; email: string }
  | { ok: false; error: 'email required' | 'invalid email' | 'bot' };

const EMAIL_RE = /^[^\s@]+@[^\s@]+\.[^\s@]{2,}$/;

export function normalizeEmail(email: string): string {
  return email.trim().toLowerCase();
}

export function validateSignup(body: unknown): SignupResult {
  if (typeof body !== 'object' || body === null || Array.isArray(body)) {
    return { ok: false, error: 'email required' };
  }
  const rec = body as Record<string, unknown>;
  // honeypot: any non-empty "website" field means a bot filled the hidden input
  if (typeof rec.website === 'string' && rec.website.trim() !== '') {
    return { ok: false, error: 'bot' };
  }
  if (typeof rec.email !== 'string' || rec.email.trim() === '') {
    return { ok: false, error: 'email required' };
  }
  const email = normalizeEmail(rec.email);
  if (!EMAIL_RE.test(email)) {
    return { ok: false, error: 'invalid email' };
  }
  return { ok: true, email };
}

/**
 * KV key for one signup. Being per-address, it is both the record and the
 * dedupe: writing the same address twice targets the same key, so no shared
 * list has to be read-modified-written.
 */
export async function signupKey(email: string): Promise<string> {
  const normalized = normalizeEmail(email);
  const digest = await crypto.subtle.digest('SHA-256', new TextEncoder().encode(normalized));
  const hex = Array.from(new Uint8Array(digest))
    .map((b) => b.toString(16).padStart(2, '0'))
    .join('');
  return 'wl:signup:' + hex;
}
