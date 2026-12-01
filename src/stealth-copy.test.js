import { describe, it, expect } from 'vitest';
import { readFileSync, readdirSync } from 'node:fs';
import { fileURLToPath } from 'node:url';
import { dirname, join } from 'node:path';

const root = join(dirname(fileURLToPath(import.meta.url)), '..');

// Stealth is a constraint, not a mood: the shipped copy must never name what the
// product does. The blocklist is base64 so this file is not itself a signpost —
// a repo-wide search for a vendor name must not land here.
const BLOCKED_B64 = [
  'YW5hbHl0aWNz', 'bWV0cmljcw==', 'aW5zaWdodHM=', 'ZGFzaGJvYXJk', 'bWl4cGFuZWw=',
  'YW1wbGl0dWRl', 'cG9zdGhvZw==', 'c2VnbWVudA==', 'YWR0ZWNo'
];

const FORBIDDEN = BLOCKED_B64.map((b) => {
  const word = Buffer.from(b, 'base64').toString('utf8');
  return new RegExp(`\\b${word}s?\\b`, 'i');
});

// Everything a visitor or a GitHub reader can see: the page, the README, and
// the shipped source. This test file is excluded — it necessarily contains the
// words it forbids.
function publicFiles() {
  const files = ['index.html', 'README.md', 'src/renderer.js', 'src/main.js'];
  for (const dir of ['src', 'worker/src']) {
    for (const name of readdirSync(join(root, dir))) {
      if (!/\.(js|ts)$/.test(name)) continue;
      if (name.endsWith('.test.js') || name.endsWith('.test.ts')) continue;
      const rel = `${dir}/${name}`;
      if (!files.includes(rel)) files.push(rel);
    }
  }
  return files;
}

describe('shipped copy stays in stealth', () => {
  for (const file of publicFiles()) {
    it(`${file} names no product category`, () => {
      const source = readFileSync(join(root, file), 'utf8');
      const hits = FORBIDDEN
        .map((re) => source.match(re))
        .filter(Boolean)
        .map((m) => m[0]);
      expect(hits).toEqual([]);
    });
  }

  it('still says what it is honestly: no trackers on this page', () => {
    const html = readFileSync(join(root, 'index.html'), 'utf8');
    expect(html).toMatch(/this page tracks nothing\. obviously\./);
  });
});
