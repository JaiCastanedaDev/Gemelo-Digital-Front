import { MAX_EVIDENCE_BYTES } from '@gd/domain';
import { describe, expect, it } from 'vitest';
import { createTestServices, loginAs } from '../test/renderApp';
import { db, resetDb } from './db';

async function apiAs(who: 'admin' | 'residente') {
  const services = createTestServices();
  await loginAs(services, who);
  return services.api;
}
const png = (size = 8) => new File([new Uint8Array(size)], 'foto.png', { type: 'image/png' });

describe('mock de mantenimiento', () => {
  it('lista por estado con el seed', async () => {
    const api = await apiAs('admin');
    expect((await api.maintenance.list()).length).toBe(6);
    expect((await api.maintenance.list('PENDING')).map((t) => t.id)).toEqual([
      'mt-0001',
      'mt-0002',
      'mt-0003',
    ]);
    expect((await api.maintenance.list('DONE')).every((t) => t.evidence_url)).toBe(true);
    resetDb('vacio');
    expect((await (await apiAs('admin')).maintenance.list()).length).toBe(0);
  });

  it('crea una tarea y valida la descripción y la fecha', async () => {
    const api = await apiAs('admin');
    const created = await api.maintenance.create({ description: 'Revisar bomba', due_date: '2026-12-01' });
    expect(created).toMatchObject({
      status: 'PENDING',
      description: 'Revisar bomba',
      due_date: '2026-12-02T04:59:59.999Z',
    });
    expect(await api.maintenance.create({ description: 'Sin fecha', due_date: null })).toMatchObject({ due_date: null });
    await expect(api.maintenance.create({ description: ' a ' })).rejects.toMatchObject({
      status: 422,
      fieldErrors: [{ path: 'description', message: 'La descripción debe tener al menos 3 caracteres' }],
    });
    await expect(
      api.maintenance.create({ description: 'Tarea', due_date: '01/12/2026' }),
    ).rejects.toMatchObject({
      status: 422,
      fieldErrors: [expect.objectContaining({ path: 'due_date' })],
    });
  });

  it('completa con evidencia y la evidencia queda protegida', async () => {
    const api = await apiAs('admin');
    const done = await api.maintenance.complete('mt-0002', png(), { fileName: 'foto.png' });
    expect(done).toMatchObject({ id: 'mt-0002', status: 'DONE', completed_by: 'usr-admin-01' });
    expect(done.evidence_url).toMatch(/^\/api\/v1\/uploads\/mt-0002-/);
    const blob = await api.files.protected(done.evidence_url ?? '');
    expect(blob.type).toBe('image/png');
    expect(blob.size).toBe(8);
    await expect(api.maintenance.complete('mt-0002', png())).rejects.toMatchObject({
      status: 409,
      code: 'ALREADY_DONE',
    });
  });

  it('rechaza archivos de más de 5 MB, tipos no permitidos y tareas inexistentes', async () => {
    const api = await apiAs('admin');
    await expect(api.maintenance.complete('mt-0001', png(MAX_EVIDENCE_BYTES + 1))).rejects.toMatchObject({
      status: 413,
      code: 'UPLOAD_TOO_LARGE',
    });
    const zip = new File([new Uint8Array(4)], 'a.zip', { type: 'application/zip' });
    await expect(api.maintenance.complete('mt-0001', zip)).rejects.toMatchObject({
      code: 'UPLOAD_INVALID_TYPE',
    });
    await expect(api.maintenance.complete('no-existe', png())).rejects.toMatchObject({ status: 404 });
    expect(db.tasks.find((t) => t.id === 'mt-0001')?.status).toBe('PENDING');
  });

  it('el residente no puede listar, crear, completar ni ver evidencias o reportes', async () => {
    const api = await apiAs('residente');
    await expect(api.maintenance.list()).rejects.toMatchObject({ status: 403 });
    await expect(api.maintenance.create({ description: 'Tarea' })).rejects.toMatchObject({ status: 403 });
    await expect(api.maintenance.complete('mt-0001', png())).rejects.toMatchObject({ status: 403 });
    await expect(api.files.protected('/api/v1/uploads/mt-0005-evidencia.png')).rejects.toMatchObject({
      status: 403,
    });
    await expect(
      api.reports.structuralHealth({ desde: '2026-09-01', hasta: '2026-10-01' }),
    ).rejects.toMatchObject({ status: 403 });
  });

  it('el reporte es un PDF y valida el rango', async () => {
    const api = await apiAs('admin');
    const pdf = await api.reports.structuralHealth({ desde: '2026-09-06', hasta: '2026-10-06' });
    expect(pdf.type).toBe('application/pdf');
    expect(new TextDecoder().decode((await pdf.arrayBuffer()).slice(0, 5))).toBe('%PDF-');
    await expect(
      api.reports.structuralHealth({ desde: '2026-10-06', hasta: '2026-10-01' }),
    ).rejects.toMatchObject({ status: 422 });
  });
});

