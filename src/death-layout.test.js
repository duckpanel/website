import { describe, it, expect } from 'vitest';
import { deathLayout } from './death-layout.js';

describe('deathLayout', () => {
  it('wraps inside the canvas, leaving a margin', () => {
    const wide = deathLayout({ W: 880, narrow: false });
    const phone = deathLayout({ W: 480, narrow: true });
    expect(wide.wrapWidth).toBeLessThan(880);
    expect(wide.wrapWidth).toBeGreaterThan(700);
    expect(phone.wrapWidth).toBeLessThan(480);
    expect(phone.wrapWidth).toBeGreaterThan(380);
  });

  it('uses a smaller face on a phone', () => {
    expect(deathLayout({ W: 480, narrow: true }).fontSize).toBeLessThan(
      deathLayout({ W: 880, narrow: false }).fontSize
    );
  });

  it('never returns a wrap width that could overflow', () => {
    for (const W of [320, 390, 480, 640, 880, 1600]) {
      const { wrapWidth } = deathLayout({ W, narrow: W < 640 });
      expect(wrapWidth).toBeGreaterThan(0);
      expect(wrapWidth).toBeLessThanOrEqual(W - 32);
    }
  });

  it('leaves room for the longest known line at phone size', () => {
    // 52 chars is the longest obituary; monospace advance is ~0.6em
    const { fontSize, wrapWidth } = deathLayout({ W: 480, narrow: true });
    const oneLine = 52 * fontSize * 0.6;
    expect(oneLine).toBeGreaterThan(wrapWidth); // so it must wrap, and can
    expect(wrapWidth).toBeGreaterThan(fontSize * 12); // but not into a column
  });
});
