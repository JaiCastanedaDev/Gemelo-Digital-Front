import AxeBuilder from '@axe-core/playwright';
import { expect, test } from '@playwright/test';
import { ADMIN, PASSWORD, expectHome, login } from './helpers';

test('descargar el PDF de salud estructural', async ({ page }) => {
  await login(page, ADMIN, PASSWORD, '/login?escenario=sano');
  await expectHome(page);
  await page.goto('/reportes');
  await expect(page.getByRole('radio', { name: 'Últimos 30 días' })).toBeChecked();
  const download = page.waitForEvent('download');
  await page.getByRole('button', { name: 'Generar PDF' }).click();
  const file = await download;
  expect(file.suggestedFilename()).toMatch(/^salud-estructural_\d{4}-\d{2}-\d{2}_\d{4}-\d{2}-\d{2}\.pdf$/);
  await expect(page.getByRole('region', { name: 'Salud estructural' }).getByRole('status')).toContainText('Reporte descargado');
  await expect(page.getByRole('region', { name: 'Consumo mensual' })).toContainText('Próximamente');
  const results = await new AxeBuilder({ page }).withTags(['wcag2a', 'wcag2aa', 'wcag21a', 'wcag21aa']).analyze();
  expect(results.violations).toEqual([]);
});
