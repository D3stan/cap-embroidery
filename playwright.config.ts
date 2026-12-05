import { defineConfig, devices } from '@playwright/test';

const gl = { args: ['--use-angle=swiftshader', '--enable-unsafe-swiftshader', '--ignore-gpu-blocklist'] };
const phone = { ...devices['Pixel 7'], viewport: { width: 390, height: 844 }, deviceScaleFactor: 2, isMobile: true, hasTouch: true, launchOptions: gl };
const desktop = { viewport: { width: 1440, height: 900 }, launchOptions: gl };

const port = Number(process.env.E2E_PORT ?? 4317);

export default defineConfig({
  testDir: 'e2e',
  outputDir: 'test-results',
  reporter: process.env.CI ? 'github' : 'list',
  // README=1 (npm run screenshots) is the only run that includes the @readme screenshot spec
  grepInvert: process.env.README ? undefined : /@readme/,
  forbidOnly: !!process.env.CI,
  retries: process.env.CI ? 1 : 0,
  use: { baseURL: `http://localhost:${port}`, trace: 'retain-on-failure', screenshot: 'only-on-failure' },
  projects: [
    { name: 'phone-light', use: { ...phone, colorScheme: 'light' } },
    { name: 'phone-dark', use: { ...phone, colorScheme: 'dark' } },
    { name: 'desktop-light', use: { ...desktop, colorScheme: 'light' } },
    { name: 'desktop-dark', use: { ...desktop, colorScheme: 'dark' } },
    // local-only, WEBKIT=1: iOS keyboard checks (needs `npx playwright install webkit`)
    ...(process.env.WEBKIT ? [{ name: 'webkit-phone', use: { ...devices['iPhone 14'] } }] : []),
  ],
  webServer: {
    command: `DEV_PAGES=1 VITE_DEV_PAGES=1 npm run build && npx vite preview --port ${port} --strictPort`,
    url: `http://localhost:${port}`,
    reuseExistingServer: false,
    timeout: 120_000,
  },
});
