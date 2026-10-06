import { expect, test } from '@playwright/test';
import { ADMIN, PASSWORD, expectHome, login, waitForAppData } from './helpers';

test('el visor 3D carga el modelo de ejemplo y queda listo sin salir de localhost', async ({ page }) => {
  const external: string[] = [];
  page.on('request', (request) => {
    const url = new URL(request.url());
    if (url.protocol.startsWith('http') && url.hostname !== 'localhost') external.push(request.url());
  });
  await login(page, ADMIN, PASSWORD, '/login?escenario=critico');
  await expectHome(page);
  await waitForAppData(page);
  await page.goto('/gemelo');
  const viewport = page.locator('[data-twin-state]');
  await expect(viewport).toHaveAttribute('data-twin-state', 'ready', { timeout: 60_000 });
  await expect(page.getByRole('heading', { name: 'Gemelo 3D', level: 1 })).toBeVisible();
  await expect(viewport.locator('canvas')).toHaveCount(1);
  await expect(viewport).toHaveAttribute('data-located-sensors', '22');
  expect(external, 'ninguna petición sale de localhost (nada de unpkg)').toEqual([]);
});
