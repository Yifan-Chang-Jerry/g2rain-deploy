import { defineConfig } from '@playwright/test'

export default defineConfig({
  testDir: './test',
  testMatch: '**/*.spec.ts',
  timeout: 35000,
  expect: { timeout: 7000 },
  workers: 2,
  use: {
    baseURL: 'http://127.0.0.1:4186',
    viewport: { width: 1440, height: 900 },
    locale: 'zh-CN',
    launchOptions: { executablePath: process.env.CHROMIUM_PATH },
    acceptDownloads: true,
    actionTimeout: 7000,
  },
  webServer: {
    command: 'npm run preview -- --host 127.0.0.1 --port 4186 --strictPort',
    url: 'http://127.0.0.1:4186',
    reuseExistingServer: false,
  },
})
