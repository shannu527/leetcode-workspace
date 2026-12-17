import { defineConfig, devices } from '@playwright/test'
export default defineConfig({
  testDir: 'tests', testMatch: '**/*.spec.ts', fullyParallel: true, workers: 2,
  reporter: process.env.GITHUB_ACTIONS ? [['list'], ['github']] : 'list',
  use: {
    ...devices['Desktop Chrome'], baseURL: process.env.PLAYWRIGHT_TEST_BASE_URL ?? 'http://localhost:5173/leetcode-workspace/',
    launchOptions: { executablePath: process.env.PLAYWRIGHT_CHROMIUM_EXECUTABLE },
    trace: 'retain-on-failure',
  },
  webServer: [{
    command: 'npm run dev -- --bypass-lock', url: 'http://localhost:5173/leetcode-workspace/',
    env: { VITE_GOOGLE_CLIENT_ID: 'playwright-mock.apps.googleusercontent.com' },
  }, {
    command: 'npm run preview -- --port 4173 --bypass-lock', url: 'http://localhost:4173/leetcode-workspace/',
  }],
})
