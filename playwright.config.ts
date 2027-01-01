import { defineConfig, devices } from '@playwright/test';

const PORT = 3123;
const chrome = { launchOptions: { executablePath: process.env.CHROME, args: ['--use-gl=swiftshader', '--enable-unsafe-swiftshader'] } };
export default defineConfig({
  testDir: './tests/e2e',
  workers: 1,
  timeout: 90_000,
  reporter: process.env.CI ? [['list'], ['github']] : 'list',
  use: { baseURL: `http://localhost:${PORT}`, screenshot: 'only-on-failure', permissions: ['geolocation'], geolocation: { latitude: 23.766, longitude: 90.429 } },
  projects: [
    { name: 'phone', use: { ...devices['Pixel 7'], ...chrome } },
    { name: 'computer', use: { ...devices['Desktop Chrome'], ...chrome } },
    { name: 'iphone', use: { ...devices['iPhone 14'] } }, // Safari's engine: npx playwright install webkit
  ],
  webServer: {
    command: 'rm -rf .next/e2e-data && node scripts/seed.ts && npx next start -p 3123',
    url: `http://localhost:${PORT}/login`,
    env: { DATA_DIR: '.next/e2e-data', DEMO: '1', MAPS: 'off', ADMIN_PASSWORD: 'adminpass1', PORT: String(PORT) },
  },
});
