// How-to-play: which controls to describe, and whether to show the panel at all.

/**
 * The pointer type decides: a phone has a coarse pointer, a desktop (including a
 * touchscreen laptop, which still has a keyboard) has a fine one. Touch points
 * are only a fallback for browsers that do not answer the pointer query.
 */
export function detectControls({ touchPoints = 0, coarsePointer } = {}) {
  if (coarsePointer === true) return 'touch';
  if (coarsePointer === false) return 'keyboard';
  return touchPoints > 0 ? 'touch' : 'keyboard';
}

const ROWS = {
  keyboard: [
    { keys: 'space', action: 'jump' },
    { keys: 'hold space', action: 'long jump' },
    { keys: '↓', action: 'dive under hawks' },
    { keys: 'space', action: 'run again' }
  ],
  touch: [
    { keys: 'tap', action: 'jump' },
    { keys: 'hold', action: 'long jump' },
    { keys: 'hold the right side', action: 'dive under hawks' },
    { keys: 'tap', action: 'run again' }
  ]
};

export function controlsFor(mode) {
  return ROWS[mode === 'touch' ? 'touch' : 'keyboard'];
}

/**
 * The panel appears when the game is first playable in a session, unless the
 * player ticked "don't show again" (which is permanent). Without the session
 * check it would reappear on every reload, which reads as nagging.
 */
export function shouldShowHowTo({ hidden = false, joined = false, seenThisSession = false } = {}) {
  return joined && !hidden && !seenThisSession;
}
