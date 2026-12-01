import { describe, it, expect } from 'vitest';
import { feetPose } from './duck-feet.js';

describe('feetPose', () => {
  it('hides the feet while the duck is in the water', () => {
    expect(feetPose({ onGround: true, now: 0 })).toBe('hidden');
    expect(feetPose({ onGround: true, now: 5000 })).toBe('hidden');
  });

  it('hides the feet when the duck is dead, even mid-air', () => {
    expect(feetPose({ onGround: false, dead: true, now: 0 })).toBe('hidden');
    expect(feetPose({ onGround: false, dead: true, now: 500 })).toBe('hidden');
  });

  it('shows feet while airborne', () => {
    expect(feetPose({ onGround: false, now: 0 })).not.toBe('hidden');
  });

  it('alternates the two feet as time passes', () => {
    const a = feetPose({ onGround: false, now: 0 });
    const b = feetPose({ onGround: false, now: 120 });
    expect(a).not.toBe(b);
    expect([a, b].sort()).toEqual(['left', 'right']);
  });

  it('completes a full paddling cycle', () => {
    const seen = new Set();
    for (let t = 0; t < 240; t += 10) seen.add(feetPose({ onGround: false, now: t }));
    expect([...seen].sort()).toEqual(['left', 'right']);
  });
});
