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
    { keys: 'land on a hawk', action: '+1 health, up to 3' }
  ],
  touch: [
    { keys: 'tap', action: 'jump' },
    { keys: 'hold', action: 'long jump' },
    { keys: 'hold the right side', action: 'dive under hawks' },
    { keys: 'land on a hawk', action: '+1 health, up to 3' }
  ]
};

export function controlsFor(mode) {
  return ROWS[mode === 'touch' ? 'touch' : 'keyboard'];
}

/**
 * Shown on every load once the game is playable, until the player ticks
 * "don't show again". No session memory: refreshing brings it back.
 */
export function shouldShowHowTo({ hidden = false, joined = false } = {}) {
  return joined && !hidden;
}
