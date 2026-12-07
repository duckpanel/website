// Renders assets/og.svg to the committed 1200x630 preview card in public/.
// Run with `npm run og` after editing the SVG, and commit the PNG.
import { readFile, writeFile } from 'node:fs/promises';
import sharp from 'sharp';
import { optimizePngZopfli } from './optimize-png.js';

const source = new URL('../assets/og.svg', import.meta.url);
const target = new URL('../public/og.png', import.meta.url);

const rendered = await sharp(await readFile(source), { density: 96 })
  .resize(1200, 630)
  .png({ palette: true, compressionLevel: 9 })
  .toBuffer();

// Lossless and slow: palette ordering plus Zopfli, ~a minute. Pixels do not move.
console.log(`rendered ${(rendered.length / 1024).toFixed(1)}KB, packing…`);
const png = await optimizePngZopfli(rendered);

const { width, height } = await sharp(png).metadata();
if (width !== 1200 || height !== 630) {
  throw new Error(`expected a 1200x630 card, rendered ${width}x${height}`);
}

await writeFile(target, png);
console.log(`public/og.png  ${width}x${height}  ${(rendered.length / 1024).toFixed(1)}KB -> ${(png.length / 1024).toFixed(1)}KB  (${(((rendered.length - png.length) / rendered.length) * 100).toFixed(1)}% smaller)`);
