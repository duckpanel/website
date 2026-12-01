// Feet pose for the duck sprite. In the water the feet are hidden (they would
// hang below the surface); airborne they paddle, alternating like the wings.

const FEET_MS = 120;

/**
 * @param {{onGround: boolean, dead?: boolean, now: number}} s
 * @returns {'hidden' | 'left' | 'right'}
 */
export function feetPose({ onGround, dead, now }) {
  if (onGround || dead) return 'hidden';
  return Math.floor(now / FEET_MS) % 2 === 0 ? 'left' : 'right';
}
