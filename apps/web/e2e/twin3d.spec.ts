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

test('aislar piso, filtrar por categoría y enfocar un sensor desde la URL', async ({ page }) => {
  await login(page, ADMIN, PASSWORD, '/login?escenario=critico');
  await expectHome(page);
  await page.goto('/gemelo');
  const viewport = page.locator('[data-twin-state]');
  await expect(viewport).toHaveAttribute('data-twin-state', 'ready', { timeout: 60_000 });

  await page.getByRole('group', { name: 'Piso' }).getByRole('button', { name: 'Piso 1' }).click();
  await expect(page).toHaveURL(/piso=piso-1/);
  await expect(viewport).toHaveAttribute('data-storey', 'piso-1');

  await page.getByLabel('Categoría').selectOption('comfort');
  await expect(viewport).toHaveAttribute('data-hidden-sensors', '17');

  await page.goto('/gemelo?sensor=acc-t1-sotano');
  await expect(page.locator('[data-twin-state]')).toHaveAttribute('data-twin-state', 'ready', { timeout: 60_000 });
  await expect(page.locator('[data-twin-state]')).toHaveAttribute('data-focused-sensor', 'acc-t1-sotano');
  await expect(page.getByRole('complementary', { name: 'Detalle del sensor' })).toContainText('Acelerómetro Sótano Torre 1');
});
