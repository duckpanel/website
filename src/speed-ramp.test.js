import { describe, it, expect } from 'vitest';
import { createGame, step, speedForDistance, SPEED_MIN, SPEED_MAX, SPEED_KNEE, SPEED_FULL, SPEED_CAP } from './game-core.js';

describe('speedForDistance', () => {
  it('starts at the calmest speed', () => {
    expect(speedForDistance(0)).toBe(SPEED_MIN);
  });

  it('reaches the knee at 600 m', () => {
    expect(speedForDistance(6000)).toBeCloseTo(8, 5);
  });

  it('reaches the top speed at 2400 m', () => {
    expect(speedForDistance(SPEED_FULL)).toBeCloseTo(SPEED_MAX, 5);
  });

  it('keeps accelerating past the old top speed', () => {
    expect(speedForDistance(SPEED_FULL * 2)).toBeGreaterThan(SPEED_MAX);
  });

  it('carries the same slope across the old top speed (no kink)', () => {
    const h = 1;
    const before = (speedForDistance(SPEED_FULL) - speedForDistance(SPEED_FULL - h)) / h;
    const after = (speedForDistance(SPEED_FULL + h) - speedForDistance(SPEED_FULL)) / h;
    expect(after).toBeCloseTo(before, 6);
  });

  it('eventually stops at the hard cap', () => {
    expect(speedForDistance(1e9)).toBe(SPEED_CAP);
  });

  it('never slows down as the run goes on', () => {
    let prev = -Infinity;
    for (let d = 0; d <= SPEED_FULL * 40; d += 250) {
      const s = speedForDistance(d);
      expect(s).toBeGreaterThanOrEqual(prev);
      prev = s;
    }
  });
});

describe('difficulty pacing in a real run', () => {
  it('takes at least 35 seconds to reach top speed', () => {
    const g = createGame(1);
    g.state = 'run';
    g.nextSpawn = Infinity;
    let frames = 0;
    while (g.speed < SPEED_MAX && frames < 20000) {
      step(g, { jump: false, dive: false, hold: false }, 1);
      frames++;
    }
    expect(g.speed).toBeGreaterThanOrEqual(SPEED_MAX);
    expect(frames / 60).toBeGreaterThanOrEqual(35);
  });

  it('is still gentle at 300 m: under 7.5 px per frame', () => {
    const g = createGame(1);
    g.state = 'run';
    g.nextSpawn = Infinity;
    while (g.dist < 3000) step(g, { jump: false, dive: false, hold: false }, 1);
    expect(g.speed).toBeLessThan(7.5);
  });

  it('is still short of top speed after 30 seconds', () => {
    const g = createGame(1);
    g.state = 'run';
    g.nextSpawn = Infinity;
    for (let f = 0; f < 1800; f++) step(g, { jump: false, dive: false, hold: false }, 1);
    expect(g.speed).toBeLessThan(SPEED_MAX);
  });
});

describe('late-game acceleration', () => {
  function framesTo(speed) {
    const g = createGame(1);
    g.state = 'run';
    g.nextSpawn = Infinity;
    let frames = 0;
    while (g.speed < speed && frames < 60 * 60 * 10) {
      step(g, { jump: false, dive: false, hold: false }, 1);
      frames++;
    }
    return frames;
  }

  it('keeps accelerating at a steady rate for 5 minutes after the old top speed', () => {
    const tTop = framesTo(SPEED_MAX);
    const tCap = framesTo(SPEED_CAP);
    expect((tCap - tTop) / 60).toBeGreaterThan(295);
    expect((tCap - tTop) / 60).toBeLessThan(305);
    // steady: the speed gained in the first and last minute match
    const g = createGame(1);
    g.state = 'run';
    g.nextSpawn = Infinity;
    const at = {};
    for (let f = 1; f <= tCap; f++) {
      step(g, { jump: false, dive: false, hold: false }, 1);
      if (f === tTop || f === tTop + 3600 || f === tTop + 14400 || f === tTop + 18000) at[f] = g.speed;
    }
    const first = at[tTop + 3600] - at[tTop];
    const last = at[tTop + 18000] - at[tTop + 14400];
    expect(last).toBeCloseTo(first, 0);
  });
});

describe('constants stay coherent', () => {
  it('keeps the knee before the full-speed distance', () => {
    expect(SPEED_KNEE).toBeLessThan(SPEED_FULL);
  });

  it('puts the hard cap above the old top speed', () => {
    expect(SPEED_CAP).toBeGreaterThan(SPEED_MAX);
  });
});
