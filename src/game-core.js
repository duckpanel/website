// Pure duck-runner rules. No DOM, no canvas — the renderer drives this.

export const GROUND = 330;
export const DUCK_X = 92;
// Variable jump: a tap gets a tight hop, holding sustains lift to the full
// height (apex ~94px in desktop units). Asymmetric gravity keeps the fall
// snappy instead of moon-floaty.
const JUMP_VY = 9.2;          // upward speed magnitude
const GRAVITY_UP_HELD = 0.45; // while rising and held: lift
const GRAVITY_UP_FREE = 0.9;  // while rising after release
const GRAVITY_DOWN = 1.5;     // falling: snappier than the rise
// Difficulty is a pace, not an event. Three stages in metres: the duck starts
// calm, is visibly quicker by 600 m, and only reaches top speed around 2400 m
// (about 45 s of clean running). The old curve hit the ceiling at 676 m / 13 s,
// which read as a cliff rather than a ramp.
export const SPEED_MIN = 5.5;
const SPEED_MID = 8;      // at the knee
export const SPEED_MAX = 12;
export const SPEED_KNEE = 6000;  // 600 m
export const SPEED_FULL = 24000; // 2400 m

// Past SPEED_FULL the duck never stops speeding up: it keeps the acceleration
// it had at that moment (in px/frame per frame, i.e. per unit of time) for
// another five minutes, then holds at SPEED_CAP. Constant acceleration in time
// means v² grows linearly with distance, so the slope is continuous at the join.
const SPEED_LATE_ACCEL = ((SPEED_MAX - SPEED_MID) / (SPEED_FULL - SPEED_KNEE)) * SPEED_MAX; // px/frame²
const LATE_RAMP_FRAMES = 5 * 60 * 60; // 5 minutes at 60 fps
export const SPEED_CAP = SPEED_MAX + SPEED_LATE_ACCEL * LATE_RAMP_FRAMES; // ≈ 60 px/frame

/** Running speed for a given distance travelled, in virtual px. */
export function speedForDistance(dist) {
  if (dist <= SPEED_KNEE) {
    return SPEED_MIN + ((SPEED_MID - SPEED_MIN) * dist) / SPEED_KNEE;
  }
  if (dist >= SPEED_FULL) {
    const v = Math.sqrt(SPEED_MAX * SPEED_MAX + 2 * SPEED_LATE_ACCEL * (dist - SPEED_FULL));
    return Math.min(SPEED_CAP, v);
  }
  return SPEED_MID + ((SPEED_MAX - SPEED_MID) * (dist - SPEED_KNEE)) / (SPEED_FULL - SPEED_KNEE);
}
const REED_H_MIN = 40;
export const REED_H_MAX = 54; // tallest reed a jump must clear (58 leaves a 5-frame window on phones)
const SPAWN_GAP_MIN = 420;
const SPAWN_GAP_RAND = 480;
const HAWK_LANES = [GROUND - 68, GROUND - 90]; // low clips a standing duck's head
const STOMP_WINDOW = 22; // px into the hawk's back that still counts as a stomp
const STOMP_BOUNCE = -9;
const HP_CAP = 3;
// stomping a hawk with hp already full pays out in score instead (metres)
export const FULL_HP_STOMP_BONUS = 100;
const SINK_ACCEL = 0.6;

export const HAWK_DEATHS = [
  'the hawk got lucky.',
  'you fought the sky. the sky won.',
  'air superiority: established.',
  'the hawk read your jump like a memo.',
  'you\u2019ve been scouted. and eaten.',
  'the food chain has opinions.',
  'gravity plus talons. classic.',
  'the hawk filed you under lunch.',
  'you brought a beak to a talon fight.',
  'predator: 1, projectile: 0.',
  'aviation exam failed. retakes available.',
  'the hawk doesn\u2019t even like duck. it\u2019s the principle.',
  'scrolled into a predator.',
  'the hawk has logged your pattern. forever.',
  'you lasted about as long as a demo meeting.',
  'the sky checked your ticket. denied.',
  'Rip Duckpond, we love you and miss you dearly'
];

export const REED_DEATHS = [
  'you fought a plant. the plant won.',
  'the reed is rooted. you were not.',
  'photosynthesis: 1, duck: 0.',
  'it\u2019s a plant. it doesn\u2019t even have eyes.',
  'that reed has been there all week.',
  'rooted in place. unlike your plans.',
  'the pond keeps score.',
  'stationary object, mobile problem.',
  'the reed grew there on purpose.',
  'the reed would like a word with your manager.',
  'obstacle identified: you.',
  'a plant stood its ground. you didn\u2019t.',
  'unmoved by your progress. literally.',
  'that\u2019s a cattail. catta-loss.',
  'the pond keeps no grudges. the reed does.',
  'better 1 ectasy than 12 months of vape',
  'Rip Duckpond, we love you and miss you dearly'
];

export function mulberry32(seed) {
  let a = seed >>> 0;
  return function () {
    a |= 0; a = (a + 0x6d2b79f5) | 0;
    let t = Math.imul(a ^ (a >>> 15), 1 | a);
    t = (t + Math.imul(t ^ (t >>> 7), 61 | t)) ^ t;
    return ((t ^ (t >>> 14)) >>> 0) / 4294967296;
  };
}

/** Score in metres: distance run plus any full-hp stomp bonuses. */
export function scoreOf(state) {
  return Math.floor(state.runDist / 10) + (state.bonus || 0);
}

