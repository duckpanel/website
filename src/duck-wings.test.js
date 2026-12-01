import { describe, it, expect } from 'vitest';
import { wingPose } from './duck-wings.js';

const flapMs = 90;

describe('wingPose', () => {
  it('keeps the wings folded while standing', () => {
    expect(wingPose({ onGround: true, hold: true, vy: -4, now: 0 })).toBe('neutral');
  });

  it('folds the wings when the duck is dead, even while holding', () => {
    expect(wingPose({ onGround: false, hold: true, vy: -6, now: 0, dead: true })).toBe('neutral');
  });

  it('does not flap on a tap (not holding)', () => {
    expect(wingPose({ onGround: false, hold: false, vy: -6, now: 0 })).toBe('neutral');
  });

  it('does not flap once the duck is falling', () => {
    expect(wingPose({ onGround: false, hold: true, vy: 3, now: 0 })).toBe('neutral');
  });

  it('flaps while a held jump is still rising', () => {
    expect(wingPose({ onGround: false, hold: true, vy: -6, now: 0 })).toBe('up');
  });

  it('alternates up and down as time passes', () => {
    const a = wingPose({ onGround: false, hold: true, vy: -6, now: 0 });
    const b = wingPose({ onGround: false, hold: true, vy: -6, now: flapMs });
    expect(a).not.toBe(b);
    expect([a, b].sort()).toEqual(['down', 'up']);
  });

  it('completes a full cycle', () => {
    const seen = new Set();
    for (let t = 0; t < flapMs * 2; t += 10) {
      seen.add(wingPose({ onGround: false, hold: true, vy: -6, now: t }));
    }
    expect([...seen].sort()).toEqual(['down', 'up']);
  });
});
