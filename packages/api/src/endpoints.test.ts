import { describe, expect, it, vi } from 'vitest';
import { createApi } from './endpoints';
import { createHttpClient, type HttpClient } from './http';

const alert = {
  alert_id: 'alrt-20261002-00001',
  building_id: 'bld-1',
  sensor_id: 's1',
  level: 'CRITICAL',
  category: 'structural',
  message: 'm',
  timestamp: '2026-10-02T15:00:00Z',
  acknowledged: false,
  value_triggered: 1,
  threshold_configured: 0.5,
  occurrence_count: 3,
  acknowledged_by: null,
  acknowledged_at: null,
};

function apiReturning(body: unknown) {
  const fetchMock = vi.fn(async () => new Response(JSON.stringify(body), { status: 200 }));
  const api = createApi(
    createHttpClient({
      baseUrl: 'http://api.test',
      getAccessToken: () => 't',
      refreshAccessToken: async () => false,
      validation: 'strict',
      fetch: fetchMock as unknown as typeof fetch,
    }),
  );
  const call = (i = 0) => fetchMock.mock.calls[i] as unknown as [string, RequestInit];
  return { api, call };
}

describe('createApi', () => {
  it('reports.structuralHealth convierte los días de Bogotá en instantes UTC que acepta el backend', async () => {
    const { api, call } = apiReturning({});
    await api.reports.structuralHealth({ desde: '2026-09-06', hasta: '2026-10-06' }).catch(() => undefined);
    expect(call()[0]).toBe(
      'http://api.test/api/v1/reports/structural_health?desde=2026-09-06T05%3A00%3A00.000Z&hasta=2026-10-07T04%3A59%3A59.999Z',
    );
  });

  it('reports.structuralHealth no toca valores que no son un día válido', async () => {
    const { api, call } = apiReturning({});
    await api.reports.structuralHealth({ desde: 'hoy', hasta: '2026-13-45' }).catch(() => undefined);
    expect(call()[0]).toBe('http://api.test/api/v1/reports/structural_health?desde=hoy&hasta=2026-13-45');
  });

  it('maintenance.create envía el día de vencimiento como el último instante de ese día en Bogotá', async () => {
    const { api, call } = apiReturning({});
    await api.maintenance.create({ description: 'Revisar bomba', due_date: '2026-12-01' }).catch(() => undefined);
    expect(JSON.parse(String(call()[1].body))).toEqual({
      description: 'Revisar bomba',
      due_date: '2026-12-02T04:59:59.999Z',
    });
  });

  it('maintenance.create omite due_date si no hay fecha (el backend rechaza null)', async () => {
    const { api, call } = apiReturning({});
    await api.maintenance.create({ description: 'Sin fecha', due_date: null }).catch(() => undefined);
    expect(JSON.parse(String(call()[1].body))).toEqual({ description: 'Sin fecha' });
    await api.maintenance.create({ description: 'Vacía', due_date: '' }).catch(() => undefined);
    expect(JSON.parse(String(call(1)[1].body))).toEqual({ description: 'Vacía' });
  });

  it('alerts.listResidente filtra por query y nunca expone valores numéricos', async () => {
    const { api, call } = apiReturning({ count: 1, data: [alert] });
    const result = await api.alerts.listResidente({ level: 'CRITICAL', acknowledged: false });
    expect(call()[0]).toBe('http://api.test/api/v1/alerts?level=CRITICAL&acknowledged=false');
    expect(result.data[0]).not.toHaveProperty('value_triggered');
  });

  it('alerts.listAdmin conserva los campos de administrador', async () => {
    const { api } = apiReturning({ count: 1, data: [alert] });
    const result = await api.alerts.listAdmin();
    expect(result.data[0]?.occurrence_count).toBe(3);
  });

  it('alerts.ack hace POST con el id codificado', async () => {
    const { api, call } = apiReturning({ ...alert, acknowledged: true });
    await api.alerts.ack('alrt-20261002-00001');
    expect(call()[0]).toBe('http://api.test/api/v1/alerts/alrt-20261002-00001/ack');
    expect(call()[1].method).toBe('POST');
  });

  it('sensors.readings envía desde/hasta', async () => {
    const { api, call } = apiReturning([]);
    await api.sensors.readings('acc 1', { desde: '2026-10-01T00:00:00Z', hasta: '2026-10-02T00:00:00Z' });
    expect(call()[0]).toBe(
      'http://api.test/api/v1/sensors/acc%201/data?desde=2026-10-01T00%3A00%3A00Z&hasta=2026-10-02T00%3A00%3A00Z',
    );
  });
});

