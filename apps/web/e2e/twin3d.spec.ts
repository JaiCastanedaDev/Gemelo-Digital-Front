import AxeBuilder from '@axe-core/playwright';
import { expect, test, type Page } from '@playwright/test';
import { ADMIN, PASSWORD, RESIDENTE, expectHome, isHeavyTwinAsset, login, pathAndQuery, waitForAppData } from './helpers';

const WCAG = ['wcag2a', 'wcag2aa', 'wcag21a', 'wcag21aa'];

async function openTwin(page: Page, path = '/gemelo?torre=tower-1') {
  await login(page, ADMIN, PASSWORD, '/login?escenario=critico');
  await expectHome(page);
  await waitForAppData(page);
  await page.goto(path);
  const viewport = page.locator('[data-twin-state]');
  await expect(viewport).toHaveAttribute('data-twin-state', 'ready', { timeout: 60_000 });
  return viewport;
}

test('el visor 3D carga el modelo de ejemplo y queda listo sin salir de localhost', async ({ page }) => {
  const external: string[] = [];
  page.on('request', (request) => {
    const url = new URL(request.url());
    if (url.protocol.startsWith('http') && url.hostname !== 'localhost') external.push(request.url());
  });
  const viewport = await openTwin(page);
  await expect(page.getByRole('heading', { name: 'Gemelo 3D', level: 1 })).toBeVisible();
  await expect(viewport.locator('canvas')).toHaveCount(1);
  await expect(viewport).toHaveAttribute('data-located-sensors', '8');
  expect(external, 'ninguna petición sale de localhost (nada de unpkg)').toEqual([]);
});

test('aislar piso, filtrar por categoría y enfocar un sensor desde la URL', async ({ page }) => {
  await login(page, ADMIN, PASSWORD, '/login?escenario=critico');
  await expectHome(page);
  await page.goto('/gemelo?torre=tower-1');
  const viewport = page.locator('[data-twin-state]');
  await expect(viewport).toHaveAttribute('data-twin-state', 'ready', { timeout: 60_000 });

  await page.getByRole('group', { name: 'Piso' }).getByRole('button', { name: 'Piso 1' }).click();
  await expect(page).toHaveURL(/piso=piso-1/);
  await expect(viewport).toHaveAttribute('data-storey', 'piso-1');
  const count = async (name: string) => Number((await viewport.getAttribute(name)) ?? 'NaN');
  await expect.poll(async () => (await count('data-visible-items')) < (await count('data-total-items'))).toBe(true);
  expect(await count('data-visible-items')).toBeGreaterThan(0);

  await page.getByRole('group', { name: 'Piso' }).getByRole('button', { name: 'Todos los pisos' }).click();
  await expect(viewport).toHaveAttribute('data-storey', 'todos');
  await expect.poll(async () => (await count('data-visible-items')) === (await count('data-total-items'))).toBe(true);
  expect(await count('data-total-items')).toBeGreaterThan(0);

  await page.getByLabel('Categoría').selectOption('comfort');
  await expect(viewport).toHaveAttribute('data-hidden-sensors', '7');

  await page.goto('/gemelo?torre=tower-1&sensor=acc-t1-sotano');
  await expect(page.locator('[data-twin-state]')).toHaveAttribute('data-twin-state', 'ready', { timeout: 60_000 });
  await expect(page.locator('[data-twin-state]')).toHaveAttribute('data-focused-sensor', 'acc-t1-sotano');
  await expect(page.getByRole('complementary', { name: 'Detalle del sensor' })).toContainText('Acelerómetro Sótano Torre 1');
});

test('los sensores se colorean según su estado (escenario crítico)', async ({ page }) => {
  const viewport = await openTwin(page);
  await expect
    .poll(async () => JSON.parse((await viewport.getAttribute('data-status-counts')) ?? '{}'))
    .toEqual({ CRITICAL: 1, WARNING: 0, INFO: 0, OK: 7, OFFLINE: 0, UNKNOWN: 0 });
  await expect(page.getByRole('list', { name: 'Leyenda' })).toContainText('Crítico');
});

test('la lista de sensores es el equivalente por teclado del 3D', async ({ page }) => {
  await openTwin(page);
  const list = page.getByRole('list', { name: 'Sensores en el modelo' });
  await expect(list.getByRole('listitem')).toHaveCount(8);
  await list.getByRole('button', { name: /Acelerómetro Sótano Torre 1/ }).click();
  await expect(page.getByRole('complementary', { name: 'Detalle del sensor' })).toContainText('Acelerómetro Sótano Torre 1');
  await expect(page).toHaveURL(/sensor=acc-t1-sotano/);
});

test('"Ver en 3D" desde el detalle de una alerta lleva al sensor enfocado', async ({ page }) => {
  await login(page, ADMIN, PASSWORD, '/login?escenario=critico');
  await expectHome(page);
  await page.goto('/alertas');
  await page.getByRole('list', { name: 'Alertas' }).getByRole('link').first().click();
  await page.getByRole('complementary', { name: 'Detalle de la alerta' }).getByRole('link', { name: 'Ver en 3D' }).click();
  await expect(page).toHaveURL(/\/gemelo\?sensor=.*torre=tower-1/);
  await expect(page.locator('[data-twin-state]')).toHaveAttribute('data-twin-state', 'ready', { timeout: 60_000 });
  await expect(page.getByRole('complementary', { name: 'Detalle del sensor' })).toBeVisible();
});