export function createGame(seed = 1) {
  return {
    duck: { y: GROUND, vy: 0, diving: false, onGround: true },
    obstacles: [],
    dist: 0,          // virtual px — drives parallax + spawning
    runDist: 0,       // virtual px — only advances while actually running
    bonus: 0,         // metres added to the score by full-hp hawk stomps
    speed: SPEED_MIN,
    nextSpawn: 400,
    health: 0,
    state: 'locked',  // locked | ready | run | dead
    killedBy: null,
    deathMsg: null,
    W: 880,           // internal canvas width (480 in phone mode)
    rng: mulberry32(seed)
  };
}

export function spawn(state) {
  const r = state.rng;
  if (r() < 0.4) {
    state.obstacles.push({
      type: 'hawk',
      x: state.W + 40,
      y: HAWK_LANES[r() < 0.5 ? 0 : 1],
      w: 64, h: 32
    });
  } else {
    state.obstacles.push({
      type: 'reed',
      x: state.W + 40,
      w: 14 + r() * 10,
      h: REED_H_MIN + r() * (REED_H_MAX - REED_H_MIN),
      root: 20
    });
  }
  // schedule from the later of the previous spawn point and the current
  // distance, so consecutive spawns can never land closer than SPAWN_GAP_MIN
  state.nextSpawn = Math.max(state.nextSpawn, state.dist) + SPAWN_GAP_MIN + r() * SPAWN_GAP_RAND;
}

function duckBox(state) {
  const d = state.duck;
  if (d.diving) return { x: DUCK_X + 8, y: GROUND + 12, w: 56, h: 14 };
  return { x: DUCK_X + 8, y: d.y - 60, w: 56, h: 60 };
}

function obBox(o) {
  if (o.type === 'hawk') return { x: o.x + 8, y: o.y + 8, w: 40, h: 18 };
  return { x: o.x, y: GROUND - o.h, w: o.w, h: o.h + o.root };
}

function hit(a, b) {
  return a.x < b.x + b.w && a.x + a.w > b.x &&
         a.y < b.y + b.h && a.y + a.h > b.y;
}

export function step(state, input, dt) {
  if (input.dive && state.duck.onGround) state.duck.diving = true;
  else if (!input.dive && state.duck.onGround) state.duck.diving = false;

  if (state.state !== 'run') return;

  // Physics is identical at every viewport width — the duck feels the same on a
  // phone as on a desktop. A narrow screen simply shows less runway (obstacles
  // spawn at W+40), which is a pacing difference, not a weight difference.
  const jumpVy = JUMP_VY;
  const gHeld = GRAVITY_UP_HELD;
  const gFree = GRAVITY_UP_FREE;
  const gDown = GRAVITY_DOWN;

  state.speed = speedForDistance(state.dist);
  state.dist += state.speed * dt;
  state.runDist += state.speed * dt;

  const d = state.duck;
  if (!d.onGround || !d.diving) {
    const rising = d.vy < 0;
    const gravity = rising ? (input.hold ? gHeld : gFree) : gDown;
    d.vy += gravity * dt;
    d.y += d.vy * dt;
    if (d.y >= GROUND) { d.y = GROUND; d.vy = 0; d.onGround = true; }
  } else {
    d.y = GROUND + 26;
  }
  if (d.onGround && !d.diving) d.y = GROUND;

  // jump applied after physics, like the mock's discrete action:
  // vy reads JUMP_VY at the moment the input lands
  if (input.jump && state.state === 'run' && state.duck.onGround) {
    state.duck.vy = -jumpVy;
    state.duck.onGround = false;
    state.duck.diving = false;
  }

  for (const o of state.obstacles) {
    o.x -= state.speed * dt;
    if (o.sinking) {
      o.sinkVy = (o.sinkVy || 2) + SINK_ACCEL * dt;
      o.y += o.sinkVy * dt;
    }
  }
  state.obstacles = state.obstacles.filter(
    (o) => o.x > -80 && !o.gone && !(o.sinking && o.y > GROUND + 30)
  );

  if (state.dist > state.nextSpawn) spawn(state);
}

export function collide(state) {
  if (state.state !== 'run') return 'none';
  const db = duckBox(state);
  const d = state.duck;
  for (const o of state.obstacles) {
    if (o.sinking || o.gone) continue;
    if (!hit(db, obBox(o))) continue;

    if (o.type === 'hawk' && !d.diving && d.vy > 1 && (d.y - (o.y + 8)) < STOMP_WINDOW) {
      // landed on the hawk's back: drag it under, bounce, +1 hp
      // (or +100 m when hp is already full)
      o.sinking = true;
      o.sinkVy = 2;
      d.vy = STOMP_BOUNCE;
      if (state.health >= HP_CAP) {
        state.bonus = (state.bonus || 0) + FULL_HP_STOMP_BONUS;
        return { kind: 'stomp', bonus: FULL_HP_STOMP_BONUS };
      }
      state.health += 1;
      return { kind: 'stomp' };
    }

    if (state.health > 0) {
      state.health -= 1;
      o.gone = true;
      return { kind: 'hit', killer: o.type };
    }

    state.state = 'dead';
    state.killedBy = o.type;
    state.deathMsg = pickDeath(o.type, state.rng);
    return { kind: 'hit', killer: o.type };
  }
  return 'none';
}

export function pickDeath(kind, rng) {
  const arr = kind === 'reed' ? REED_DEATHS : HAWK_DEATHS;
  return arr[Math.floor(rng() * arr.length)];
}