describe('torres', () => {
  const towers = {
    building_id: 'b',
    towers: [
      {
        tower_id: 't1', name: 'Torre 1', order: 1, model_key: 'building-v01',
        floors: [{ floor_id: 'f0', name: 'Sótano', order: 0 }],
        health_score: 90, level: 'WARNING',
        alerts_summary: { CRITICAL: 0, WARNING: 1, INFO: 0, total: 1 },
      },
    ],
    common: null,
  };

  it('towers.list pide /towers y valida la respuesta', async () => {
    const { api, call } = apiReturning(towers);
    const result = await api.towers.list();
    expect(call()[0]).toBe('http://api.test/api/v1/towers');
    expect(result.towers[0]?.floors[0]?.name).toBe('Sótano');
    expect(result.common).toBeNull();
  });

  it('dashboard.general envía ?tower= con el id y con "common"', async () => {
    const { api, call } = apiReturning({});
    await api.dashboard.general(undefined, 'abc').catch(() => undefined);
    await api.dashboard.general(undefined, 'common').catch(() => undefined);
    expect(call(0)[0]).toBe('http://api.test/api/v1/dashboard/general?tower=abc');
    expect(call(1)[0]).toBe('http://api.test/api/v1/dashboard/general?tower=common');
  });

  it('tower null o ausente no añade el parámetro', async () => {
    const { api, call } = apiReturning({});
    await api.dashboard.general(undefined, null).catch(() => undefined);
    await api.sensors.list(undefined, undefined).catch(() => undefined);
    expect(call(0)[0]).toBe('http://api.test/api/v1/dashboard/general');
    expect(call(1)[0]).toBe('http://api.test/api/v1/sensors');
  });

  it('alerts.listAdmin combina filtros y torre', async () => {
    const { api, call } = apiReturning({ count: 0, data: [] });
    await api.alerts.listAdmin({ level: 'CRITICAL' }, undefined, 't1');
    expect(call()[0]).toBe('http://api.test/api/v1/alerts?level=CRITICAL&tower=t1');
  });

  it('structural, consumption, comfort, sensors y maintenance también aceptan la torre', async () => {
    const { api, call } = apiReturning({});
    await api.dashboard.structural(undefined, 't1').catch(() => undefined);
    await api.dashboard.consumption(undefined, 't1').catch(() => undefined);
    await api.dashboard.comfortAdmin(undefined, 't1').catch(() => undefined);
    await api.dashboard.comfortResidente(undefined, 't1').catch(() => undefined);
    await api.sensors.list(undefined, 't1').catch(() => undefined);
    await api.maintenance.list('PENDING', undefined, 't1').catch(() => undefined);
    for (let i = 0; i < 6; i += 1) expect(call(i)[0]).toContain('tower=t1');
    expect(call(5)[0]).toBe('http://api.test/api/v1/maintenance?status=PENDING&tower=t1');
  });

  it('maintenance.create envía tower_id (también null) y lo omite si no se indica', async () => {
    const { api, call } = apiReturning({});
    await api.maintenance.create({ description: 'a', tower_id: 't1' }).catch(() => undefined);
    await api.maintenance.create({ description: 'b', tower_id: null }).catch(() => undefined);
    await api.maintenance.create({ description: 'c' }).catch(() => undefined);
    expect(JSON.parse(String(call(0)[1].body))).toEqual({ description: 'a', tower_id: 't1' });
    expect(JSON.parse(String(call(1)[1].body))).toEqual({ description: 'b', tower_id: null });
    expect(JSON.parse(String(call(2)[1].body))).toEqual({ description: 'c' });
  });

  it('un backend sin torres sigue siendo válido: alerta y sensor sin tower_id/floor_id', async () => {
    const { api } = apiReturning({ count: 1, data: [{ ...alert }] });
    const result = await api.alerts.listAdmin();
    expect(result.data[0]?.tower_id).toBeUndefined();
  });
});

