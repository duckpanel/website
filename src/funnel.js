// The three conversion events this page sends, and nothing else.
// Counted from the page: landing_viewed -> waitlist_joined -> duck_played.
//
// Deliberately thin: no props, no identify(), no clicks, no scrolls, no play
// sessions. Conversion is joins / views and plays / joins; more granular data
// only adds noise.
//
// The SDK is injected so this module stays testable and so a build without an
// ingest key simply does nothing.

/**
 * @param {{key?: string, endpoint?: string, init?: Function}} options
 * @returns {{enabled: boolean, track(name: string, props?: object): void,
 *            trackOnce(name: string, props?: object): boolean}}
 */
export function createFunnel({ key, endpoint, init } = {}) {
  const noop = {
    enabled: false,
    track() {},
    trackOnce() { return false; }
  };

  if (!key || !endpoint || typeof init !== 'function') return noop;

  let client;
  try {
    client = init({ key, endpoint });
  } catch {
    return noop; // an adblocker or a locked-down browser must not break the page
  }

  const fired = new Set();
  const send = (name, props) => {
    try {
      client.track(name, props);
    } catch {
      /* telemetry is never allowed to break the page */
    }
  };

  return {
    enabled: true,
    track(name, props) {
      send(name, props);
    },
    trackOnce(name, props) {
      if (fired.has(name)) return false;
      fired.add(name);
      send(name, props);
      return true;
    }
  };
}
