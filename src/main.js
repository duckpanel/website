import { createRenderer } from './renderer.js';
import { positionEmail } from './email-position.js';
import { init as duckpanelInit } from '@duckpanel/web';
import { createFunnel } from './funnel.js';
import { detectControls, controlsFor, shouldShowHowTo } from './controls.js';

const THEME_KEY = 'duckpanel:theme';
const JOINED_KEY = 'duckpanel:joined';
const HOWTO_KEY = 'duckpanel:howto-hidden';
const HOWTO_SEEN_KEY = 'duckpanel:howto-seen';

// URL of the deployed waitlist Worker. Override locally with
//   VITE_WAITLIST_URL=http://localhost:8787/waitlist npx vite
const WAITLIST_URL =
  (import.meta.env && import.meta.env.VITE_WAITLIST_URL) ||
  'https://waitlist.duckpanel.io/waitlist';

const EMAIL_RE = /^[^\s@]+@[^\s@]+\.[^\s@]{2,}$/;

// Conversion funnel only: landing_viewed -> waitlist_joined -> duck_played.
// Unset key/endpoint => the whole thing is a no-op (local dev, forks, CI).
const funnel = createFunnel({
  key: import.meta.env && import.meta.env.VITE_DUCKPANEL_KEY,
  endpoint: import.meta.env && import.meta.env.VITE_DUCKPANEL_ENDPOINT,
  init: duckpanelInit
});
funnel.trackOnce('landing_viewed');

const el = {
  html: document.documentElement,
  term: document.getElementById('term'),
  stage: document.getElementById('stage'),
  canvas: document.getElementById('game'),
  bar: document.querySelector('.term .bar'),
  themecmd: document.getElementById('themecmd'),
  form: document.getElementById('join-form'),
  email: document.getElementById('email'),
  btn: document.getElementById('join-btn'),
  err: document.getElementById('join-err'),
  website: document.getElementById('website'),
  fallback: document.getElementById('fallback'),
  fallbackForm: document.getElementById('fallback-form'),
  fallbackEmail: document.getElementById('fallback-email'),
  fallbackErr: document.getElementById('fallback-err'),
  fallbackWebsite: document.getElementById('fallback-website'),
  fallbackOk: document.getElementById('fallback-ok'),
  live: document.getElementById('live'),
  keysHint: document.getElementById('keys-hint'),
  howto: document.getElementById('howto'),
  howtoRows: document.getElementById('howto-rows'),
  howtoNever: document.getElementById('howto-never'),
  howtoOk: document.getElementById('howto-ok'),
  howtoSub: document.getElementById('howto-sub')
};

// ---------- storage that never throws (private mode, disabled cookies) ----------
function readStore(key) {
  try { return localStorage.getItem(key); } catch { return null; }
}
function writeStore(key, value) {
  try { localStorage.setItem(key, value); } catch { /* non-fatal */ }
}
function readSession(key) {
  try { return sessionStorage.getItem(key); } catch { return null; }
}
function writeSession(key, value) {
  try { sessionStorage.setItem(key, value); } catch { /* non-fatal */ }
}

// ---------- theming ----------
const prefersLight = window.matchMedia
  ? window.matchMedia('(prefers-color-scheme: light)')
  : { matches: false };

let theme = 'dark';
function applyTheme(next) {
  theme = next;
  el.html.classList.toggle('light', next === 'light');
  if (el.themecmd) {
    el.themecmd.textContent = next === 'light' ? '$ theme --dark' : '$ theme --light';
    el.themecmd.setAttribute('aria-label', next === 'light' ? 'Switch to dark theme' : 'Switch to light theme');
  }
}

const storedTheme = readStore(THEME_KEY);
applyTheme(storedTheme === 'light' || storedTheme === 'dark' ? storedTheme : (prefersLight.matches ? 'light' : 'dark'));

el.themecmd?.addEventListener('click', () => {
  const next = theme === 'light' ? 'dark' : 'light';
  writeStore(THEME_KEY, next);
  applyTheme(next);
  renderer?.setTheme(next);
});

if (prefersLight && prefersLight.addEventListener) {
  prefersLight.addEventListener('change', (ev) => {
    // a stored choice is an instruction; the system only wins while unset
    if (readStore(THEME_KEY)) return;
    applyTheme(ev.matches ? 'light' : 'dark');
    renderer?.setTheme(theme);
  });
}

// ---------- email field positioning (DOM over the canvas) ----------
function placeEmail(anchor) {
  if (!anchor) { el.form.hidden = true; return; }
  const layout = renderer?.getLayout();
  const canvas = renderer?.app?.canvas || el.canvas;
  const canvasW = canvas.clientWidth || 1;
  const scale = layout ? canvasW / layout.W : 1;
  // font size first: it changes the field's height, which feeds the offset
  const fontPx = layout ? layout.font : 14;
  const provisional = positionEmail(anchor, scale, canvasW, { fontPx, inputH: 26 });
  el.form.style.fontSize = provisional.fontSize + 'px';
  const inputH = el.form.offsetHeight || 26;
  const pos = positionEmail(anchor, scale, canvasW, { fontPx, inputH });
  el.form.hidden = false;
  el.form.style.left = pos.left + 'px';
  el.form.style.top = pos.top + 'px';
  el.email.style.width = pos.width + 'px';
  syncKeyHint();
}

