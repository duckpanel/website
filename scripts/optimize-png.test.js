import { describe, it, expect } from 'vitest';
import { readFileSync } from 'node:fs';
import sharp from 'sharp';
import { optimizePng, optimizePngZopfli } from './optimize-png.js';

const root = new URL('../', import.meta.url);
const shipped = readFileSync(new URL('public/og.png', root));

const pixels = async (buf, channels = 3) =>
  (await sharp(buf).flatten({ background: '#000000' }).raw().toBuffer());

const png8 = async (width, height, rgba, { alpha = false } = {}) =>
  sharp(Buffer.from(rgba), { raw: { width, height, channels: 4 } })
    .png({ palette: true, ...(alpha ? {} : {}) })
    .toBuffer();

describe('optimizePng', () => {
  it('re-encodes the shipped card without moving a single pixel', async () => {
    const smaller = optimizePng(shipped);
    expect(smaller.length).toBeLessThanOrEqual(shipped.length);
    expect(await pixels(smaller)).toEqual(await pixels(shipped));
  });

  it('keeps the card 1200x630', async () => {
    const meta = await sharp(optimizePng(shipped)).metadata();
    expect({ width: meta.width, height: meta.height, colorType: meta.format })
      .toEqual({ width: 1200, height: 630, colorType: 'png' });
  });

  it('preserves palette transparency', async () => {
    const w = 24, h = 16, rgba = Buffer.alloc(w * h * 4);
    for (let i = 0; i < w * h; i++) {
      rgba[i * 4] = 0x80; rgba[i * 4 + 1] = 0xc6; rgba[i * 4 + 2] = 0x5c;
      rgba[i * 4 + 3] = i % 3 === 0 ? 0x00 : i % 3 === 1 ? 0x80 : 0xff;
    }
    const source = await png8(w, h, rgba);
    const optimized = optimizePng(source);
    const raw = async (b) => (await sharp(b).ensureAlpha().raw().toBuffer());
    expect(await raw(optimized)).toEqual(await raw(source));
  });

  it('gives zopfli the same pixels and a smaller file', async () => {
    const w = 32, h = 20, rgba = Buffer.alloc(w * h * 4);
    for (let i = 0; i < w * h; i++) {
      const band = Math.floor(i / 64) % 4;
      rgba[i * 4] = [0x09, 0x10, 0x80, 0x3b][band];
      rgba[i * 4 + 1] = [0x0b, 0x13, 0xc6, 0x47][band];
      rgba[i * 4 + 2] = [0x07, 0x0d, 0x5c, 0x32][band];
      rgba[i * 4 + 3] = 0xff;
    }
    const source = await png8(w, h, rgba);
    const fast = optimizePng(source);
    const slow = await optimizePngZopfli(source, { iterations: 1 });
    expect(await pixels(slow)).toEqual(await pixels(source));
    expect(slow.length).toBeLessThanOrEqual(fast.length);
  });

  it('leaves truecolour pngs alone, byte for byte', async () => {
    const w = 8, h = 8, rgba = Buffer.alloc(w * h * 4, 0x40);
    const truecolour = await sharp(Buffer.from(rgba), { raw: { width: w, height: h, channels: 4 } })
      .png().toBuffer();
    expect(optimizePng(truecolour).equals(truecolour)).toBe(true);
  });

  it('refuses anything that is not a png', () => {
    expect(() => optimizePng(Buffer.from('not a png at all'))).toThrow(/png/i);
  });

  it('refuses a truncated file instead of emitting a broken one', () => {
    expect(() => optimizePng(shipped.subarray(0, shipped.length - 40))).toThrow(/truncated|IEND/);
  });
});
