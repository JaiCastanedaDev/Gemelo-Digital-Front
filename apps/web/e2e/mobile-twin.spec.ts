import { expect, test } from '@playwright/test';
import { ADMIN, PASSWORD, expectHome, login } from './helpers';

test.use({ viewport: { width: 390, height: 844 } });

test('a 390 px el 3D dice que está disponible en tablet o escritorio, sin descargar nada ni desbordar', async ({ page }) => {
  const requests: string[] = [];
  page.on('request', (r) => requests.push(new URL(r.url()).pathname));
  await login(page, ADMIN, PASSWORD, '/login?escenario=critico');
  await expectHome(page);
  await page.goto('/gemelo');
  await expect(page.getByText('Disponible en tablet o escritorio')).toBeVisible();
  const overflow = await page.evaluate(() => document.documentElement.scrollWidth - document.documentElement.clientWidth);
  expect(overflow).toBeLessThanOrEqual(0);
  expect(requests.filter((p) => p.startsWith('/models/') || p.startsWith('/3d/'))).toEqual([]);
});
