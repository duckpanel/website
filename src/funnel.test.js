import { describe, it, expect, vi } from 'vitest';
import { createFunnel } from './funnel.js';

function fakeInit() {
  const track = vi.fn();
  return { client: { track }, init: vi.fn(() => ({ track })), track };
}

describe('createFunnel', () => {
  it('stays silent and disabled without a key', () => {
    const { init, track } = fakeInit();
    const a = createFunnel({ key: '', endpoint: 'https://x', init });
    expect(a.enabled).toBe(false);
    a.track('landing_viewed');
    a.trackOnce('duck_played');
    expect(init).not.toHaveBeenCalled();
    expect(track).not.toHaveBeenCalled();
  });

  it('stays silent without an endpoint', () => {
    const { init, track } = fakeInit();
    const a = createFunnel({ key: 'k', endpoint: undefined, init });
    expect(a.enabled).toBe(false);
    a.track('landing_viewed');
    expect(track).not.toHaveBeenCalled();
  });

  it('initialises once and forwards events', () => {
    const { init, track } = fakeInit();
    const a = createFunnel({ key: 'k', endpoint: 'https://x', init });
    expect(a.enabled).toBe(true);
    expect(init).toHaveBeenCalledTimes(1);
    a.track('landing_viewed', { page: '/' });
    expect(track).toHaveBeenCalledWith('landing_viewed', { page: '/' });
  });

  it('trackOnce fires a name only once', () => {
    const { init, track } = fakeInit();
    const a = createFunnel({ key: 'k', endpoint: 'https://x', init });
    expect(a.trackOnce('duck_played')).toBe(true);
    expect(a.trackOnce('duck_played')).toBe(false);
    expect(track).toHaveBeenCalledTimes(1);
  });

  it('track is not deduped: repeated deaths all count', () => {
    const { init, track } = fakeInit();
    const a = createFunnel({ key: 'k', endpoint: 'https://x', init });
    a.track('died', { score: 12 });
    a.track('died', { score: 40 });
    expect(track).toHaveBeenNthCalledWith(1, 'died', { score: 12 });
    expect(track).toHaveBeenNthCalledWith(2, 'died', { score: 40 });
  });

  it('tracks different names independently', () => {
    const { init, track } = fakeInit();
    const a = createFunnel({ key: 'k', endpoint: 'https://x', init });
    a.trackOnce('duck_played');
    a.trackOnce('waitlist_joined');
    expect(track).toHaveBeenCalledTimes(2);
  });

  it('never throws when the SDK fails to initialise', () => {
    const init = vi.fn(() => { throw new Error('blocked'); });
    const a = createFunnel({ key: 'k', endpoint: 'https://x', init });
    expect(a.enabled).toBe(false);
    expect(() => a.track('landing_viewed')).not.toThrow();
  });

  it('never throws when a send throws (adblocker, offline)', () => {
    const init = vi.fn(() => ({ track: () => { throw new Error('nope'); } }));
    const a = createFunnel({ key: 'k', endpoint: 'https://x', init });
    expect(a.enabled).toBe(true);
    expect(() => a.track('landing_viewed')).not.toThrow();
  });
});
