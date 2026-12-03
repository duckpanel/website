// Pixi v8 renderer for the terminal-takeover duck runner.
// Pure drawing + dialogue typing + input plumbing. All rules live in game-core.js.

import { Application, Container, Graphics, Text } from 'pixi.js';
import { GROUND, DUCK_X, createGame, step, collide, scoreOf } from './game-core.js';
import { eachDialogueText } from './dialogue-texts.js';
import { wingPose } from './duck-wings.js';
import { feetPose } from './duck-feet.js';
import { deathLayout } from './death-layout.js';
import { recordScore, readBest, writeBest } from './best-score.js';

const GAME_H = 400;
const U = 4;

export const DARK = {
  sky: '#0d0f0c', waterSurf: '#152312', waterDeep: '#0a1208', groundLine: '#2c3a22',
  ripple: '#3f6a34', glint: '#7fc95e',
  body: '#7fc95e', wing: '#5c7052', feet: '#5c7052', bill: '#e8d06a', eye: '#0d0f0c',
  reedStalk: '#3f6a34', reedTop: '#8a5a2b',
  hawk: '#4e7a3e', hawkWing: '#39542c',
  score: '#7fc95e', dead: '#7fc95e', hint: '#5c7052',
  sun: '#e8a83a', moon: '#d8dce8'
};

export const LIGHT = {
  sky: '#f6f2e6', waterSurf: '#e7e0cd', waterDeep: '#d8cfae', groundLine: '#b9b39a',
  ripple: '#5a7a4a', glint: '#3f6a34',
  body: '#3f6a34', wing: '#5a7a4a', feet: '#8a5a2b', bill: '#8a5a2b', eye: '#f6f2e6',
  reedStalk: '#5a6b3a', reedTop: '#8a5a2b',
  hawk: '#4a4a3a', hawkWing: '#6a6a52',
  score: '#3d3a30', dead: '#3d3a30', hint: '#9a927b',
  sun: '#e8a83a', moon: '#7d6f52'
};

const SCRIPT = [
  { kind: 'cmd', text: 'whoarethey' },
  { kind: 'out', text: 'one engineer and a duck. the duck is everything.' },
  { kind: 'out', text: 'we\u2019re building something that answers to you.' },
  { kind: 'out', text: 'without bankrupting you.' },
  { kind: 'cmd', text: 'tellmemore' },
  { kind: 'out', text: 'not just yet, only the duck is public facing.' },
  { kind: 'cmd', text: 'join --waitlist', input: true }
];

// index of the command that takes the email — never hardcode it: adding a line
// of dialogue shifts every row below it
const JOIN_INDEX = SCRIPT.findIndex((s) => s.input === true);

const POST_TEXT = 'run duck --while-you-wait';
const OK_TEXT = '\u2713 almost. check your inbox to confirm, then play.';
const FONT = 'ui-monospace, "SF Mono", Menlo, monospace';

// ---------- colour helpers ----------
const hexToRgb = (h) => [
  parseInt(h.slice(1, 3), 16), parseInt(h.slice(3, 5), 16), parseInt(h.slice(5, 7), 16)
];
const toNum = (c) => (Math.round(c[0]) << 16) | (Math.round(c[1]) << 8) | Math.round(c[2]);
const lerpRgb = (a, b, t) => [a[0] + (b[0] - a[0]) * t, a[1] + (b[1] - a[1]) * t, a[2] + (b[2] - a[2]) * t];

