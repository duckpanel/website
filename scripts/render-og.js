// Renders assets/og.svg to the committed 1200x630 preview card in public/.
// Run with `npm run og` after editing the SVG, and commit the PNG.
import { readFile, writeFile, stat } from 'node:fs/promises';
import sharp from 'sharp';

const source = new URL('../assets/og.svg', import.meta.url);
const target = new URL('../public/og.png', import.meta.url);

const png = await sharp(await readFile(source), { density: 96 })
  .resize(1200, 630)
  .png({ palette: true, compressionLevel: 9 })
  .toBuffer();

const { width, height } = await sharp(png).metadata();
if (width !== 1200 || height !== 630) {
  throw new Error(`expected a 1200x630 card, rendered ${width}x${height}`);
}

await writeFile(target, png);
console.log(`public/og.png  ${width}x${height}  ${(png.length / 1024).toFixed(1)}KB`);