function syncKeyHint() {
  const narrow = (renderer?.getLayout()?.narrow) ?? window.innerWidth < 640;
  el.keysHint.textContent = narrow
    ? 'tap = jump · hold right = dive under hawks'
    : 'space / tap = jump · ↓ = dive under hawks';
}

// ---------- how to play ----------
const coarse = window.matchMedia ? window.matchMedia('(pointer: coarse)').matches : undefined;
const controlMode = detectControls({
  touchPoints: navigator.maxTouchPoints || 0,
  coarsePointer: coarse
});

function fillHowTo() {
  el.howtoSub.textContent = controlMode === 'touch'
    ? 'one duck, one pond, one thumb.'
    : 'one duck, one pond, one keyboard.';
  el.howtoRows.innerHTML = controlsFor(controlMode)
    .map((row) => `<dt>${row.keys}</dt><dd>${row.action}</dd>`)
    .join('');
}

let howToShown = false;
function maybeShowHowTo() {
  if (howToShown) return;
  howToShown = true;
  const hidden = readStore(HOWTO_KEY) === '1';
  const seenThisSession = readSession(HOWTO_SEEN_KEY) === '1';
  if (!shouldShowHowTo({ hidden, joined: true, seenThisSession })) return;
  writeSession(HOWTO_SEEN_KEY, '1');
  fillHowTo();
  el.howto.hidden = false;
  el.howtoOk.focus();
}

function closeHowTo() {
  if (el.howtoNever.checked) writeStore(HOWTO_KEY, '1');
  el.howto.hidden = true;
}

el.howtoOk?.addEventListener('click', closeHowTo);
el.howto?.addEventListener('keydown', (ev) => {
  if (ev.key === 'Escape' || ev.key === 'Enter') { ev.preventDefault(); closeHowTo(); }
});

// ---------- waitlist submit ----------
function showError(node, msg) {
  node.textContent = msg;
  node.hidden = false;
}
function clearError(node) {
  node.hidden = true;
  node.textContent = '';
}

async function submitEmail(emailValue, errNode, btn) {
  const email = String(emailValue || '').trim();
  if (!email) {
    showError(errNode, 'duckpanel: an email goes there.');
    return false;
  }
  if (!EMAIL_RE.test(email)) {
    showError(errNode, 'duckpanel: that email didn\u2019t parse. try again.');
    return false;
  }
  clearError(errNode);
  const label = btn ? btn.textContent : null;
  if (btn) { btn.disabled = true; btn.textContent = '\u2026'; }
  try {
    const res = await fetch(WAITLIST_URL, {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({ email, website: el.website?.value || el.fallbackWebsite?.value || '' })
    });
    if (res.status === 201 || res.ok) return true;
    if (res.status === 429) {
      showError(errNode, 'duckpanel: one at a time. give it a minute.');
      return false;
    }
    showError(errNode, 'duckpanel: that didn\u2019t take. try again.');
    return false;
  } catch {
    showError(errNode, 'duckpanel: the wire is down. try again in a minute.');
    return false;
  } finally {
    if (btn) { btn.disabled = false; if (label) btn.textContent = label; }
  }
}

// ---------- reduced motion: static page, waitlist still works ----------
const reducedMotion = window.matchMedia
  ? window.matchMedia('(prefers-reduced-motion: reduce)').matches
  : false;

let renderer = null;

// ---------- static fallback (reduced motion, or no usable renderer) ----------
function useStaticPage() {
  el.term.hidden = true;
  el.fallback.hidden = false;
  el.fallbackForm.addEventListener('submit', async (ev) => {
    ev.preventDefault();
    const btn = el.fallbackForm.querySelector('button');
    const ok = await submitEmail(el.fallbackEmail.value, el.fallbackErr, btn);
    if (ok) {
      el.fallbackForm.hidden = true;
      el.fallbackOk.hidden = false;
      writeStore(JOINED_KEY, '1');
      funnel.trackOnce('waitlist_joined');
      el.live.textContent = 'On the list. One email at launch, zero spam.';
    }
  });
}

// ---------- live page ----------
async function startLive() {
  try {
    renderer = await createRenderer({
      mount: el.stage,
      canvas: el.canvas,
      onAnchorChange: placeEmail,
      isInputBlocked: () => !el.howto.hidden,
      onStateChange: (state, meta) => {
        syncKeyHint();
        if (state === 'run') funnel.trackOnce('duck_played');
        if (meta && meta.cause === 'death') funnel.track('died', { score: meta.score });
      }
    });
  } catch (err) {
    console.warn('duckpanel: renderer unavailable, falling back to the static page', err);
    renderer = null;
  }

  if (!renderer) { useStaticPage(); return; }

  renderer.setTheme(theme);

  const ro = new ResizeObserver(() => renderer && renderer.resize());
  ro.observe(el.stage);

  if (readStore(JOINED_KEY) === '1') { renderer.onJoinSuccess(); maybeShowHowTo(); }

  el.form.addEventListener('submit', async (ev) => {
    ev.preventDefault();
    const ok = await submitEmail(el.email.value, el.err, el.btn);
    if (!ok) { el.email.focus(); return; }
    writeStore(JOINED_KEY, '1');
    funnel.trackOnce('waitlist_joined');
    clearError(el.err);
    el.email.value = '';
    renderer.onJoinSuccess();
    maybeShowHowTo();
    el.live.textContent = 'On the list. One email at launch, zero spam. Press space or tap to play.';
  });
}

if (reducedMotion) {
  useStaticPage();
} else {
  await startLive();
}

syncKeyHint();
window.addEventListener('resize', syncKeyHint);
