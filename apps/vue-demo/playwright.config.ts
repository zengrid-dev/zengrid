import { defineConfig } from '@playwright/test';

const baseURL = 'http://127.0.0.1:4327';

export default defineConfig({
  testDir: './e2e',
  timeout: 60_000,
  use: { baseURL, channel: 'chrome' },
  webServer: {
    command: 'pnpm exec vite preview --host 127.0.0.1 --port 4327 --strictPort',
    url: baseURL,
    reuseExistingServer: !process.env.CI,
  },
});
