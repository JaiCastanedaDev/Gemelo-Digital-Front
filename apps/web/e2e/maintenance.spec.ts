import AxeBuilder from '@axe-core/playwright';
import { expect, test, type Page } from '@playwright/test';
import { ADMIN, PASSWORD, RESIDENTE, expectHome, login } from './helpers';

const WCAG = ['wcag2a', 'wcag2aa', 'wcag21a', 'wcag21aa'];
const PNG = Buffer.from('iVBORw0KGgoAAAANSUhEUgAAAAEAAAABCAYAAAAfFcSJAAAADUlEQVR42mP8z8BQDwAEhQGAhKmMIQAAAABJRU5ErkJggg==', 'base64');
const FILE = { name: 'foto.png', mimeType: 'image/png', buffer: PNG };

/** `document.activeElement` queda dentro del diálogo (no se perdió hacia <body>). */
async function focusInsideDialog(page: Page): Promise<boolean> {
  return page.evaluate(() => document.activeElement?.closest('[role="dialog"]') != null);
}

async function openMaintenance(page: Page, scenario = 'sano') {
  await login(page, ADMIN, PASSWORD, `/login?escenario=${scenario}`);
  await expectHome(page);
  await page.getByRole('navigation', { name: 'Secciones' }).getByRole('link', { name: 'Mantenimiento' }).click();
  await expect(page.getByRole('tab', { name: 'Pendientes (3)' })).toBeVisible();
}

test('crear una tarea, completarla con evidencia y ver la evidencia', async ({ page }) => {
  await openMaintenance(page);

  await page.getByRole('button', { name: 'Nueva tarea' }).click();
  const create = page.getByRole('dialog', { name: 'Nueva tarea de mantenimiento' });
  await create.getByLabel('Descripción').fill('Revisar bomba de presión');
  await create.getByRole('button', { name: 'Crear tarea' }).click();
  await expect(page.getByRole('tab', { name: 'Pendientes (4)' })).toBeVisible();

  await page.getByRole('button', { name: 'Completar: Revisar bomba de presión' }).click();
  const complete = page.getByRole('dialog', { name: 'Completar tarea' });
  await complete.getByLabel(/^Evidencia/).setInputFiles(FILE);
  await expect(complete.getByRole('img', { name: 'Vista previa de foto.png' })).toBeVisible();
  await complete.getByRole('button', { name: 'Completar tarea' }).click();
  await expect(page.getByText('Tarea completada.')).toBeVisible();

  await page.getByRole('tab', { name: 'Completadas (3)' }).click();
  await expect(page).toHaveURL(/estado=completadas/);
  await page.getByRole('button', { name: 'Ver evidencia: Revisar bomba de presión' }).click();
  const evidence = page.getByRole('dialog', { name: 'Evidencia' });
  await expect(evidence.getByRole('img')).toBeVisible();
  expect(await evidence.getByRole('img').getAttribute('src')).toMatch(/^blob:/);
  const results = await new AxeBuilder({ page }).withTags(WCAG).analyze();
  expect(results.violations).toEqual([]);
});

test('un archivo de más de 5 MB se rechaza antes de subir', async ({ page }) => {
  await login(page, ADMIN, PASSWORD, '/login?escenario=sano');
  await expectHome(page);
  await page.goto('/mantenimiento');
  await page.getByRole('button', { name: /^Completar: / }).first().click();
  const dialog = page.getByRole('dialog', { name: 'Completar tarea' });
  await dialog.getByLabel(/^Evidencia/).setInputFiles({ name: 'grande.png', mimeType: 'image/png', buffer: Buffer.alloc(5 * 1024 * 1024 + 1) });
  await expect(dialog.getByRole('alert')).toContainText('El archivo supera 5 MB.');
  await expect(dialog.getByRole('button', { name: 'Completar tarea' })).toBeDisabled();
});

test('un fallo del servidor al subir conserva el archivo, muestra el error y deja el foco en el diálogo', async ({ page }) => {
  await openMaintenance(page);
  await page.getByRole('button', { name: /^Completar: / }).first().click();
  const dialog = page.getByRole('dialog', { name: 'Completar tarea' });
  await dialog.getByLabel(/^Evidencia/).setInputFiles(FILE);
  await expect(dialog.getByRole('img', { name: 'Vista previa de foto.png' })).toBeVisible();

  await page.evaluate(() => window.__gdMocks?.failNextUpload());
  await dialog.getByRole('button', { name: 'Completar tarea' }).click();
  await expect(dialog.getByRole('alert')).toBeVisible();
  // El archivo se conserva para reintentar y el botón vuelve a estar habilitado con el foco dentro del diálogo.
  await expect(dialog.getByRole('img', { name: 'Vista previa de foto.png' })).toBeVisible();
  await expect(dialog.getByRole('button', { name: 'Completar tarea' })).toBeEnabled();
  await expect.poll(() => focusInsideDialog(page)).toBe(true);
  await expect(page.getByRole('tab', { name: 'Pendientes (3)' })).toBeVisible();

  // Reintentar funciona con el mismo archivo.
  await dialog.getByRole('button', { name: 'Completar tarea' }).click();
  await expect(page.getByText('Tarea completada.')).toBeVisible();
  await expect(page.getByRole('tab', { name: 'Pendientes (2)' })).toBeVisible();
});