describe('sensors.readings paginado', () => {
  const reading = (iso: string) => ({ timestamp: iso, unit: 'g', values: { x: 1 }, battery_pct: 90 });

  function apiWithPages(pages: unknown[]) {
    const fetchMock = vi.fn(async () => new Response(JSON.stringify(pages.shift()), { status: 200 }));
    const api = createApi(
      createHttpClient({
        baseUrl: 'http://api.test',
        getAccessToken: () => 't',
        refreshAccessToken: async () => false,
        validation: 'strict',
        fetch: fetchMock as unknown as typeof fetch,
      }),
    );
    return { api, urls: () => fetchMock.mock.calls.map((c) => String((c as unknown[])[0])) };
  }

  it('encadena las páginas con next_desde y conserva hasta', async () => {
    const { api, urls } = apiWithPages([
      { count: 1, data: [reading('2026-10-01T00:00:00.000Z')], has_more: true, next_desde: '2026-10-01T00:00:00.001Z' },
      { count: 1, data: [reading('2026-10-01T12:00:00.000Z')], has_more: false, next_desde: null },
    ]);
    const result = await api.sensors.readings('s1', { desde: '2026-10-01T00:00:00.000Z', hasta: '2026-10-02T00:00:00.000Z' });
    expect(result.map((r) => r.timestamp)).toEqual(['2026-10-01T00:00:00.000Z', '2026-10-01T12:00:00.000Z']);
    expect(urls()).toEqual([
      'http://api.test/api/v1/sensors/s1/data?desde=2026-10-01T00%3A00%3A00.000Z&hasta=2026-10-02T00%3A00%3A00.000Z',
      'http://api.test/api/v1/sensors/s1/data?desde=2026-10-01T00%3A00%3A00.001Z&hasta=2026-10-02T00%3A00%3A00.000Z',
    ]);
  });

  it('un arreglo plano es una página única', async () => {
    const { api, urls } = apiWithPages([[reading('2026-10-01T00:00:00.000Z')]]);
    expect(await api.sensors.readings('s1', {})).toHaveLength(1);
    expect(urls()).toHaveLength(1);
  });

  it('un cursor que no avanza no deja el bucle girando', async () => {
    const page = { count: 1, data: [reading('2026-10-01T00:00:00.000Z')], has_more: true, next_desde: '2026-10-01T00:00:00.000Z' };
    const { api, urls } = apiWithPages([page, page, page]);
    await api.sensors.readings('s1', { desde: '2026-10-01T00:00:00.000Z' });
    expect(urls()).toHaveLength(1);
  });
});

describe('evidencias', () => {
  it('completar una tarea sube el archivo en el campo "evidence" y los archivos protegidos usan getBlobByUrl', async () => {
    const upload = vi.fn(async () => ({ id: 't1', description: 'x', status: 'DONE' }));
    const getBlobByUrl = vi.fn(async () => new Blob(['x']));
    const api = createApi({ upload, getBlobByUrl } as unknown as HttpClient);
    const file = { size: 1 };
    await api.maintenance.complete('t/1', file, { fileName: 'a.png' });
    expect(upload).toHaveBeenCalledWith('/maintenance/t%2F1/complete', expect.objectContaining({ file, fieldName: 'evidence', fileName: 'a.png' }));
    await api.files.protected('/api/v1/uploads/a.png');
    expect(getBlobByUrl).toHaveBeenCalledWith('/api/v1/uploads/a.png', { signal: undefined });
  });
});
