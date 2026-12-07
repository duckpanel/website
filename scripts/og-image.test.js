import { describe, it, expect } from 'vitest';
import { readFileSync } from 'node:fs';
import { parsePng } from './optimize-png.js';

const root = new URL('../', import.meta.url);
const read = (p) => readFileSync(new URL(p, root));

/** PNG header: 8-byte signature, then the IHDR chunk with width/height at 16 and 20. */
function pngSize(buf) {
  expect(buf.subarray(1, 4).toString('ascii')).toBe('PNG');
  return { width: buf.readUInt32BE(16), height: buf.readUInt32BE(20) };
}

const png = read('public/og.png');
const svg = read('assets/og.svg').toString('utf8');
const html = read('index.html').toString('utf8');

describe('og image asset', () => {
  it('is a 1200x630 png', () => {
    expect(pngSize(png)).toEqual({ width: 1200, height: 630 });
  });

  it('is small enough for preview bots', () => {
    expect(png.length).toBeLessThan(300 * 1024);
  });

  it('is an 8-bit indexed png with nothing but required chunks', () => {
    const chunks = parsePng(png);
    expect(chunks.map((c) => c.type)).toEqual(['IHDR', 'PLTE', 'IDAT', 'IEND']);
    expect({ bitDepth: chunks[0].data[8], colourType: chunks[0].data[9] })
      .toEqual({ bitDepth: 8, colourType: 3 });
  });

  it('matches the size its svg source declares', () => {
    expect(svg).toContain('width="1200"');
    expect(svg).toContain('height="630"');
    expect(svg).toContain('viewBox="0 0 1200 630"');
  });
});

describe('og meta tags', () => {
  const meta = (key, value) => new RegExp(`<meta ${key}="${value}" content="([^"]*)"`).exec(html);
  const property = (p) => meta('property', p)?.[1];
  const name = (n) => meta('name', n)?.[1];

  it('declares the image with absolute dimensions and alt text', () => {
    expect(property('og:image')).toBe('https://duckpanel.io/og.png');
    expect(property('og:image:width')).toBe('1200');
    expect(property('og:image:height')).toBe('630');
    expect(property('og:image:alt')).toBeTruthy();
  });

  it('serves the image from the page it describes', () => {
    expect(new URL(property('og:image')).host).toBe(new URL(property('og:url')).host);
  });

  it('has the text a preview shows', () => {
    expect(property('og:type')).toBe('website');
    expect(property('og:site_name')).toBe('Duckpanel');
    expect(property('og:url')).toBe('https://duckpanel.io/');
    expect(property('og:title')).toContain('Duckpanel');
    expect(property('og:description')).toContain('Stealth mode is load-bearing');
  });

  it('asks for a large twitter card and reuses the image', () => {
    expect(name('twitter:card')).toBe('summary_large_image');
    expect(name('twitter:image')).toBe(property('og:image'));
    expect(name('twitter:title')).toBe(property('og:title'));
    expect(name('twitter:description')).toBe(property('og:description'));
  });
});