test('durante la subida el foco no sale del diálogo y "Cancelar subida" aborta la petición en vuelo', async ({ page }) => {
  await openMaintenance(page);
  await page.getByRole('button', { name: /^Completar: / }).first().click();
  const dialog = page.getByRole('dialog', { name: 'Completar tarea' });
  await dialog.getByLabel(/^Evidencia/).setInputFiles(FILE);

  // MSW responde desde el service worker, así que ni page.route ni context.route ven POST .../complete.
  // Se desvía ese POST (solo en esta prueba) a una ruta que MSW no maneja y que Playwright mantiene sin responder:
  // la subida queda realmente en vuelo (XMLHttpRequest, progreso y cancelación reales) hasta que se cancela.
  let release: () => void = () => undefined;
  const gate = new Promise<void>((resolve) => {
    release = resolve;
  });
  await page.context().route('**/__retenida__/complete', async (route) => {
    await gate;
    await route.abort().catch(() => undefined); // la subida ya se canceló desde la página
  });
  await page.evaluate(() => {
    const open = XMLHttpRequest.prototype.open;
    (window as unknown as { __gdOriginalXhrOpen?: typeof open }).__gdOriginalXhrOpen = open;
    XMLHttpRequest.prototype.open = function (this: XMLHttpRequest, method: string, url: string | URL, ...rest: unknown[]) {
      const target = String(url);
      const redirected = /\/maintenance\/[^/]+\/complete/.test(target) ? '/__retenida__/complete' : target;
      return (open as (...args: unknown[]) => void).call(this, method, redirected, ...rest);
    } as typeof open;
  });
  await dialog.getByRole('button', { name: 'Completar tarea' }).click();
  await expect(dialog.getByRole('button', { name: 'Cancelar subida' })).toBeVisible();
  await expect.poll(() => focusInsideDialog(page)).toBe(true);
  for (let i = 0; i < 5; i += 1) {
    await page.keyboard.press('Tab');
    expect(await focusInsideDialog(page)).toBe(true);
  }

  // La cancelación debe abortar de verdad la petición retenida (el navegador la reporta como fallida).
  const aborted = page.waitForEvent('requestfailed', (request) => request.url().includes('/__retenida__/complete'));
  await dialog.getByRole('button', { name: 'Cancelar subida' }).click();
  expect((await aborted).failure()?.errorText).toMatch(/ABORTED/i);
  await expect(dialog.getByRole('button', { name: 'Cancelar subida' })).toHaveCount(0);
  await expect(dialog.getByRole('button', { name: 'Completar tarea' })).toBeEnabled();
  await expect.poll(() => focusInsideDialog(page)).toBe(true);
  await expect(dialog.getByRole('img', { name: 'Vista previa de foto.png' })).toHaveCount(1);

  await dialog.getByRole('button', { name: 'Cancelar' }).click();
  await expect(dialog).toHaveCount(0);
  release();
  await page.context().unroute('**/__retenida__/complete');
  await page.evaluate(() => {
    const w = window as unknown as { __gdOriginalXhrOpen?: typeof XMLHttpRequest.prototype.open };
    if (w.__gdOriginalXhrOpen) XMLHttpRequest.prototype.open = w.__gdOriginalXhrOpen;
  });
});

test('desde una alerta se crea la tarea con la descripción precargada', async ({ page }) => {
  await login(page, ADMIN, PASSWORD, '/login?escenario=critico');
  await expectHome(page);
  await page.goto('/alertas');
  await page.getByRole('list', { name: 'Alertas' }).getByRole('link').first().click();
  await page.getByRole('complementary', { name: 'Detalle de la alerta' }).getByRole('link', { name: 'Crear tarea de mantenimiento' }).click();
  const dialog = page.getByRole('dialog', { name: 'Nueva tarea de mantenimiento' });
  await expect(dialog.getByLabel('Descripción')).toHaveValue(/^Revisar sensor /);
});

test('el residente no entra a mantenimiento ni a reportes y no los consulta', async ({ page }) => {
  const requests: string[] = [];
  page.on('request', (r) => requests.push(new URL(r.url()).pathname));
  await login(page, RESIDENTE, PASSWORD);
  await expectHome(page);
  for (const path of ['/mantenimiento', '/reportes']) {
    await page.goto(path);
    await expect(page.getByRole('heading', { name: 'Sin permiso' })).toBeVisible();
  }
  expect(requests.filter((p) => /\/api\/v1\/(maintenance|uploads|reports)/.test(p))).toEqual([]);
});
