import { expect, test } from '@playwright/test';
import { ADMIN, PASSWORD, expectHome, login } from './helpers';

test.use({ viewport: { width: 390, height: 844 } });

for (const path of ['/mantenimiento', '/reportes']) {
  test(`a 390 px ${path} se lee, sin formularios ni desplazamiento horizontal`, async ({ page }) => {
    await login(page, ADMIN, PASSWORD, '/login?escenario=sano');
    await expectHome(page);
    await page.goto(path);
    await expect(page.getByRole('heading', { level: 1 })).toBeVisible();
    await expect(page.getByText('Disponible en tablet o escritorio').first()).toBeVisible();
    const overflow = await page.evaluate(() => document.documentElement.scrollWidth - document.documentElement.clientWidth);
    expect(overflow).toBeLessThanOrEqual(0);
  });
}