export async function createRenderer({ mount, canvas, onAnchorChange, onStateChange, isInputBlocked }) {
  // C1: render into the markup's canvas (keeps its aria-label); Pixi would
  // otherwise create a second canvas and leave this one as a blank band.
  const targetCanvas = canvas || mount.querySelector('canvas');
  // decide from the viewport: mount.clientWidth is 0 before first layout paint
  const initialNarrow = window.innerWidth - 32 < 640;
  const layout = {
    W: initialNarrow ? 480 : 880,
    DIALOG_H: initialNarrow ? 310 : 270,
    lineY0: initialNarrow ? 30 : 34,
    lineDy: initialNarrow ? 25 : 26,
    font: initialNarrow ? 15 : 14,
    deathFs: initialNarrow ? 17 : 22,
    narrow: initialNarrow,
    baseDialog: initialNarrow ? 310 : 270
  };

  const app = new Application();
  await app.init({
    canvas: targetCanvas,
    width: layout.W,
    height: layout.DIALOG_H + GAME_H,
    resolution: Math.min(2, window.devicePixelRatio || 1),
    autoDensity: true,
    antialias: false,
    backgroundAlpha: 1,
    backgroundColor: 0x0d0f0c
  });

  // C2: autoDensity writes inline pixel sizes that outrank our stylesheet, so
  // re-assert CSS sizing here. fitScreen() picks the CSS width: the container's
  // width, unless that would make the terminal taller than the window.
  app.canvas.style.display = 'block';

  const MAX_TERM_W = 920;
  function fitScreen() {
    const cssH = layout.DIALOG_H + GAME_H;
    const aspect = layout.W / cssH;
    // visualViewport tracks the mobile URL bar / keyboard; innerHeight lags it
    const viewH = window.visualViewport?.height || window.innerHeight;
    const availH = Math.max(300, viewH - 126);
    const term = mount.parentElement;
    // measure the viewport, never the term — the term's width is what we set
    const byWidth = window.innerWidth - 32;
    const cssW = Math.round(Math.min(byWidth, availH * aspect, MAX_TERM_W));
    // Pixi's autoDensity owns these inline sizes; we take them back.
    app.canvas.style.width = cssW + 'px';
    app.canvas.style.height = 'auto';
    if (term) term.style.maxWidth = cssW + 'px';
  }

  const world = new Graphics();
  const dialogue = new Container();
  const status = new Container();
  const hud = new Container();
  app.stage.addChild(world, dialogue, status, hud);

  // ---------- state ----------
  const game = createGame(Math.floor(Math.random() * 1e9));
  game.state = 'locked';
  game.W = layout.W;

  // jump = one-frame edge, hold = jump still held (long jump), dive/ptrDive = duck
  const input = { jump: false, hold: false, dive: false, ptrDive: false };
  const typing = { li: 0, ci: 0, acc: 0, next: 50, hold: 0 };
  const post = { on: false, ci: 0, acc: 0, next: 45, done: false };
  let joined = false;
  let best = readBest();
  let newBest = false;
  let emailShown = false;
  let layoutDirty = true;
  let appliedDialogH = 0;
  let textDirty = true;
  let lineRows = [];
  let lineSegs = [];

  let theme = 'dark';
  const paletteKeys = Object.keys(DARK);
  const cur = {};
  for (const k of paletteKeys) cur[k] = hexToRgb(DARK[k]);
  let curLight = 0;

  let statusTexts = { ok: null, post: null, hint: null };
  let overlay = { death: null, again: null };
  let hudTexts = { score: null, hp: null, best: null, bonus: null };
  let bonusUntil = 0; // ticker time until which the '+100m' popup shows
  let dialogueTexts = [];

  const col = (name) => toNum(cur[name]);

  function makeText(str, size, colorNum) {
    return new Text({
      text: str,
      style: {
        fontFamily: FONT,
        fontWeight: '700',
        fontSize: size,
        fill: colorNum,
        lineHeight: Math.round(size * 1.3)
      }
    });
  }
  function measure(str, size) {
    const probe = makeText(str, size || layout.font, 0xffffff);
    const w = probe.width;
    probe.destroy();
    return w;
  }

  // ---------- dialogue layout ----------
  function computeLayout() {
    lineSegs = [];
    lineRows = [];
    let total = 0;
    const maxW = layout.W - 56;
    for (const s of SCRIPT) {
      let segs;
      if (s.kind === 'cmd') {
        segs = [s.text];
      } else {
        const preW = measure('duckpanel: ');
        const words = s.text.split(' ');
        segs = [];
        let c = '';
        let first = true;
        for (const w of words) {
          const test = c ? c + ' ' + w : w;
          const limit = first ? maxW - preW : maxW;
          if (measure(test) > limit && c) { segs.push(c); c = w; first = false; }
          else c = test;
        }
        if (c) segs.push(c);
      }
      lineSegs.push(segs);
      lineRows.push({ start: total, count: segs.length });
      total += segs.length;
    }
    return total;
  }

  function buildDialogue() {
    eachDialogueText(dialogueTexts, (t) => { dialogue.removeChild(t); t.destroy(); });
    dialogueTexts = [];
    const totalRows = computeLayout();

    for (let i = 0; i < SCRIPT.length; i++) {
      const s = SCRIPT[i];
      const y = layout.lineY0 + lineRows[i].start * layout.lineDy;
      if (s.kind === 'cmd') {
        const prompt = makeText('$', layout.font, col('bill'));
        prompt.position.set(24, y);
        const cmd = makeText('', layout.font, col('dead'));
        cmd.position.set(40, y);
        dialogue.addChild(prompt, cmd);
        dialogueTexts.push({ kind: 'cmd', prompt, cmd, index: i });
      } else {
        const pre = makeText('duckpanel:', layout.font, col('body'));
        pre.position.set(40, y);
        dialogue.addChild(pre);
        const segs = [];
        for (let k = 0; k < lineSegs[i].length; k++) {
          const t = makeText('', layout.font, col('dead'));
          t.position.set(k === 0 ? 40 + measure('duckpanel: ') : 40, y + k * layout.lineDy);
          dialogue.addChild(t);
          segs.push(t);
        }
        dialogueTexts.push({ kind: 'out', pre, segs, index: i });
      }
    }

    // status lines below the exchange
    for (const k of Object.keys(statusTexts)) {
      const t = statusTexts[k];
      if (t) { status.removeChild(t); t.destroy(); statusTexts[k] = null; }
    }
    const statusY = layout.lineY0 + totalRows * layout.lineDy;
    statusTexts.ok = makeText(OK_TEXT, layout.font, col('body'));
    statusTexts.ok.position.set(40, statusY);
    statusTexts.post = makeText('', layout.font, col('dead'));
    statusTexts.post.position.set(40, statusY + layout.lineDy);
    statusTexts.hint = makeText(
      layout.narrow ? '> tap to start your run' : '> press space / click to start your run',
      layout.narrow ? 15 : 15,
      col('hint')
    );
    statusTexts.hint.position.set(40, statusY + layout.lineDy * 2);
    status.addChild(statusTexts.ok, statusTexts.post, statusTexts.hint);

    // wrapped dialogue (phone mode) can need more rows than the base height
    const needed = layout.lineY0 + (totalRows + 3) * layout.lineDy + 8;
    if (needed > layout.DIALOG_H) {
      layout.DIALOG_H = needed;
      app.renderer.resize(layout.W, layout.DIALOG_H + GAME_H);
    }
    fitScreen();

    layoutDirty = false;
    textDirty = true;
    appliedDialogH = layout.DIALOG_H;
    positionHud();
  }

  function updateTexts() {
    const last = joined ? SCRIPT.length : Math.min(typing.li, SCRIPT.length - 1);
    for (const item of dialogueTexts) {
      const i = item.index;
      const isCurrent = i === last && !joined;
      const visible = joined || i < last || isCurrent;
      if (item.kind === 'cmd') {
        item.prompt.visible = visible;
        item.cmd.visible = visible;
        if (!visible) continue;
        if (joined || i < last || emailShown) item.cmd.text = SCRIPT[i].text;
        else item.cmd.text = SCRIPT[i].text.slice(0, typing.ci);
      } else {
        item.pre.visible = visible;
        for (const t of item.segs) t.visible = visible;
        if (!visible) continue;
        for (let k = 0; k < item.segs.length; k++) item.segs[k].text = lineSegs[i][k];
      }
    }

    // ok + post + hint
    statusTexts.ok.visible = joined;
    statusTexts.post.visible = joined && post.ci > 0;
    if (joined) {
      statusTexts.post.text = POST_TEXT.slice(0, Math.min(post.ci, POST_TEXT.length));
    }
    const showHint = joined && post.done && game.state === 'ready';
    statusTexts.hint.visible = showHint;
  }

  function recolorTexts() {
    eachDialogueText(dialogueTexts, (t) => { t.style.fill = col('dead'); });
    for (const item of dialogueTexts) {
      if (item.kind === 'cmd') item.prompt.style.fill = col('bill');
      else item.pre.style.fill = col('body');
    }
    if (statusTexts.ok) statusTexts.ok.style.fill = col('body');
    if (statusTexts.post) statusTexts.post.style.fill = col('dead');
    if (statusTexts.hint) statusTexts.hint.style.fill = col('hint');
  }

  // ---------- HUD ----------
  function positionHud() {
    if (!hudTexts.score) return;
    hudTexts.score.position.set(layout.W - 20, layout.DIALOG_H + 16);
    hudTexts.hp.position.set(layout.W - 20, layout.DIALOG_H + 40);
    hudTexts.best.position.set(layout.W - 20, layout.DIALOG_H + 62);
    hudTexts.bonus.position.set(layout.W - 20 - hudTexts.score.width - 10, layout.DIALOG_H + 18);
  }
  function rebuildHud() {
    for (const t of Object.values(hudTexts)) {
      if (t) { hud.removeChild(t); t.destroy(); }
    }
    hudTexts.score = makeText('00000m', 16, col('score'));
    hudTexts.score.anchor.set(1, 0);
    hudTexts.hp = makeText('', 14, col('score'));
    hudTexts.hp.anchor.set(1, 0);
    hudTexts.best = makeText('', 12, col('hint'));
    hudTexts.best.anchor.set(1, 0);
    hudTexts.bonus = makeText('', 14, col('score'));
    hudTexts.bonus.anchor.set(1, 0);
    hudTexts.bonus.visible = false;
    hud.addChild(hudTexts.score, hudTexts.hp, hudTexts.best, hudTexts.bonus);
    positionHud();
  }

  // ---------- email anchor ----------
  function emitAnchor() {
    if (!onAnchorChange) return;
    if (!emailShown || joined) { onAnchorChange(null); return; }
    if (JOIN_INDEX < 0 || !lineRows[JOIN_INDEX]) { onAnchorChange(null); return; }
    const row = lineRows[JOIN_INDEX];
    if (layout.narrow) {
      const y = layout.lineY0 + (row.start + row.count) * layout.lineDy;
      onAnchorChange({ x: 12, y, fullWidth: true });
    } else {
      const x = 40 + measure('join --waitlist ');
      const y = layout.lineY0 + row.start * layout.lineDy;
      onAnchorChange({ x, y, fullWidth: false });
    }
  }

  // ---------- input ----------
  function resetRun() {
    game.obstacles = [];
    game.dist = 0;
    game.runDist = 0;
    game.bonus = 0;
    bonusUntil = 0;
    game.speed = 5.5;
    game.nextSpawn = 400;
    game.health = 0;
    game.killedBy = null;
    game.deathMsg = null;
    game.duck = { y: GROUND, vy: 0, diving: false, onGround: true };
    game.state = 'run';
    input.jump = false;
    input.dive = false;
    input.ptrDive = false;
    input.hold = false;
    newBest = false;
    textDirty = true;
  }

  function press() {
    if (isInputBlocked && isInputBlocked()) return; // a dialog is up
    if (game.state === 'locked') return;
    if (game.state === 'ready') {
      game.state = 'run';
      textDirty = true;
      onStateChange?.(game.state);
      return;
    }
    if (game.state === 'dead') {
      resetRun();
      onStateChange?.(game.state);
      return;
    }
    if (game.duck.onGround) input.jump = true;
  }

  app.canvas.addEventListener('pointerdown', (ev) => {
    if (isInputBlocked && isInputBlocked()) return;
    if (game.state === 'locked') return;
    const rect = app.canvas.getBoundingClientRect();
    const x = ((ev.clientX - rect.left) / rect.width) * layout.W;
    if (game.state === 'run' && x > layout.W * 0.62) {
      input.ptrDive = true;
      return;
    }
    input.hold = true;
    press();
  });
  const endPointerDive = () => { input.ptrDive = false; input.hold = false; };
  // long-press on mobile would otherwise open the context menu / callout
  app.canvas.addEventListener('contextmenu', (ev) => ev.preventDefault());
  app.canvas.addEventListener('pointerup', endPointerDive);
  app.canvas.addEventListener('pointercancel', endPointerDive);
  app.canvas.addEventListener('pointerleave', endPointerDive);

  window.addEventListener('keydown', (ev) => {
    const t = ev.target;
    if (t && (t.tagName === 'INPUT' || t.tagName === 'TEXTAREA')) return;
    if (isInputBlocked && isInputBlocked()) return; // a dialog owns the keys
    if (ev.code === 'Space' || ev.code === 'ArrowUp') {
      ev.preventDefault();
      if (!ev.repeat) input.hold = true;
      press();
    }
    else if (ev.code === 'ArrowDown') { ev.preventDefault(); input.dive = true; }
  });
  window.addEventListener('blur', () => { input.hold = false; input.dive = false; });
  window.addEventListener('keyup', (ev) => {
    if (ev.code === 'ArrowDown') input.dive = false;
    if (ev.code === 'Space' || ev.code === 'ArrowUp') input.hold = false;
  });

  // ---------- drawing ----------
  function drawScene(now) {
    const g = world;
    g.clear();
    const gy = layout.DIALOG_H;

    // dialogue region
    g.rect(0, 0, layout.W, layout.DIALOG_H).fill(col('sky'));
    drawCelestial(g, gy);

    // game region sky
    g.rect(0, gy, layout.W, GROUND).fill(col('sky'));

    // water bands
    const bands = 6;
    for (let i = 0; i < bands; i++) {
      const t = i / (bands - 1);
      const c = lerpRgb(cur.waterSurf, cur.waterDeep, t);
      g.rect(0, gy + GROUND + (i * (GAME_H - GROUND)) / bands,
        layout.W, (GAME_H - GROUND) / bands + 1).fill(toNum(c));
    }
    g.rect(0, gy + GROUND, layout.W, 3).fill(col('groundLine'));

    // ripple layers
    const waves = [
      { y: 14, amp: 3, len: 46, sp: 1.4, lw: 2 },
      { y: 34, amp: 4, len: 62, sp: 1.0, lw: 1.5 },
      { y: 56, amp: 5, len: 80, sp: 0.7, lw: 1.5 }
    ];
    for (const wv of waves) {
      const phase = game.dist * wv.sp;
      for (let x = -wv.len; x <= layout.W + wv.len; x += 8) {
        const y = gy + GROUND + wv.y + Math.sin((x + phase) / (wv.len / 2)) * wv.amp;
        g.rect(x, y, 8, wv.lw).fill(col('ripple'));
      }
    }
    const goff = (game.dist * 1.2) % 60;
    for (let x = -60; x < layout.W + 60; x += 60) {
      g.rect(x - goff + 12, gy + GROUND + 8, 6, 2).fill({ color: col('glint'), alpha: 0.5 });
      g.rect(x - goff + 34, gy + GROUND + 10, 4, 2).fill({ color: col('glint'), alpha: 0.5 });
    }

    // obstacles + duck, all offset by the game region top
    for (const o of game.obstacles) {
      if (o.type === 'reed') drawReed(g, o, gy);
      else drawHawk(g, o, now, gy);
    }
    drawDuck(g, gy, now);

    // scanlines in dark mode
    if (curLight < 0.98) {
      const a = 0.18 * (1 - curLight);
      for (let y = 0; y < layout.DIALOG_H + GAME_H; y += 4) {
        g.rect(0, y, layout.W, 2).fill({ color: 0x000000, alpha: a });
      }
    }
  }

  function drawCelestial(g, gy) {
    if (layout.narrow) return;
    const cx = layout.W - 116;
    const cy = 104;
    const r0 = 86;
    if (curLight < 0.98) {
      const a = 1 - curLight;
      g.circle(cx, cy, r0).fill({ color: col('moon'), alpha: a });
      g.circle(cx + 32, cy - 26, 72).fill({ color: col('sky'), alpha: a });
    }
    if (curLight > 0.02) {
      const a = curLight;
      g.circle(cx, cy, r0 - 8).fill({ color: col('sun'), alpha: a });
      for (let i = 0; i < 8; i++) {
        const ang = (i * Math.PI) / 4;
        g.rect(cx + Math.cos(ang) * (r0 + 20) - 3, cy + Math.sin(ang) * (r0 + 20) - 3, 7, 7)
          .fill({ color: col('sun'), alpha: a });
      }
    }
  }

  function drawDuck(g, gy, now) {
    const d = game.duck;
    const sleeping = game.state === 'locked';
    const dead = game.state === 'dead'; // freezes wing and feet animation
    const ox = DUCK_X;
    // body rows occupy 7..12 (28..52px); offset by 52 so the body's underside
    // meets the waterline when the duck floats, instead of hovering above it
    const oy = gy + d.y - 52;
    const b = (gx, blockY, gw, gh, c, a) =>
      g.rect(ox + gx * U, oy + blockY * U, gw * U, gh * U).fill(a === undefined ? c : { color: c, alpha: a });

    if (d.diving) {
      g.rect(ox + 12, gy + GROUND + 10, 56, 12).fill({ color: col('body'), alpha: 0.5 });
      return;
    }

    // feet paddle while airborne; in the water they are hidden, since they
    // would hang below the surface
    const feet = feetPose({ onGround: d.onGround, dead, now });
    // both feet stay on one row and swap ends: the kick reads as horizontal
    // paddling rather than the duck tucking its legs up and down
    if (feet === 'left') {
      b(3, 13, 4, 2, col('feet'));   // extended foot, kicked back
      b(9, 13, 3, 1, col('feet'));   // relaxed foot, forward
    } else if (feet === 'right') {
      b(8, 13, 4, 2, col('feet'));   // extended foot, kicked forward
      b(3, 13, 3, 1, col('feet'));   // relaxed foot, back
    }
    b(0, 8, 2, 2, col('body'));
    b(2, 7, 15, 1, col('body'));
    b(1, 8, 16, 1, col('body'));
    b(0, 9, 16, 1, col('body'));
    b(1, 10, 15, 1, col('body'));
    b(2, 11, 12, 1, col('body'));
    b(3, 12, 11, 1, col('body'));
    // wing: a held (long) jump flaps; taps and the descent keep it folded
    const pose = wingPose({ onGround: d.onGround, hold: input.hold, vy: d.vy, now, dead });
    if (pose === 'up') {
      // reach x=11 so the wing meets the neck at x=12 — a narrower wing
      // leaves a gap in the duck's back that reads as a hole in the sprite
      b(4, 5, 8, 2, col('wing'));       // raised over the back
      b(7, 3, 4, 2, col('wing'));       // upper wing, angled up
    } else if (pose === 'down') {
      b(4, 10, 6, 2, col('wing'));      // swept below
      b(2, 11, 3, 1, col('wing'));      // wingtip trailing back
    } else {
      b(4, 8, 6, 3, col('wing'));       // folded
    }
    b(12, 5, 4, 2, col('body'));
    b(11, 0, 6, 5, col('body'));
    b(17, 1, 2, 2, col('bill'));
    if (sleeping) b(13, 2, 3, 1, col('eye'));
    else b(14, 1, 1, 1, col('eye'));
  }

  function drawHawk(g, o, now, gy) {
    const ox = o.x;
    const oy = gy + o.y + (o.sinking ? 0 : Math.sin(now / 300 + o.x / 90) * 4);
    const alpha = o.y > GROUND - 24 ? 0.55 : 1;
    const b = (gx, blockY, gw, gh, c) =>
      g.rect(ox + gx * U, oy + blockY * U, gw * U, gh * U).fill({ color: c, alpha });
    const frame = Math.floor(now / 160) % 2;
    b(12, 4, 3, 3, col('hawkWing'));
    b(3, 3, 10, 4, col('hawk'));
    b(0, 2, 4, 4, col('hawk'));
    b(0, 5, 2, 1, col('bill'));
    b(1, 3, 1, 1, col('eye'));
    if (frame === 0) { b(4, 0, 8, 2, col('hawkWing')); b(5, 2, 6, 1, col('hawkWing')); }
    else { b(4, 7, 8, 2, col('hawkWing')); b(5, 6, 6, 1, col('hawkWing')); }
  }

  function drawReed(g, o, gy) {
    const x = Math.round(o.x);
    const groundY = gy + GROUND;
    g.rect(x + 4, groundY - o.h + 24, 6, o.h - 24).fill(col('reedStalk'));
    g.rect(x, groundY - o.h, 14, 22).fill(col('reedTop'));
    g.rect(x + 10, groundY - Math.round(o.h * 0.5), 14, 4).fill(col('reedStalk'));
    g.rect(x + 4, groundY, 6, o.root).fill({ color: col('reedStalk'), alpha: 0.5 });
  }

  function drawOverlay(now) {
    const dead = game.state === 'dead';
    if (!dead) {
      if (overlay.death) { app.stage.removeChild(overlay.death); overlay.death.destroy(); overlay.death = null; }
      if (overlay.again) { app.stage.removeChild(overlay.again); overlay.again.destroy(); overlay.again = null; }
      if (overlay.best) { app.stage.removeChild(overlay.best); overlay.best.destroy(); overlay.best = null; }
      return;
    }
    const midY = layout.DIALOG_H + (GROUND - 64) / 2;
    if (!overlay.death) {
      const box = deathLayout({ W: layout.W, narrow: layout.narrow });
      const centred = (text, size, color, wrap) => {
        const t = makeText(text, size, color);
        t.style.wordWrap = true;
        t.style.wordWrapWidth = wrap;
        t.style.breakWords = true;
        t.style.align = 'center';
        t.anchor.set(0.5, 0.5);
        return t;
      };
      overlay.death = centred(game.deathMsg || '', box.fontSize, col('dead'), box.wrapWidth);
      overlay.death.position.set(layout.W / 2, midY);
      overlay.again = centred(
        layout.narrow ? 'tap to run again' : 'press space / click to run again',
        13, col('hint'), box.wrapWidth
      );
      overlay.again.position.set(layout.W / 2, midY + 34);
      overlay.best = centred('', 13, col('dead'), box.wrapWidth);
      overlay.best.position.set(layout.W / 2, midY + 58);
      app.stage.addChild(overlay.death, overlay.again, overlay.best);
    }
    overlay.death.style.fill = col('dead');
    // the message may wrap to two or three lines, so the lines under it follow
    // its rendered height instead of a fixed offset
    overlay.again.position.y = overlay.death.y + overlay.death.height / 2 + 16;
    overlay.again.style.fill = col('hint');
    overlay.best.position.y = overlay.again.y + 24;
    overlay.best.text = newBest ? '\u2605 new best: ' + best + 'm' : '';
    overlay.best.visible = newBest;
    overlay.best.style.fill = col('dead');
  }

  // ---------- frames ----------
  function updateTyping(dtMs) {
    if (joined) {
      if (!post.on || post.done) return;
      post.acc += dtMs;
      while (post.acc >= post.next && post.ci <= POST_TEXT.length) {
        post.acc -= post.next;
        post.ci++;
        post.next = 42 + Math.random() * 46;
      }
      if (post.ci > POST_TEXT.length) post.done = true;
      textDirty = true;
      return;
    }
    if (emailShown) return;
    const s = SCRIPT[typing.li];
    if (!s) { showEmail(); return; }
    if (s.kind === 'out') {
      typing.hold += dtMs;
      if (typing.hold > 340) { typing.li++; typing.hold = 0; buildDialogue(); }
      return;
    }
    typing.acc += dtMs;
    while (typing.acc >= typing.next && typing.ci <= s.text.length) {
      typing.acc -= typing.next;
      typing.ci++;
      typing.next = 42 + Math.random() * 46;
      textDirty = true;
    }
    if (typing.ci > s.text.length) {
      typing.hold += dtMs;
      if (typing.hold > (s.input ? 240 : 380)) {
        if (s.input) showEmail();
        else {
          typing.li++;
          typing.hold = 0;
          typing.ci = 0;
          typing.acc = 0;
          typing.next = 50;
          buildDialogue();
        }
      }
    }
  }

  function showEmail() {
    if (emailShown) return;
    emailShown = true;
    textDirty = true;
    emitAnchor();
    onStateChange?.(game.state, { emailShown: true });
  }

  app.ticker.add((ticker) => {
    const dt = Math.min(2.4, ticker.deltaMS / 16.7);
    const now = ticker.lastTime;

    const target = theme === 'light' ? LIGHT : DARK;
    for (const k of paletteKeys) cur[k] = lerpRgb(cur[k], hexToRgb(target[k]), 0.14);
    curLight += ((theme === 'light' ? 1 : 0) - curLight) * 0.14;

    updateTyping(dt * 16.7);

    const jump = input.jump;
    input.jump = false;
    step(game, { jump, dive: input.dive || input.ptrDive, hold: input.hold }, dt);
    if (game.state === 'run') {
      const r = collide(game);
      if (r !== 'none') {
        if (r.bonus) {
          hudTexts.bonus.text = '+' + r.bonus + 'm';
          bonusUntil = now + 1200;
        }
        let meta;
        if (game.state === 'dead') {
          const score = scoreOf(game);
          const rec = recordScore(best, score);
          best = rec.best;
          newBest = rec.isNewBest;
          if (newBest) writeBest(best);
          // `cause` marks this as a death: resize and other calls also report
          // the current state, and must not re-report the same death
          meta = { cause: 'death', score };
        }
        textDirty = true;
        onStateChange?.(game.state, meta);
      }
    }

    drawScene(now);
    if (layoutDirty) buildDialogue();
    if (textDirty) {
      updateTexts();
      recolorTexts();
      textDirty = false;
    }

    hudTexts.score.text = String(scoreOf(game)).padStart(5, '0') + 'm';
    hudTexts.score.style.fill = col('score');
    if (now < bonusUntil) {
      const left = (bonusUntil - now) / 1200; // 1 → 0
      hudTexts.bonus.visible = true;
      hudTexts.bonus.alpha = Math.min(1, left * 2);
      hudTexts.bonus.position.set(
        layout.W - 20 - hudTexts.score.width - 10,
        layout.DIALOG_H + 18 - (1 - left) * 8
      );
      hudTexts.bonus.style.fill = col('score');
    } else {
      hudTexts.bonus.visible = false;
    }
    if (game.health > 0) {
      hudTexts.hp.visible = true;
      hudTexts.hp.text = 'hp ' + '\u25AE'.repeat(game.health);
      hudTexts.hp.style.fill = col('score');
    } else {
      hudTexts.hp.visible = false;
    }
    hudTexts.best.visible = best > 0;
    hudTexts.best.text = 'best ' + String(best).padStart(5, '0') + 'm';
    hudTexts.best.style.fill = col('hint');

    drawOverlay(now);
  });

  // ---------- API ----------
  function setTheme(next) { theme = next; }

  function onJoinSuccess() {
    joined = true;
    post.on = true;
    post.ci = 0;
    post.done = false;
    game.state = 'ready';
    emailShown = false;
    emitAnchor();
    buildDialogue();
    onStateChange?.(game.state);
  }

  function resize() {
    const narrow = window.innerWidth - 32 < 640;
    const newW = narrow ? 480 : 880;
    // height-only change (rotation, URL bar): just refit the canvas
    if (newW === layout.W && layout.DIALOG_H === appliedDialogH) { fitScreen(); return; }
    const k = newW / layout.W;
    for (const o of game.obstacles) o.x *= k;
    layout.W = newW;
    layout.baseDialog = narrow ? 310 : 270;
    layout.DIALOG_H = layout.baseDialog;
    layout.narrow = narrow;
    layout.lineY0 = narrow ? 30 : 34;
    layout.lineDy = narrow ? 25 : 26;
    layout.font = narrow ? 15 : 14;
    layout.deathFs = narrow ? 17 : 22;
    game.W = newW;
    app.renderer.resize(newW, layout.DIALOG_H + GAME_H);
    buildDialogue();
    fitScreen();
    if (overlay.death) {
      app.stage.removeChild(overlay.death); overlay.death.destroy(); overlay.death = null;
      if (overlay.again) { app.stage.removeChild(overlay.again); overlay.again.destroy(); overlay.again = null; }
      if (overlay.best) { app.stage.removeChild(overlay.best); overlay.best.destroy(); overlay.best = null; }
    }
    emitAnchor();
    onStateChange?.(game.state);
  }

  computeLayout();
  rebuildHud();
  buildDialogue();

  return { app, game, setTheme, onJoinSuccess, resize, getLayout: () => layout };
}
