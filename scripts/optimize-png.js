// Lossless re-encoder for 8-bit indexed PNGs.
//
// The OG card is flat colour plus antialiased type, so it lands on ~250 palette
// entries. Indexed rows do not delta well (Sub/Up/Paeth all make it *bigger*
// here), which leaves the palette order and the deflate implementation as the
// only levers — so this tries every ordering and filter with node's deflate,
// then hands the best candidates to Zopfli. Pixels never move: same palette
// entries, same indices, same alpha.
import { deflateSync, inflateSync, crc32, constants } from 'node:zlib';

const SIGNATURE = Buffer.from([0x89, 0x50, 0x4e, 0x47, 0x0d, 0x0a, 0x1a, 0x0a]);

const FILTERS = [0, 1, 2, 3, 4, 'adaptive'];
const STRATEGIES = [
  constants.Z_DEFAULT_STRATEGY,
  constants.Z_FILTERED,
  constants.Z_RLE
];
const ORDERINGS = ['identity', 'frequency', 'luma'];
const ZLIB = { level: 9, memLevel: 9, windowBits: 15 };

export function parsePng(buf) {
  if (!Buffer.isBuffer(buf) || buf.length < 8 || !buf.subarray(0, 8).equals(SIGNATURE)) {
    throw new Error('not a png');
  }
  const chunks = [];
  let at = 8;
  let sawEnd = false;
  while (at + 8 <= buf.length) {
    const length = buf.readUInt32BE(at);
    const type = buf.toString('latin1', at + 4, at + 8);
    if (at + 12 + length > buf.length) throw new Error(`truncated ${type} chunk`);
    chunks.push({ type, data: buf.subarray(at + 8, at + 8 + length) });
    at += 12 + length;
    if (type === 'IEND') { sawEnd = true; break; }
  }
  if (!sawEnd) throw new Error('truncated png: no IEND');
  if (chunks[0].type !== 'IHDR') throw new Error('missing IHDR');
  return chunks;
}

function chunk(type, data) {
  const head = Buffer.alloc(8);
  head.writeUInt32BE(data.length, 0);
  head.write(type, 4, 'latin1');
  const crc = Buffer.alloc(4);
  crc.writeUInt32BE(crc32(Buffer.concat([head.subarray(4), data])) >>> 0, 0);
  return Buffer.concat([head, data, crc]);
}

const paeth = (a, b, c) => {
  const p = a + b - c;
  const pa = Math.abs(p - a), pb = Math.abs(p - b), pc = Math.abs(p - c);
  if (pa <= pb && pa <= pc) return a;
  return pb <= pc ? b : c;
};

/** Split a file into what we need, or null when we must not touch it. */
function readIndexed(buf) {
  const chunks = parsePng(buf);
  const ihdr = chunks[0].data;
  if (ihdr[8] !== 8 || ihdr[9] !== 3 || ihdr[12] !== 0) return null; // not 8-bit, non-indexed, or interlaced
  const palette = chunks.find((c) => c.type === 'PLTE')?.data;
  if (!palette) throw new Error('indexed png without PLTE');
  const entries = palette.length / 3;
  const trnsChunk = chunks.find((c) => c.type === 'tRNS')?.data;
  // tRNS may be shorter than the palette; every entry past its end is opaque.
  const alphas = trnsChunk
    ? Buffer.concat([Buffer.from(trnsChunk), Buffer.alloc(entries, 0xff)])
    : null;
  const idat = Buffer.concat(chunks.filter((c) => c.type === 'IDAT').map((c) => c.data));
  return {
    width: ihdr.readUInt32BE(0),
    height: ihdr.readUInt32BE(4),
    palette,
    alphas,
    indices: unfilter(inflateSync(idat), ihdr.readUInt32BE(0), ihdr.readUInt32BE(4))
  };
}

/** Undo the per-scanline filters, back to raw indices (bpp is 1 when indexed 8-bit). */
function unfilter(raw, width, height) {
  const stride = width;
  if (raw.length !== height * (stride + 1)) throw new Error('idat does not match the header');
  const out = Buffer.alloc(stride * height);
  for (let y = 0; y < height; y++) {
    const filter = raw[y * (stride + 1)];
    const src = y * (stride + 1) + 1;
    const dst = y * stride;
    const prev = dst - stride;
    for (let x = 0; x < stride; x++) {
      const a = x > 0 ? out[dst + x - 1] : 0;
      const b = y > 0 ? out[prev + x] : 0;
      const c = x > 0 && y > 0 ? out[prev + x - 1] : 0;
      const v = raw[src + x];
      let r;
      switch (filter) {
        case 0: r = v; break;
        case 1: r = v + a; break;
        case 2: r = v + b; break;
        case 3: r = v + ((a + b) >> 1); break;
        case 4: r = v + paeth(a, b, c); break;
        default: throw new Error(`unknown filter type ${filter}`);
      }
      out[dst + x] = r & 0xff;
    }
  }
  return out;
}

/** Cost of a filtered row: the usual smallest sum of signed magnitudes. */
function rowCost(row) {
  let sum = 0;
  for (let i = 0; i < row.length; i++) sum += row[i] < 128 ? row[i] : 256 - row[i];
  return sum;
}

function filterByte(filter, indices, src, prev, x, hasPrev) {
  const v = indices[src + x];
  const a = x > 0 ? indices[src + x - 1] : 0;
  const b = hasPrev ? indices[prev + x] : 0;
  const c = x > 0 && hasPrev ? indices[prev + x - 1] : 0;
  switch (filter) {
    case 0: return v;
    case 1: return (v - a) & 0xff;
    case 2: return (v - b) & 0xff;
    case 3: return (v - ((a + b) >> 1)) & 0xff;
    case 4: return (v - paeth(a, b, c)) & 0xff;
    default: throw new Error(`unknown filter type ${filter}`);
  }
}

