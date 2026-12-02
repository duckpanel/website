import { describe, it, expect } from 'vitest';
import { createGame, step, speedForDistance, SPEED_MIN, SPEED_MAX, SPEED_KNEE, SPEED_FULL } from './game-core.js';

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

  it('never exceeds the top speed', () => {
    expect(speedForDistance(1e9)).toBe(SPEED_MAX);
  });

  it('never slows down as the run goes on', () => {
    let prev = -Infinity;
    for (let d = 0; d <= SPEED_FULL * 1.2; d += 250) {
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
    expect(g.speed).toBe(SPEED_MAX);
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

describe('constants stay coherent', () => {
  it('keeps the knee before the full-speed distance', () => {
    expect(SPEED_KNEE).toBeLessThan(SPEED_FULL);
  });
});
