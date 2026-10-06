import { expect, test, type Page } from '@playwright/test';
import { ADMIN, PASSWORD, expectHome, login } from '../e2e/helpers';

async function collectViolations(page: Page) {
  const violations: string[] = [];
  await page.addInitScript(() => {
    document.addEventListener('securitypolicyviolation', (event) => {
      (window as unknown as { __csp: string[] }).__csp ??= [];
      (window as unknown as { __csp: string[] }).__csp.push(
        `${event.violatedDirective} ${event.blockedURI} ${event.sample}`,
      );
    });
  });
  page.on('console', (message) => {
    if (/Content Security Policy|Content-Security-Policy/i.test(message.text())) violations.push(message.text());
  });
  return async () => [
    ...violations,
    ...(await page.evaluate(() => (window as unknown as { __csp?: string[] }).__csp ?? [])),
  ];
}

test('el build de producción lleva la CSP y la app funciona sin violaciones', async ({ page }) => {
  const read = await collectViolations(page);
  await login(page, ADMIN, PASSWORD, '/login?escenario=critico');
  await expectHome(page);
  const csp = await page.locator('meta[http-equiv="Content-Security-Policy"]').getAttribute('content');
  expect(csp).toContain("script-src 'self' 'wasm-unsafe-eval'");
  expect(csp).not.toContain("'unsafe-inline'");

  // gráficas + worker de reducción
  await page.goto('/sensores?sensor=water-main&rango=7d');
  await expect(page.getByRole('img', { name: /Serie de Medidor acueducto principal/ })).toBeVisible();
  // visor 3D: WASM y workers
  await page.goto('/gemelo');
  await expect(page.locator('[data-twin-state]')).toHaveAttribute('data-twin-state', 'ready', { timeout: 60_000 });
  // evidencia protegida (imagen blob:)
  await page.goto('/mantenimiento?estado=completadas');
  await page
    .getByRole('list', { name: 'Tareas completadas' })
    .getByRole('button', { name: /^Ver evidencia: / })
    .first()
    .click();
  await expect(page.getByRole('dialog', { name: 'Evidencia' })).toBeVisible();
  // descarga del PDF
  await page.goto('/reportes');
  const download = page.waitForEvent('download');
  await page.getByRole('button', { name: 'Generar PDF' }).click();
  expect((await download).suggestedFilename()).toMatch(
    /^salud-estructural_\d{4}-\d{2}-\d{2}_\d{4}-\d{2}-\d{2}\.pdf$/,
  );

  expect(await read()).toEqual([]);
});
