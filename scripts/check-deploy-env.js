// Refuse to deploy a build with the funnel switched off.
//
// The ingest key and endpoint are baked in at build time from .env.local (or
// the shell). When they are missing, src/funnel.js quietly becomes a no-op,
// which is right for forks and local dev but meant a day of lost site events
// when a worktree without .env.local was deployed. `npm run deploy` runs this
// first; it reads env exactly the way Vite will for a production build.
import { loadEnv } from 'vite';
import { fileURLToPath } from 'node:url';

export const REQUIRED = ['VITE_DUCKPANEL_KEY', 'VITE_DUCKPANEL_ENDPOINT'];

/** Names of required vars that are unset or blank in `env`. */
export function missingDeployEnv(env) {
  return REQUIRED.filter((name) => !String(env[name] ?? '').trim());
}

if (process.argv[1] === fileURLToPath(import.meta.url)) {
  const missing = missingDeployEnv(loadEnv('production', process.cwd(), 'VITE_'));
  if (missing.length) {
    console.error(
      `deploy aborted: ${missing.join(', ')} not set.\n` +
      'Without them the site ships with funnel events disabled. Add them to\n' +
      '.env.local (copy it from the main checkout) and run npm run deploy again.'
    );
    process.exit(1);
  }
}
