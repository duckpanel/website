import { defineConfig } from 'vite';

export default defineConfig({
  // relative asset URLs: the site is served from a subpath on
  // duckpanel.github.io/website/ and from the root on duckpanel.io
  base: './',
  build: {
    target: 'es2022',
    outDir: 'dist',
    assetsInlineLimit: 0
  }
});
