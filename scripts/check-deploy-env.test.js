import { describe, it, expect } from 'vitest';
import { missingDeployEnv } from './check-deploy-env.js';

describe('missingDeployEnv', () => {
  it('passes when both funnel vars are set', () => {
    expect(missingDeployEnv({
      VITE_DUCKPANEL_KEY: 'dpk_x',
      VITE_DUCKPANEL_ENDPOINT: 'https://ingest.example'
    })).toEqual([]);
  });

  it('reports every missing var', () => {
    expect(missingDeployEnv({})).toEqual(['VITE_DUCKPANEL_KEY', 'VITE_DUCKPANEL_ENDPOINT']);
  });

  it('treats blank values as missing', () => {
    expect(missingDeployEnv({ VITE_DUCKPANEL_KEY: '  ', VITE_DUCKPANEL_ENDPOINT: 'https://x' }))
      .toEqual(['VITE_DUCKPANEL_KEY']);
  });
});
