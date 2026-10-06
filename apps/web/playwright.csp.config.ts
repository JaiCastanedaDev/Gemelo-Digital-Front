import { defineConfig, devices } from '@playwright/test';

/** Corre contra el build de producción (con mocks) para probar la CSP real. */
export default defineConfig({
  testDir: './e2e-csp',
  reporter: process.env.CI ? [['github'], ['html', { open: 'never', outputFolder: 'playwright-report-csp' }]] : 'list',
  use: { baseURL: 'http://localhost:4173', locale: 'es-CO', timezoneId: 'America/Bogota' },
  projects: [{ name: 'escritorio', use: { ...devices['Desktop Chrome'], viewport: { width: 1440, height: 900 } } }],
  webServer: {
    command: 'pnpm build:e2e && pnpm preview:e2e',
    url: 'http://localhost:4173',
    reuseExistingServer: !process.env.CI,
    timeout: 180_000,
  },
});
