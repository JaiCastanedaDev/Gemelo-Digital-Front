import {
  MemoryTokenStore,
  alertListAdminSchema,
  alertListResidenteSchema,
  createApi,
  createHttpClient,
  createSessionManager,
  maintenanceTaskSchema,
  resolveApiUrl,
  towersResponseSchema,
} from '@gd/api';
import { describe, expect, it } from 'vitest';

const BASE = process.env.CONTRACT_BASE_URL ?? '';
const ADMIN = { email: process.env.CONTRACT_ADMIN_EMAIL ?? '', password: process.env.CONTRACT_ADMIN_PASSWORD ?? '' };
const RESIDENT = { email: process.env.CONTRACT_RESIDENT_EMAIL ?? '', password: process.env.CONTRACT_RESIDENT_PASSWORD ?? '' };
const WRITES = process.env.CONTRACT_ALLOW_WRITES === '1';
const enabled = BASE !== '' && ADMIN.email !== '';

async function client(credentials: { email: string; password: string }) {
  const drifts: string[] = [];
  const session = createSessionManager({ baseUrl: BASE, store: new MemoryTokenStore() });
  const http = createHttpClient({
    baseUrl: BASE,
    getAccessToken: () => session.getAccessToken(),
    refreshAccessToken: () => session.refresh(),
    validation: 'strict',
    onContractDrift: (drift) => drifts.push(`${drift.method} ${drift.path}: ${drift.issues.join('; ')}`),
  });
  await session.login(credentials.email, credentials.password);
  return { api: createApi(http), session, drifts };
}

async function raw(path: string, token: string | null) {
  return fetch(`${BASE}/api/v1${path}`, { headers: token ? { Authorization: `Bearer ${token}` } : {} });
}

/** La evidencia debe pasar la misma guarda que usa la app, descargarse con `api.files.protected` y exigir token y rol ADMIN. */
async function expectEvidenceReachable(
  api: Awaited<ReturnType<typeof client>>['api'],
  session: Awaited<ReturnType<typeof client>>['session'],
  evidenceUrl: string,
) {
  const url = resolveApiUrl(BASE, evidenceUrl);
  expect(url, `evidence_url "${evidenceUrl}" no pasa resolveApiUrl: la app no podría abrirla`).not.toBeNull();
  const blob = await api.files.protected(evidenceUrl);
  expect(blob).toBeInstanceOf(Blob);
  expect(blob.type.split(';')[0]?.trim().toLowerCase()).toMatch(/^(image\/|application\/pdf$)/);
  expect((await fetch(url ?? '')).status).toBe(401);
  expect((await fetch(url ?? '', { headers: { Authorization: `Bearer ${session.getAccessToken() ?? ''}` } })).status).toBe(200);
  const resident = await client(RESIDENT);
  expect(
    (await fetch(url ?? '', { headers: { Authorization: `Bearer ${resident.session.getAccessToken() ?? ''}` } })).status,
  ).toBe(403);
}

