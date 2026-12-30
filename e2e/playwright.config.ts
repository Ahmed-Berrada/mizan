import { defineConfig } from '@playwright/test';

/** Journeys through the exported web app, each on its own server with an empty vault. */
export default defineConfig({
  testDir: '.',
  globalSetup: './global-setup.ts',
  fullyParallel: true,
  workers: 4,
  timeout: 90_000,
  // Generous: the machine may be busy, and a passing step never waits for it.
  expect: { timeout: 20_000 },
  reporter: 'list',
  outputDir: 'test-results',
  use: {
    viewport: { width: 412, height: 900 },
    locale: 'en-GB',
    timezoneId: 'Europe/Paris',
    // The web app's offline copy would answer in place of the server.
    serviceWorkers: 'block',
    screenshot: 'only-on-failure',
    // A made-up microphone that beeps, so dictation records something without any device.
    permissions: ['microphone'],
    launchOptions: { args: ['--use-fake-device-for-media-stream', '--use-fake-ui-for-media-stream'] },
  },
});
