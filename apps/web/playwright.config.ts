import { defineConfig, devices } from '@playwright/test';

/** Runs against servers that are already up (BASE_URL), with the seeded local database. */
export default defineConfig({
  testDir: './e2e',
  // Every test books on days of its own, so they can run side by side.
  fullyParallel: true,
  workers: 4,
  use: { baseURL: process.env.BASE_URL ?? 'http://localhost:3000', channel: 'chrome', trace: 'retain-on-failure' },
  projects: [
    { name: 'phone', use: { ...devices['Galaxy S9+'], viewport: { width: 360, height: 740 }, channel: 'chrome' } },
    { name: 'desktop', use: { viewport: { width: 1280, height: 800 }, channel: 'chrome' } },
  ],
});
