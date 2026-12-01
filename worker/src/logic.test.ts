import { describe, it, expect } from 'vitest';
import { validateSignup, normalizeEmail, signupKey } from './logic';

describe('validateSignup', () => {
  it('accepts and normalizes a valid email with mixed case and padding', () => {
    expect(validateSignup({ email: ' User@Example.COM ' })).toEqual({ ok: true, email: 'user@example.com' });
  });

  it('rejects a missing email with "email required"', () => {
    expect(validateSignup({})).toEqual({ ok: false, error: 'email required' });
  });

  it('rejects a malformed email with "invalid email"', () => {
    expect(validateSignup({ email: 'nope' })).toEqual({ ok: false, error: 'invalid email' });
  });

  it('rejects a filled honeypot with "bot"', () => {
    expect(validateSignup({ email: 'a@b.co', website: 'http://spam' })).toEqual({ ok: false, error: 'bot' });
  });

  it('ignores an empty honeypot', () => {
    expect(validateSignup({ email: 'a@b.co', website: '' })).toEqual({ ok: true, email: 'a@b.co' });
  });

  it('rejects non-object input (null, array, string) with "email required"', () => {
    expect(validateSignup(null)).toEqual({ ok: false, error: 'email required' });
    expect(validateSignup(['a@b.co'])).toEqual({ ok: false, error: 'email required' });
    expect(validateSignup('a@b.co')).toEqual({ ok: false, error: 'email required' });
  });
});

describe('normalizeEmail', () => {
  it('trims and lowercases', () => {
    expect(normalizeEmail('  A@B.CO ')).toBe('a@b.co');
  });
});

describe('signupKey', () => {
  it('resolves to wl:signup: + 64 hex chars', async () => {
    const key = await signupKey('a@b.co');
    expect(key).toMatch(/^wl:signup:[0-9a-f]{64}$/);
  });

  it('is stable across case and padding, so duplicates collide', async () => {
    expect(await signupKey(' A@B.CO ')).toBe(await signupKey('a@b.co'));
  });

  it('differs per address', async () => {
    expect(await signupKey('a@b.co')).not.toBe(await signupKey('c@d.co'));
  });
});
