import { describe, it, expect } from 'vitest';
import { positionEmail } from './email-position.js';

// anchor coordinates come from the canvas's own coordinate space (renderer units);
// the field is a DOM sibling inside .stage, so no title-bar offset is involved.
describe('positionEmail', () => {
  it('places the inline field at the end of the join line', () => {
    const p = positionEmail({ x: 200, y: 190, fullWidth: false }, 1, 918, { fontPx: 14, inputH: 26 });
    expect(p.left).toBe(200);
    expect(p.width).toBe(220);
    expect(p.fontSize).toBe(14);
  });

  it('centres the field on the same text row as the terminal line', () => {
    const fontPx = 14;
    const inputH = 26;
    const p = positionEmail({ x: 200, y: 190, fullWidth: false }, 1, 918, { fontPx, inputH });
    const fieldCentre = p.top + inputH / 2;
    const rowCentre = 190 + fontPx * 0.65; // optical centre of a monospace line
    expect(Math.abs(fieldCentre - rowCentre)).toBeLessThan(0.5);
  });

  it('scales the font with the canvas so DOM text matches canvas text', () => {
    const p = positionEmail({ x: 0, y: 0, fullWidth: false }, 0.5, 459, { fontPx: 14, inputH: 26 });
    expect(p.fontSize).toBe(7);
  });

  it('scales with the canvas when the stage is narrower than the render width', () => {
    const p = positionEmail({ x: 200, y: 190, fullWidth: false }, 0.5, 459, { fontPx: 14, inputH: 26 });
    expect(p.left).toBe(100);
    expect(p.width).toBe(220);
  });

  it('gives phone mode its own full row below the wrapped line', () => {
    const p = positionEmail({ x: 12, y: 220, fullWidth: true }, 0.8, 420, { fontPx: 15, inputH: 30 });
    expect(p.left).toBe(12);
    expect(p.width).toBe(231); // 55% of the canvas width
    expect(p.fontSize).toBe(12);
  });

  it('never returns a negative offset', () => {
    const p = positionEmail({ x: -50, y: 2, fullWidth: false }, 1, 918, { fontPx: 14, inputH: 26 });
    expect(p.left).toBe(0);
    expect(p.top).toBe(0);
  });
});
