import { describe, it, expect } from 'vitest';
import {
  createGame, step, spawn, collide, pickDeath, mulberry32, scoreOf,
  HAWK_DEATHS, REED_DEATHS, FULL_HP_STOMP_BONUS
} from './game-core.js';

const G = 330; // GROUND

function baseGame() {
  const g = createGame(42);
  g.state = 'run';
  return g;
}

describe('collisions', () => {
  it('diving into a reed is a hit (reed box is rooted below the waterline)', () => {
    const g = baseGame();
    g.obstacles = [{ type: 'reed', x: 100, w: 20, h: 60, root: 20 }];
    g.duck = { y: G, vy: 0, diving: true, onGround: false };
    const r = collide(g);
    expect(r).toEqual({ kind: 'hit', killer: 'reed' });
  });

  it('a standing duck hit by a low-lane hawk is a hit', () => {
    const g = baseGame();
    g.obstacles = [{ type: 'hawk', x: 100, y: G - 68, w: 64, h: 32 }];
    g.duck = { y: G, vy: 0, diving: false, onGround: true };
    const r = collide(g);
    expect(r).toEqual({ kind: 'hit', killer: 'hawk' });
  });

  it('landing on a hawk from above is a stomp: +1 hp, hawk sinks, duck bounces', () => {
    const g = baseGame();
    g.health = 0;
    g.obstacles = [{ type: 'hawk', x: 100, y: G - 68, w: 64, h: 32 }];
    g.duck = { y: G - 68 + 8 + 10, vy: 3, diving: false, onGround: false };
    const r = collide(g);
    expect(r).toEqual({ kind: 'stomp' });
    expect(g.health).toBe(1);
    expect(g.obstacles[0].sinking).toBe(true);
    expect(g.duck.vy).toBe(-9);
  });

  it('stomping a hawk below full hp gives hp, not bonus points', () => {
    const g = baseGame();
    g.health = 2;
    g.obstacles = [{ type: 'hawk', x: 100, y: G - 68, w: 64, h: 32 }];
    g.duck = { y: G - 68 + 8 + 10, vy: 3, diving: false, onGround: false };
    const r = collide(g);
    expect(r).toEqual({ kind: 'stomp' });
    expect(g.health).toBe(3);
    expect(g.bonus).toBe(0);
  });

  it('stomping a hawk at full hp awards +100 to the score instead', () => {
    const g = baseGame();
    g.health = 3;
    g.runDist = 5000; // 500 m
    g.obstacles = [{ type: 'hawk', x: 100, y: G - 68, w: 64, h: 32 }];
    g.duck = { y: G - 68 + 8 + 10, vy: 3, diving: false, onGround: false };
    const r = collide(g);
    expect(FULL_HP_STOMP_BONUS).toBe(100);
    expect(r).toEqual({ kind: 'stomp', bonus: 100 });
    expect(g.health).toBe(3);
    expect(g.obstacles[0].sinking).toBe(true);
    expect(scoreOf(g)).toBe(600);
  });

  it('full-hp bonuses stack', () => {
    const g = baseGame();
    g.health = 3;
    for (let i = 0; i < 2; i++) {
      g.obstacles = [{ type: 'hawk', x: 100, y: G - 68, w: 64, h: 32 }];
      g.duck = { y: G - 68 + 8 + 10, vy: 3, diving: false, onGround: false };
      collide(g);
    }
    expect(scoreOf(g)).toBe(200);
  });

  it('a hit with hp in the bank burns hp instead of dying', () => {
    const g = baseGame();
    g.health = 1;
    g.obstacles = [{ type: 'reed', x: 100, w: 20, h: 60, root: 20 }];
    g.duck = { y: G, vy: 0, diving: false, onGround: true };
    collide(g);
    expect(g.health).toBe(0);
    expect(g.obstacles[0].gone).toBe(true);
    expect(g.state).toBe('run');
  });

  it('a hit with no hp kills: state dead, killedBy set', () => {
    const g = baseGame();
    g.health = 0;
    g.obstacles = [{ type: 'reed', x: 100, w: 20, h: 60, root: 20 }];
    g.duck = { y: G, vy: 0, diving: false, onGround: true };
    const r = collide(g);
    expect(r).toEqual({ kind: 'hit', killer: 'reed' });
    expect(g.state).toBe('dead');
    expect(g.killedBy).toBe('reed');
  });
});

describe('step', () => {
  it('runDist is frozen after death', () => {
    const g = baseGame();
    g.health = 0;
    g.obstacles = [{ type: 'reed', x: 100, w: 20, h: 60, root: 20 }];
    g.duck = { y: G, vy: 0, diving: false, onGround: true };
    collide(g);
    const before = g.runDist;
    step(g, { jump: false, dive: false }, 16);
    expect(g.runDist).toBe(before);
  });

  it('locked, ready and dead states do not advance runDist', () => {
    for (const s of ['locked', 'ready', 'dead']) {
      const g = createGame(1);
      g.state = s;
      const before = g.runDist;
      step(g, { jump: false, dive: false }, 16);
      expect(g.runDist).toBe(before);
    }
  });

  it('jump input makes an grounded duck leave the ground', () => {
    const g = baseGame();
    g.duck = { y: G, vy: 0, diving: false, onGround: true };
    step(g, { jump: true, dive: false, hold: true }, 1);
    expect(g.duck.vy).toBeLessThan(0);
    expect(g.duck.vy).toBeCloseTo(-9.2, 5); // upward magnitude, full jump
    expect(g.duck.onGround).toBe(false);
  });

  it('a sinking hawk sinks below GROUND+30 and is removed within 50 steps', () => {
    const g = baseGame();
    g.obstacles = [{ type: 'hawk', x: 100, y: G - 68, w: 64, h: 32, sinking: true, sinkVy: 2 }];
    for (let i = 0; i < 50; i++) step(g, { jump: false, dive: false }, 1);
    expect(g.obstacles.length).toBe(0);
  });
});

describe('spawn', () => {
  it('consecutive spawn gaps are at least 420 virtual px (deterministic rng)', () => {
    const g = createGame(0);
    spawn(g); // seed nextSpawn from a real spawn first
    const gaps = [];
    for (let i = 0; i < 20; i++) {
      const prev = g.nextSpawn;
      spawn(g);
      gaps.push(g.nextSpawn - prev);
    }
    expect(Math.min(...gaps)).toBeGreaterThanOrEqual(420);
  });

  it('reeds are rooted: hitbox extends 20px below the waterline', () => {
    const g = createGame(3);
    g.rng = () => 0.5; // >= 0.4 => reed
    spawn(g);
    expect(g.obstacles[0].type).toBe('reed');
    expect(g.obstacles[0].root).toBe(20);
  });

  it('hawks fly one of two lanes', () => {
    const g = createGame(3);
    g.rng = () => 0; // < 0.4 => hawk
    spawn(g);
    expect(g.obstacles[0].type).toBe('hawk');
    expect([G - 68, G - 90]).toContain(g.obstacles[0].y);
  });
});

describe('death lines', () => {
  it('pickDeath returns a member of the requested pool', () => {
    const rng = mulberry32(7);
    for (let i = 0; i < 20; i++) {
      expect(REED_DEATHS).toContain(pickDeath('reed', rng));
      expect(HAWK_DEATHS).toContain(pickDeath('hawk', rng));
    }
  });

  it('the Rip Duckpond eulogy is in both pools', () => {
    expect(HAWK_DEATHS).toContain('Rip Duckpond, we love you and miss you dearly');
    expect(REED_DEATHS).toContain('Rip Duckpond, we love you and miss you dearly');
  });
});
