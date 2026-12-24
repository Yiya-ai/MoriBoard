import { defineConfig } from '@playwright/test'
const built = process.env.MORI_BUILT === '1'
const baseURL = built ? 'http://127.0.0.1:7283' : process.env.URL || 'http://127.0.0.1:7281'
export default defineConfig({
  testDir: 'tests',
  testMatch: /\.spec\.ts$/,
  timeout: 45000,
  workers: 1,
  webServer: built
    ? {
        command: 'node serve.mjs',
        env: { MORI_HOST: '127.0.0.1', MORI_PORT: '7283', MORI_DATA_DIR: './test-results-rooms-data', MORI_ROOMS: 'on', MORI_PENS: 'on', MORI_ACCOUNTS: 'on' },
        url: baseURL,
        timeout: 30000,
      }
    : undefined,
  use: {
    baseURL,
    channel: process.env.MORI_BROWSER || (process.platform === 'win32' ? 'msedge' : 'chromium'),
    headless: true,
    screenshot: 'only-on-failure',
    viewport: { width: 1440, height: 900 },
  },
})
