import { describe, it, expect } from 'vitest';
import { createGame, step, collide, GROUND, REED_H_MAX, SPEED_FULL } from './game-core.js';

// Can a player clear a single reed at all, by jumping at the best possible frame?
// Brute-forces every jump timing and reports whether any of them survives.
function anyTimingClears(W, reedH, opts = {}) {
  const frames = opts.frames || 400;
  const holdFrames = opts.holdFrames || 30; // player holds for the long jump
  for (let jumpAt = 0; jumpAt < frames; jumpAt++) {
    const g = createGame(7);
    g.W = W;
    g.state = 'run';
    g.dist = 0;
    g.nextSpawn = Infinity;
    g.obstacles = [{ type: 'reed', x: Math.round(W * 0.95), w: 18, h: reedH, root: 20 }];

    let survived = true;
    for (let f = 0; f < frames; f++) {
      const held = f >= jumpAt && f < jumpAt + holdFrames;
      step(g, { jump: f === jumpAt, dive: false, hold: held }, 1);
      if (collide(g) !== 'none') { survived = false; break; }
      if (g.obstacles.length === 0) break; // reed passed clean
    }
    if (survived && g.obstacles.length === 0) return { ok: true, jumpAt };
  }
  return { ok: false };
}

function apexFor(W, holdFrames) {
  const g = createGame(11);
  g.W = W;
  g.state = 'run';
  g.nextSpawn = Infinity;
  step(g, { jump: true, dive: false, hold: holdFrames > 0 }, 1);
  let minY = g.duck.y;
  for (let f = 0; f < 400; f++) {
    step(g, { jump: false, dive: false, hold: f < holdFrames }, 1);
    minY = Math.min(minY, g.duck.y);
    if (g.duck.onGround) break;
  }
  return GROUND - minY;
}

describe('variable jump', () => {
  it('a tap is a short hop: clearly lower than a held jump', () => {
    const tap = apexFor(880, 2);
    const hold = apexFor(880, 30);
    expect(tap).toBeLessThan(hold * 0.7);
    expect(tap).toBeGreaterThan(10); // still a real jump, not a stumble
  });

  it('holding reaches the full height used for clearance', () => {
    expect(apexFor(880, 30)).toBeGreaterThan(85);
  });

  it('a tap falls faster than it rises (not moon gravity)', () => {
    const g = createGame(5);
    g.W = 880;
    g.state = 'run';
    g.nextSpawn = Infinity;
    step(g, { jump: true, dive: false, hold: true }, 1);
    let rise = 0;
    while (g.duck.vy < 0 && rise < 200) { step(g, { jump: false, dive: false, hold: true }, 1); rise++; }
    let fall = 0;
    while (!g.duck.onGround && fall < 200) { step(g, { jump: false, dive: false, hold: false }, 1); fall++; }
    expect(fall).toBeLessThan(rise);
  });
});

// How many different jump timings clear the obstacle at all? A one- or two-frame
// window is not difficulty, it is a coin flip: the player cannot see 33ms of
// slack. Measured from the start of a run, where the world moves slowest and a
// reed therefore lingers under the duck longest.
function timingWindow(W, reedH, startDist = 0) {
  let count = 0;
  for (let jumpAt = 0; jumpAt < 300; jumpAt++) {
    const g = createGame(5);
    g.W = W;
    g.state = 'run';
    g.dist = startDist;
    g.nextSpawn = Infinity;
    g.obstacles = [{ type: 'reed', x: Math.round(W * 0.95), w: 22, h: reedH, root: 20 }];
    let survived = true;
    for (let f = 0; f < 400; f++) {
      step(g, { jump: f === jumpAt, dive: false, hold: f >= jumpAt && f < jumpAt + 30 }, 1);
      if (collide(g) !== 'none') { survived = false; break; }
      if (g.obstacles.length === 0) break;
    }
    if (survived) count++;
  }
  return count;
}

describe('reed clearance', () => {
  it('the reed height constant is a real number (guards the NaN trap)', () => {
    expect(typeof REED_H_MAX).toBe('number');
    expect(REED_H_MAX).toBeGreaterThan(0);
    expect(timingWindow(480, 99)).toBe(0); // sanity: an impossible reed scores zero
  });

  it('the tallest reed has a forgiving timing window on a phone', () => {
    expect(timingWindow(480, REED_H_MAX)).toBeGreaterThanOrEqual(6);
  });

  it('the tallest reed has a forgiving timing window on desktop', () => {
    expect(timingWindow(880, REED_H_MAX)).toBeGreaterThanOrEqual(6);
  });

  it('a tall reed is clearable on desktop (880)', () => {
    expect(anyTimingClears(880, 70).ok).toBe(true);
  });

  // Regression: obstacle movement was scaled by W/880 but the jump was not, so a
  // narrow viewport made tall reeds physically impossible to clear.
  it('a tall reed is clearable on a phone (480)', () => {
    expect(anyTimingClears(480, 70).ok).toBe(true);
  });

  it('the tallest reed is clearable at top speed on a phone', () => {
    for (let jumpAt = 0; jumpAt < 400; jumpAt++) {
      const g = createGame(9);
      g.W = 480;
      g.state = 'run';
      g.dist = SPEED_FULL; // top speed
      g.nextSpawn = Infinity;
      g.obstacles = [{ type: 'reed', x: 456, w: 22, h: 70, root: 20 }];
      let survived = true;
      for (let f = 0; f < 300; f++) {
        const held = f >= jumpAt && f < jumpAt + 30;
        step(g, { jump: f === jumpAt, dive: false, hold: held }, 1);
        if (collide(g) !== 'none') { survived = false; break; }
        if (g.obstacles.length === 0) break;
      }
      if (survived && g.obstacles.length === 0) {
        expect(true).toBe(true);
        return;
      }
    }
    expect.fail('no jump timing clears the tallest reed at top speed on a phone');
  });

  it('the duck still lands (jump terminates) in phone mode', () => {
    const g = createGame(3);
    g.W = 480;
    g.state = 'run';
    g.nextSpawn = Infinity;
    step(g, { jump: true, dive: false, hold: true }, 1);
    for (let f = 0; f < 400; f++) step(g, { jump: false, dive: false, hold: false }, 1);
    expect(g.duck.onGround).toBe(true);
    expect(g.duck.y).toBe(GROUND);
  });

  it('apex height is close to desktop in phone mode', () => {
    const apex = (W) => {
      const g = createGame(3);
      g.W = W;
      g.state = 'run';
      g.nextSpawn = Infinity;
      step(g, { jump: true, dive: false, hold: true }, 1);
      let minY = g.duck.y;
      for (let f = 0; f < 400; f++) {
        step(g, { jump: false, dive: false, hold: f < 30 }, 1);
        minY = Math.min(minY, g.duck.y);
        if (g.duck.onGround) break;
      }
      return GROUND - minY;
    };
    // theoretical apex is vy^2/2g at both widths; discrete sampling of the finer
    // gravity in phone mode costs a couple of px, so compare within 5%.
    const a880 = apex(880);
    expect(Math.abs(apex(480) - a880) / a880).toBeLessThan(0.05);
  });
});