describe('contrato HTTP crudo del mock', () => {
  async function tokenAdmin(): Promise<string> {
    const services = createTestServices();
    await loginAs(services, 'admin');
    return services.session.getAccessToken() ?? '';
  }
  const auth = (token: string) => ({ Authorization: `Bearer ${token}` });
  const complete = (token: string, init: RequestInit) =>
    fetch('http://localhost/api/v1/maintenance/mt-0001/complete', {
      method: 'POST',
      ...init,
      headers: { ...auth(token), ...(init.headers as Record<string, string> | undefined) },
    });

  it('/uploads sin token responde 401; al residente 403 antes que 404; al admin 404', async () => {
    expect((await fetch('http://localhost/api/v1/uploads/mt-0005-evidencia.png')).status).toBe(401);
    const resident = await apiAs('residente');
    await expect(resident.files.protected('/api/v1/uploads/no-existe.png')).rejects.toMatchObject({
      status: 403,
    });
    const admin = await apiAs('admin');
    await expect(admin.files.protected('/api/v1/uploads/no-existe.png')).rejects.toMatchObject({
      status: 404,
    });
  });

  it('completar sin parte evidence responde 422 UPLOAD_MISSING y no cambia la tarea', async () => {
    const form = new FormData();
    form.append('otro', 'x');
    const res = await complete(await tokenAdmin(), { body: form });
    expect(res.status).toBe(422);
    expect(((await res.json()) as { error: { code: string } }).error.code).toBe('UPLOAD_MISSING');
    expect(db.tasks.find((t) => t.id === 'mt-0001')?.status).toBe('PENDING');
  });

  it('un filename vacío sin bytes (sin archivo elegido) cuenta como faltante', async () => {
    const body =
      '--b\r\nContent-Disposition: form-data; name="evidence"; filename=""\r\nContent-Type: application/octet-stream\r\n\r\n\r\n--b--\r\n';
    const res = await complete(await tokenAdmin(), {
      headers: { 'Content-Type': 'multipart/form-data; boundary=b' },
      body,
    });
    expect(res.status).toBe(422);
    expect(((await res.json()) as { error: { code: string } }).error.code).toBe('UPLOAD_MISSING');
  });

  it('failNextUpload responde 500 una sola vez y el segundo intento funciona', async () => {
    const api = await apiAs('admin');
    db.settings.failNextUpload = true;
    await expect(api.maintenance.complete('mt-0001', png())).rejects.toMatchObject({ status: 500 });
    expect(db.tasks.find((t) => t.id === 'mt-0001')?.status).toBe('PENDING');
    expect(await api.maintenance.complete('mt-0001', png())).toMatchObject({ status: 'DONE' });
  });

  it('crear con due_date null o un día suelto responde 422, como el backend real', async () => {
    const token = await tokenAdmin();
    for (const due_date of [null, '2026-12-01']) {
      const res = await fetch('http://localhost/api/v1/maintenance', {
        method: 'POST',
        headers: { ...auth(token), 'Content-Type': 'application/json' },
        body: JSON.stringify({ description: 'Tarea', due_date }),
      });
      expect(res.status).toBe(422);
    }
  });

  it('un ?status= inválido responde 422', async () => {
    const res = await fetch('http://localhost/api/v1/maintenance?status=NOPE', {
      headers: auth(await tokenAdmin()),
    });
    expect(res.status).toBe(422);
  });

  it('el reporte sin ningún límite devuelve el PDF por defecto', async () => {
    const res = await fetch('http://localhost/api/v1/reports/structural_health', { headers: auth(await tokenAdmin()) });
    expect(res.status).toBe(200);
    expect(res.headers.get('content-type')).toBe('application/pdf');
  });

  it('el reporte con un solo límite o un rango inválido responde 422', async () => {
    const token = await tokenAdmin();
    const queries = [
      '?desde=2026-09-01T05:00:00.000Z',
      '?hasta=2026-10-01T04:59:59.999Z',
      '?desde=hoy&hasta=2026-10-01T04:59:59.999Z',
      '?desde=2026-09-01&hasta=2026-10-01',
      '?desde=2026-10-01T05:00:00.000Z&hasta=2026-10-01T05:00:00.000Z',
    ];
    for (const query of queries) {
      const res = await fetch(`http://localhost/api/v1/reports/structural_health${query}`, {
        headers: auth(token),
      });
      expect(res.status, query).toBe(422);
    }
  });
});