test('accesibilidad del visor y su lista', async ({ page }) => {
  await openTwin(page, '/gemelo?torre=tower-1&sensor=acc-t1-sotano');
  await expect(page.getByRole('complementary', { name: 'Detalle del sensor' })).toBeVisible();
  const results = await new AxeBuilder({ page }).withTags(WCAG).analyze();
  expect(results.violations).toEqual([]);
});

test('accesibilidad del visor en modo oscuro', async ({ page }) => {
  await page.emulateMedia({ colorScheme: 'dark' });
  await openTwin(page);
  const results = await new AxeBuilder({ page }).withTags(WCAG).analyze();
  expect(results.violations).toEqual([]);
});

test('sin WebGL: plan B con enlace a la tabla y sin descargar el modelo', async ({ page }) => {
  const requests: string[] = [];
  page.on('request', (r) => requests.push(pathAndQuery(r.url())));
  await page.addInitScript(() => {
    const original = HTMLCanvasElement.prototype.getContext;
    const webgl = ['webgl', 'webgl2', 'experimental-webgl'];
    HTMLCanvasElement.prototype.getContext = function (this: HTMLCanvasElement, type: string, ...rest: unknown[]) {
      if (webgl.includes(type)) return null;
      return (original as (...args: unknown[]) => unknown).call(this, type, ...rest);
    } as typeof original;
  });
  await login(page, ADMIN, PASSWORD, '/login?escenario=critico');
  await expectHome(page);
  await page.goto('/gemelo?torre=tower-1');
  await expect(page.getByText('El visor 3D no está disponible en este dispositivo')).toBeVisible();
  await page.getByRole('link', { name: 'Ver la tabla de sensores' }).click();
  await expect(page).toHaveURL(/\/sensores/);
  expect(requests.filter(isHeavyTwinAsset)).toEqual([]);
});

test('si falla la descarga del modelo se puede reintentar', async ({ page }) => {
  await login(page, ADMIN, PASSWORD, '/login?escenario=critico');
  await expectHome(page);
  // MSW usa un service worker: page.route no ve esas peticiones, context.route sí.
  await page.context().route('**/models/sample-1.ifc', (route) => route.abort());
  await page.goto('/gemelo?torre=tower-1');
  await expect(page.getByRole('main').getByRole('alert')).toContainText('No se pudo descargar el modelo 3D.');
  await page.context().unroute('**/models/sample-1.ifc');
  await page.getByRole('button', { name: 'Reintentar' }).click();
  await expect(page.locator('[data-twin-state]')).toHaveAttribute('data-twin-state', 'ready', { timeout: 60_000 });
});

test('el residente ve el edificio por pisos pero no descarga el modelo 3D', async ({ page }) => {
  const requests: string[] = [];
  page.on('request', (r) => requests.push(pathAndQuery(r.url())));
  await login(page, RESIDENTE);
  await expectHome(page);
  await page.goto('/gemelo?torre=tower-1');
  await expect(page.getByRole('heading', { name: 'Gemelo 3D', level: 1 })).toBeVisible();
  await expect(page.getByRole('group', { name: 'Torre 1 por pisos' })).toBeVisible();
  expect(requests.filter(isHeavyTwinAsset)).toEqual([]);
});

// PENDIENTE (Plan 4): en Chromium headless (WebGL por software) el raycast de @thatopen/fragments no devuelve ningún sensor al hacer clic.
// Observado: con la cámara centrada en el sensor (sin animación, prefers-reduced-motion) ninguna de ~120 posiciones (rejilla de 6 px alrededor
// del centro) ni una rejilla de 50 px sobre todo el visor abrió el detalle; el fallo es determinista, no intermitente. Se deja marcada
// como fixme en lugar de una prueba que falle o sea inestable. La selección por teclado/lista y por URL sí está cubierta arriba.
test.fixme('un clic sobre un sensor en el modelo abre su detalle', async ({ page }) => {
  await openTwin(page, '/gemelo?torre=common&sensor=co2-gym');
  const panel = page.getByRole('complementary', { name: 'Detalle del sensor' });
  await expect(panel).toContainText('CO₂ Gimnasio');
  await panel.getByRole('button', { name: 'Cerrar detalle del sensor' }).click();
  await expect(panel).toHaveCount(0);
  // La cámara quedó centrada en el sensor: un clic en el centro del visor lo vuelve a seleccionar.
  const box = await page.locator('[data-twin-state]').boundingBox();
  if (!box) throw new Error('sin visor');
  await page.mouse.click(box.x + box.width / 2, box.y + box.height / 2);
  await expect(page.getByRole('complementary', { name: 'Detalle del sensor' })).toContainText('CO₂ Gimnasio');
});
