import { defineConfig } from 'vitest/config';

// GitHub Pages serves the site from /fresh-tracks/. Change `base` to '/' if it moves to a custom domain.
export default defineConfig({
  base: '/fresh-tracks/',
  test: {
    include: ['test/unit/**/*.test.ts'],
  },
});
