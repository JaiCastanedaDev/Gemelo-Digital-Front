import { MemoryTokenStore, createApi, createHttpClient, createSessionManager } from '@gd/api';
import { beforeEach, describe, expect, it } from 'vitest';
import { resetDb } from './db';
import { ADMIN_EMAIL, DEMO_PASSWORD, RESIDENTE_EMAIL } from './seed';

const BASE = 'http://localhost';

async function admin() {
  const session = createSessionManager({ baseUrl: BASE, store: new MemoryTokenStore() });
  const http = createHttpClient({
    baseUrl: BASE,
    getAccessToken: () => session.getAccessToken(),
    refreshAccessToken: () => session.refresh(),
    validation: 'strict',
  });
  await session.login(ADMIN_EMAIL, DEMO_PASSWORD);
  return { api: createApi(http), session };
}

beforeEach(() => resetDb('sano'));

describe('torres simuladas', () => {
  it('GET /towers devuelve 2 torres, 7 pisos en la Torre 2 y 6 sensores comunes', async () => {
    const { api } = await admin();
    const result = await api.towers.list();
    expect(result.towers.map((t) => t.name)).toEqual(['Torre 1', 'Torre 2']);
    expect(result.towers[0]?.model_key).toBe('sample-1');
    expect(result.towers[1]?.model_key).toBeNull();
    expect(result.towers[1]?.floors).toHaveLength(7);
    expect(result.common?.sensors).toBe(6);
  });

  it('el residente también puede listar las torres', async () => {
    const session = createSessionManager({ baseUrl: BASE, store: new MemoryTokenStore() });
    const api = createApi(
      createHttpClient({ baseUrl: BASE, getAccessToken: () => session.getAccessToken(), refreshAccessToken: () => session.refresh(), validation: 'strict' }),
    );
    await session.login(RESIDENTE_EMAIL, DEMO_PASSWORD);
    expect((await api.towers.list()).towers).toHaveLength(2);
  });

  it('en el escenario crítico la Torre 1 es CRITICAL y la Torre 2 WARNING', async () => {
    resetDb('critico');
    const { api } = await admin();
    const [t1, t2] = (await api.towers.list()).towers;
    expect(t1?.level).toBe('CRITICAL');
    expect(t2?.level).toBe('WARNING');
  });

  it('GET /alerts?tower= filtra por torre y por zonas comunes', async () => {
    resetDb('critico');
    const { api } = await admin();
    const t1 = await api.alerts.listAdmin({ acknowledged: false }, undefined, 'tower-1');
    expect(t1.data.map((a) => a.sensor_id)).toEqual(['acc-t1-sotano']);
    expect(t1.data[0]?.tower_id).toBe('tower-1');
    const common = await api.alerts.listAdmin({}, undefined, 'common');
    expect(common.data.every((a) => !a.tower_id)).toBe(true);
    expect(common.data.length).toBeGreaterThan(0);
  });

  it('una torre inexistente responde 404 en cada endpoint filtrable', async () => {
    const { api } = await admin();
    await expect(api.alerts.listAdmin({}, undefined, 'nope')).rejects.toMatchObject({ status: 404 });
    await expect(api.sensors.list(undefined, 'nope')).rejects.toMatchObject({ status: 404 });
    await expect(api.dashboard.general(undefined, 'nope')).rejects.toMatchObject({ status: 404 });
    await expect(api.maintenance.list(undefined, undefined, 'nope')).rejects.toMatchObject({ status: 404 });
  });

  it('GET /sensors?tower= filtra y expone tower_id/floor_id', async () => {
    const { api } = await admin();
    const t2 = await api.sensors.list(undefined, 'tower-2');
    expect(t2.data.length).toBeGreaterThan(0);
    expect(t2.data.every((s) => s.tower_id === 'tower-2' && s.floor_id)).toBe(true);
    const common = await api.sensors.list(undefined, 'common');
    expect(common.data).toHaveLength(6);
    expect(common.data.every((s) => !s.tower_id)).toBe(true);
  });

  it('dashboard/general por torre cuenta solo esa torre', async () => {
    resetDb('critico');
    const { api } = await admin();
    const all = await api.dashboard.general();
    const t1 = await api.dashboard.general(undefined, 'tower-1');
    expect(t1.alerts_summary.CRITICAL).toBe(1);
    expect(t1.sensors.total).toBeLessThan(all.sensors.total);
    expect(t1.health_score).toBeGreaterThan(all.health_score);
  });

  it('POST /maintenance guarda la torre y la lista se filtra por ella', async () => {
    const { api } = await admin();
    const created = await api.maintenance.create({ description: 'Revisar ascensor', tower_id: 'tower-2' });
    expect(created.tower_id).toBe('tower-2');
    const t2 = await api.maintenance.list(undefined, undefined, 'tower-2');
    expect(t2.map((t) => t.id)).toContain(created.id);
    const t1 = await api.maintenance.list(undefined, undefined, 'tower-1');
    expect(t1.map((t) => t.id)).not.toContain(created.id);
    await expect(api.maintenance.create({ description: 'Revisar ascensor', tower_id: 'nope' })).rejects.toMatchObject({ status: 404 });
  });

  it('escenario sin-torres: towers vacío y todos los sensores son comunes', async () => {
    resetDb('sin-torres');
    const { api } = await admin();
    const result = await api.towers.list();
    expect(result.towers).toEqual([]);
    expect(result.common?.sensors).toBe(22);
    const sensors = await api.sensors.list();
    expect(sensors.data.every((s) => !s.tower_id && !s.floor_id)).toBe(true);
  });
});
