// Local best score. No server, no tracking — one number in localStorage.

export const BEST_KEY = 'duckpanel:best';

/**
 * @param {number} previousBest
 * @param {number} score
 * @returns {{best: number, isNewBest: boolean}}
 */
export function recordScore(previousBest, score) {
  return score > previousBest
    ? { best: score, isNewBest: true }
    : { best: previousBest, isNewBest: false };
}

function store(s) {
  if (s) return s;
  try {
    return typeof localStorage !== 'undefined' ? localStorage : null;
  } catch {
    return null; // access itself can throw in locked-down browsers
  }
}

/** @returns {number} */
export function readBest(s) {
  const storage = store(s);
  if (!storage) return 0;
  try {
    const raw = storage.getItem(BEST_KEY);
    const n = Number(raw);
    return Number.isFinite(n) && n > 0 ? Math.floor(n) : 0;
  } catch {
    return 0;
  }
}

export function writeBest(score, s) {
  const storage = store(s);
  if (!storage) return;
  try {
    storage.setItem(BEST_KEY, String(Math.floor(score)));
  } catch {
    /* quota or private mode: the run simply isn't remembered */
  }
}
