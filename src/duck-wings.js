// Wing pose for the duck sprite. A held jump is the long one, so it gets a
// visible flap; a tap and the descent stay folded.

const FLAP_MS = 90;

/**
 * @param {{onGround: boolean, hold: boolean, vy: number, now: number, dead?: boolean}} s
 * @returns {'neutral' | 'up' | 'down'}
 */
export function wingPose({ onGround, hold, vy, now, dead }) {
  if (dead || onGround || !hold || vy >= 0) return 'neutral';
  return Math.floor(now / FLAP_MS) % 2 === 0 ? 'up' : 'down';
}