describe.skipIf(!enabled)('contrato con el backend real', () => {
  it('login y refresh devuelven la forma esperada', async () => {
    const { session } = await client(ADMIN);
    expect(session.getSession()?.claims.role).toBe('ADMIN');
    expect(await session.refresh()).toBe(true);
  });

  it('las lecturas del ADMIN cumplen los esquemas (dashboards, sensores, alertas, mantenimiento)', async () => {
    const { api, drifts } = await client(ADMIN);
    await api.dashboard.general();
    await api.dashboard.structural();
    await api.dashboard.consumption();
    await api.dashboard.comfortAdmin();
    const sensors = await api.sensors.list();
    const first = sensors.data[0];
    if (first) {
      const hasta = new Date();
      await api.sensors.readings(first.sensor_id, { desde: new Date(hasta.getTime() - 3_600_000).toISOString(), hasta: hasta.toISOString() });
    }
    await api.alerts.listAdmin();
    await api.maintenance.list();
    expect(drifts).toEqual([]);
  });

  it('las listas vienen envueltas en { count, data }', async () => {
    const { session } = await client(ADMIN);
    for (const path of ['/sensors', '/alerts', '/maintenance']) {
      const body = (await (await raw(path, session.getAccessToken())).json()) as { count?: unknown; data?: unknown };
      expect(typeof body.count, path).toBe('number');
      expect(Array.isArray(body.data), path).toBe(true);
    }
  });

  it('el residente no recibe valores numéricos ni entra a las rutas de administrador', async () => {
    const { api, session, drifts } = await client(RESIDENT);
    await api.dashboard.general();
    await api.dashboard.comfortResidente();
    const body = (await (await raw('/alerts', session.getAccessToken())).json()) as { data: Record<string, unknown>[] };
    expect(alertListResidenteSchema.safeParse(body).success).toBe(true);
    for (const alert of body.data) {
      expect(Object.keys(alert)).not.toEqual(expect.arrayContaining(['value_triggered']));
      expect(Object.keys(alert)).not.toEqual(expect.arrayContaining(['threshold_configured']));
    }
    const comfort = (await (await raw('/dashboard/comfort', session.getAccessToken())).json()) as { zones: Record<string, unknown>[] };
    for (const zone of comfort.zones) expect(zone).not.toHaveProperty('ppm');
    for (const path of ['/sensors', '/dashboard/structural', '/maintenance', '/reports/structural_health']) {
      expect((await raw(path, session.getAccessToken())).status, path).toBe(403);
    }
    expect(drifts).toEqual([]);
  });

  it('sin token responde 401 con el sobre de error', async () => {
    const response = await raw('/dashboard/general', null);
    expect(response.status).toBe(401);
    const body = (await response.json()) as { error?: { code?: unknown; message?: unknown } };
    expect(typeof body.error?.code).toBe('string');
    expect(typeof body.error?.message).toBe('string');
  });

  it('el reporte estructural es un PDF', async () => {
    const { session } = await client(ADMIN);
    const response = await raw('/reports/structural_health?desde=2026-09-01T05:00:00.000Z&hasta=2026-10-01T04:59:59.999Z', session.getAccessToken());
    expect(response.status).toBe(200);
    expect(response.headers.get('content-type')).toContain('application/pdf');
    expect(new TextDecoder().decode((await response.arrayBuffer()).slice(0, 5))).toBe('%PDF-');
  });

  it('una evidencia pasa la guarda de URL de la app, se descarga por la ruta de la app y exige token y rol ADMIN', async (ctx) => {
    const { api, session } = await client(ADMIN);
    const done = (await api.maintenance.list('DONE')).find((t) => t.evidence_url);
    if (!done?.evidence_url) return ctx.skip(); // sin tareas completadas no hay qué verificar
    await expectEvidenceReachable(api, session, done.evidence_url);
  });

  describe.skipIf(!WRITES)('operaciones que escriben (CONTRACT_ALLOW_WRITES=1)', () => {
    it('crear una tarea valida la descripción (422 con details por campo) y devuelve la tarea', async () => {
      const { api } = await client(ADMIN);
      await expect(api.maintenance.create({ description: 'a' })).rejects.toMatchObject({ status: 422 });
      const created = await api.maintenance.create({ description: `Prueba de contrato ${new Date().toISOString()}` });
      expect(maintenanceTaskSchema.safeParse(created).success).toBe(true);
      expect(created.status).toBe('PENDING');
    });

    it('completar una tarea: campo "evidence", 200 con evidence_url y 413 UPLOAD_* si supera 5 MB', async () => {
      const { api, session } = await client(ADMIN);
      const created = await api.maintenance.create({ description: `Evidencia de contrato ${new Date().toISOString()}` });
      const send = (bytes: Uint8Array<ArrayBuffer>) => {
        const form = new FormData();
        form.append('evidence', new Blob([bytes], { type: 'image/png' }), 'contrato.png');
        return fetch(`${BASE}/api/v1/maintenance/${encodeURIComponent(created.id)}/complete`, {
          method: 'POST',
          headers: { Authorization: `Bearer ${session.getAccessToken() ?? ''}` },
          body: form,
        });
      };
      const tooBig = await send(new Uint8Array(5 * 1024 * 1024 + 1));
      expect(tooBig.status).toBe(413);
      const error = (await tooBig.json()) as { error?: { code?: string } };
      expect(error.error?.code ?? '').toMatch(/^UPLOAD_/);

      const png = Uint8Array.from(
        atob('iVBORw0KGgoAAAANSUhEUgAAAAEAAAABCAYAAAAfFcSJAAAADUlEQVR42mP8z8BQDwAEhQGAhKmMIQAAAABJRU5ErkJggg=='),
        (char) => char.charCodeAt(0),
      );
      const ok = await send(png);
      expect(ok.status).toBe(200);
      const done = maintenanceTaskSchema.parse(await ok.json());
      expect(done.status).toBe('DONE');
      expect(done.evidence_url).toBeTruthy();
      await expectEvidenceReachable(api, session, done.evidence_url ?? '');
    });

    it('acusar una alerta devuelve la alerta de administrador', async (ctx) => {
      const { api, session } = await client(ADMIN);
      const open = (await api.alerts.listAdmin({ acknowledged: false })).data[0];
      if (!open) return ctx.skip();
      await api.alerts.ack(open.alert_id);
      const body = await (await raw('/alerts', session.getAccessToken())).json();
      expect(alertListAdminSchema.safeParse(body).success).toBe(true);
    });
  });

  describe('torres', () => {
    it('GET /towers cumple el esquema y trae las torres del conjunto', async () => {
      const { api, drifts } = await client(ADMIN);
      const res = await api.towers.list();
      expect(towersResponseSchema.safeParse(res).success).toBe(true);
      expect(res.towers.length).toBeGreaterThan(0);
      expect(drifts).toEqual([]);
    });

    it('?tower=<torre> y ?tower=common filtran alertas y sensores por su tower_id', async () => {
      const { api, drifts } = await client(ADMIN);
      const { towers } = await api.towers.list();
      const first = towers[0];
      expect(first).toBeDefined();
      const sensors = await api.sensors.list(undefined, first?.tower_id);
      expect(sensors.data.length).toBeGreaterThan(0);
      for (const s of sensors.data) expect(s.tower_id).toBe(first?.tower_id);
      const alerts = await api.alerts.listAdmin({}, undefined, first?.tower_id);
      for (const a of alerts.data) expect(a.tower_id).toBe(first?.tower_id);
      const common = await api.sensors.list(undefined, 'common');
      for (const s of common.data) expect(s.tower_id ?? null).toBeNull();
      expect(drifts).toEqual([]);
    });

    it('el consumo diario trae 7 días por unidad y lo puede leer el residente', async () => {
      const admin = await client(ADMIN);
      const { towers } = await admin.api.towers.list();
      const res = await admin.api.dashboard.consumptionDaily(undefined, towers[0]?.tower_id);
      expect(res.by_unit.length).toBeGreaterThan(0);
      for (const u of res.by_unit) expect(u.daily).toHaveLength(7);
      expect(admin.drifts).toEqual([]);
      const resident = await client(RESIDENT);
      expect((await resident.api.dashboard.consumptionDaily()).by_unit.length).toBeGreaterThan(0);
    });

    it('una torre inexistente responde 404 (no una lista vacía)', async () => {
      const { session } = await client(ADMIN);
      const token = session.getAccessToken();
      for (const path of ['/alerts', '/sensors', '/dashboard/general', '/maintenance']) {
        expect((await raw(`${path}?tower=00000000-0000-0000-0000-000000000000`, token)).status, path).toBe(404);
      }
    });
  });
});

describe.skipIf(enabled)('contrato con el backend real (omitido)', () => {
  it('define CONTRACT_BASE_URL y las credenciales para correr esta suite', () => {
    expect(enabled).toBe(false);
  });
});