function filterRows(indices, width, height, mode) {
  const stride = width;
  const out = Buffer.alloc(height * (stride + 1));
  const candidate = Buffer.alloc(stride);
  for (let y = 0; y < height; y++) {
    const src = y * stride;
    const prev = src - stride;
    let chosen = mode;
    if (mode === 'adaptive') {
      let cheapest = Infinity;
      for (let f = 0; f <= 4; f++) {
        for (let x = 0; x < stride; x++) candidate[x] = filterByte(f, indices, src, prev, x, y > 0);
        const cost = rowCost(candidate);
        if (cost < cheapest) { cheapest = cost; chosen = f; }
      }
    }
    for (let x = 0; x < stride; x++) {
      out[y * (stride + 1) + 1 + x] = filterByte(chosen, indices, src, prev, x, y > 0);
    }
    out[y * (stride + 1)] = chosen;
  }
  return out;
}

/** Palette entries actually in use, in an order that helps the encoder. */
function remapPalette(indices, palette, alphas, order) {
  const counts = new Uint32Array(palette.length / 3);
  for (let i = 0; i < indices.length; i++) counts[indices[i]]++;
  const used = [];
  for (let i = 0; i < counts.length; i++) if (counts[i]) used.push(i);
  const key = {
    identity: (i) => i,
    frequency: (i) => -counts[i],
    luma: (i) => palette[i * 3] * 0.299 + palette[i * 3 + 1] * 0.587 + palette[i * 3 + 2] * 0.114
  }[order];
  used.sort((a, b) => key(a) - key(b) || a - b);

  const lookup = new Uint8Array(256);
  used.forEach((from, to) => { lookup[from] = to; });
  const remapped = Buffer.allocUnsafe(indices.length);
  for (let i = 0; i < indices.length; i++) remapped[i] = lookup[indices[i]];

  const plte = Buffer.alloc(used.length * 3);
  used.forEach((from, to) => palette.copy(plte, to * 3, from * 3, from * 3 + 3));

  let trns = null;
  if (alphas) {
    let last = -1;
    used.forEach((from, to) => { if (alphas[from] !== 0xff) last = to; });
    if (last >= 0) {
      trns = Buffer.alloc(last + 1, 0xff);
      used.forEach((from, to) => { trns[to] = alphas[from]; });
    }
  }
  return { indices: remapped, plte, trns, colours: used.length };
}

function assemble({ width, height, plte, trns, idat }) {
  const ihdr = Buffer.alloc(13);
  ihdr.writeUInt32BE(width, 0);
  ihdr.writeUInt32BE(height, 4);
  ihdr[8] = 8;  // bit depth
  ihdr[9] = 3;  // indexed colour
  ihdr[10] = 0; // deflate
  ihdr[11] = 0; // per-scanline filtering
  ihdr[12] = 0; // not interlaced
  const parts = [SIGNATURE, chunk('IHDR', ihdr), chunk('PLTE', plte)];
  if (trns) parts.push(chunk('tRNS', trns));
  parts.push(chunk('IDAT', idat), chunk('IEND', Buffer.alloc(0)));
  return Buffer.concat(parts);
}

const zlibCompress = (data) => deflateSync(data, ZLIB);

/** Every (ordering, filter, strategy) pair worth trying, cheapest first. */
function fastCandidates() {
  const candidates = [];
  for (const order of ORDERINGS) {
    for (const filter of FILTERS) {
      candidates.push({ order, filter, strategy: constants.Z_DEFAULT_STRATEGY });
    }
    for (const strategy of STRATEGIES.slice(1)) {
      candidates.push({ order, filter: 0, strategy });
    }
  }
  return candidates;
}

/**
 * Sync, dependency-free pass: keeps the smallest encoding node's deflate finds.
 * Returns the input untouched if it is not an 8-bit indexed, non-interlaced PNG.
 */
export function optimizePng(buf, { candidates = fastCandidates(), compress = zlibCompress } = {}) {
  const source = readIndexed(buf);
  if (!source) return buf;
  const { width, height, palette, alphas, indices } = source;
  let best = buf;
  for (const { order, filter, strategy } of candidates) {
    const { indices: remapped, plte, trns } = remapPalette(indices, palette, alphas, order);
    const filtered = filterRows(remapped, width, height, filter);
    const idat = compress(filtered, strategy);
    const out = assemble({ width, height, plte, trns, idat });
    if (out.length < best.length) best = out;
  }
  return best;
}

/**
 * Same promise, with Zopfli doing the deflate. Slow (a minute for the OG card),
 * so this belongs in `npm run og`, not in a test that runs on every commit.
 */
export async function optimizePngZopfli(buf, { iterations = 15, orders = ORDERINGS } = {}) {
  const { zlib } = await import('@gfx/zopfli');
  const zopfli = (data) => new Promise((resolve, reject) => {
    zlib(data, { numiterations: iterations }, (err, out) => (err ? reject(err) : resolve(Buffer.from(out))));
  });
  // Only filter 0 survives the ranking: deltas on palette indices cost ~20%.
  const source = readIndexed(buf);
  if (!source) return buf;
  const { width, height, palette, alphas, indices } = source;
  // Never regress: the fast pass is the floor, Zopfli only replaces it when it wins.
  let best = optimizePng(buf);
  for (const order of orders) {
    const { indices: remapped, plte, trns } = remapPalette(indices, palette, alphas, order);
    const idat = await zopfli(filterRows(remapped, width, height, 0));
    const out = assemble({ width, height, plte, trns, idat });
    if (out.length < best.length) best = out;
  }
  return best;
}
