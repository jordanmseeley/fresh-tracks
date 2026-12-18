import { defineConfig, devices } from '@playwright/test';

// Golden-seed screenshots. Baselines are generated on Linux (CI and the builder's
// runner), so don't commit baselines made on a Mac: they won't match.
export default defineConfig({
  testDir: 'test/visual',
  snapshotPathTemplate: '{testDir}/baselines/{arg}-{projectName}{ext}',
  fullyParallel: true,
  reporter: [['list']],
  expect: {
    toHaveScreenshot: { maxDiffPixelRatio: 0.001, animations: 'disabled' },
  },
  use: {
    baseURL: 'http://localhost:4173/fresh-tracks/',
  },
  projects: [
    { name: 'phone', use: { ...devices['iPhone 13'], browserName: 'chromium' } },
    { name: 'desktop', use: { viewport: { width: 1280, height: 800 }, deviceScaleFactor: 1 } },
  ],
  webServer: {
    command: 'npm run build && npm run preview',
    url: 'http://localhost:4173/fresh-tracks/',
    reuseExistingServer: !process.env.CI,
    timeout: 120_000,
  },
});
