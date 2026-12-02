// The obituary is the longest text the canvas draws, and it is centred, so an
// unwrapped line runs off both edges. These are the measurements it wraps to.

const MARGIN = 48; // breathing room from the canvas edge, in renderer units

/**
 * @param {{W: number, narrow: boolean}} layout
 * @returns {{fontSize: number, wrapWidth: number}}
 */
export function deathLayout({ W, narrow }) {
  return {
    fontSize: narrow ? 16 : 22,
    wrapWidth: Math.max(120, W - MARGIN)
  };
}
