import { expect, test, type Page } from '@playwright/test';
import { buildCsp } from '../src/app/csp';
import { ADMIN, PASSWORD, expectHome, login } from '../e2e/helpers';

const CSP_MESSAGE = /Content Security Policy|Content-Security-Policy/i;

/**
 * Recoge las violaciones de CSP de todas las fuentes posibles:
 * - el evento `securitypolicyviolation` de cada documento, enviado a Node al instante (sobrevive a las navegaciones);
 * - los avisos de la consola de la página (Chrome registra ahí las violaciones);
 * - la consola de los workers, donde un worker bloqueado deja su aviso y el script de página no lo ve.
 */
async function collectViolations(page: Page) {
  const violations: string[] = [];
  await page.exposeBinding('__gdReportCsp', (_source, report: string) => {
    violations.push(`evento: ${report}`);
  });
  await page.addInitScript(() => {
    document.addEventListener('securitypolicyviolation', (event) => {
      const report = `${event.violatedDirective} ${event.blockedURI} ${event.sample}`;
      void (window as unknown as { __gdReportCsp: (report: string) => Promise<void> }).__gdReportCsp(report);
    });
  });
  page.on('console', (message) => {
    if (CSP_MESSAGE.test(message.text())) violations.push(`consola: ${message.text()}`);
  });
  page.on('worker', (worker) => {
    worker.on('console', (message) => {
      if (CSP_MESSAGE.test(message.text())) violations.push(`worker: ${message.text()}`);
    });
  });
  return () => [...violations];
}

test('el build de producción lleva la CSP y la app funciona sin violaciones', async ({ page }) => {
  const read = await collectViolations(page);
  await login(page, ADMIN, PASSWORD, '/login?escenario=critico');
  await expectHome(page);
  const csp = await page.locator('meta[http-equiv="Content-Security-Policy"]').getAttribute('content');
  // La política completa del build e2e (sin API ni tiempo real externos) es exactamente la que genera buildCsp.
  expect(csp).toBe(buildCsp({}));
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

  expect(read()).toEqual([]);
});

test('el colector no está ciego: una violación provocada se detecta (en el evento y en la consola)', async ({ page }) => {
  const read = await collectViolations(page);
  await login(page, ADMIN, PASSWORD, '/login?escenario=sano');
  await expectHome(page);
  expect(read()).toEqual([]);
  await page.evaluate(() => fetch('https://sonda-csp.invalid/x').catch(() => undefined));
  await expect.poll(() => read().filter((v) => v.startsWith('evento:') && /connect-src/.test(v))).not.toEqual([]);
  await expect.poll(() => read().filter((v) => v.startsWith('consola:'))).not.toEqual([]);
});
