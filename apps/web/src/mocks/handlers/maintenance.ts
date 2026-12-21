import { maintenanceStatusSchema, type MaintenanceTask } from '@gd/api';
import { EVIDENCE_TYPES, MAX_EVIDENCE_BYTES, validateDescription } from '@gd/domain';
import { HttpResponse, http } from 'msw';
import { authenticate, errorResponse, requireRole } from '../auth';
import { db } from '../db';
import { parseInstant } from '../instant';
import { readEvidence } from '../multipart';
import { inScope, resolveMockTowerScope } from '../towerScope';

function admin(request: Request) {
  const auth = authenticate(request);
  if (auth instanceof Response) return auth;
  return requireRole(auth, ['ADMIN']) ?? auth;
}

function safeName(name: string): string {
  return name.replace(/[^A-Za-z0-9._-]+/g, '-').slice(-60) || 'evidencia';
}

export const maintenanceHandlers = [
  http.get('*/api/v1/maintenance', ({ request }) => {
    const auth = admin(request);
    if (auth instanceof Response) return auth;
    const url = new URL(request.url);
    const scope = resolveMockTowerScope(url);
    if (scope instanceof Response) return scope;
    const status = url.searchParams.get('status');
    if (status !== null && !maintenanceStatusSchema.safeParse(status).success) {
      return errorResponse(422, 'VALIDATION_ERROR', 'Estado inválido', [
        { path: 'status', message: 'Estado inválido' },
      ]);
    }
    const data = db.tasks.filter((task) => (status === null || task.status === status) && inScope(task.tower_id, scope));
    return HttpResponse.json({ count: data.length, data });
  }),

  http.post('*/api/v1/maintenance', async ({ request }) => {
    const auth = admin(request);
    if (auth instanceof Response) return auth;
    const body = (await request.json().catch(() => null)) as {
      description?: unknown;
      due_date?: unknown;
      tower_id?: unknown;
    } | null;
    const description = typeof body?.description === 'string' ? body.description : '';
    const details: { path: string; message: string }[] = [];
    if (validateDescription(description) === 'corta') {
      details.push({ path: 'description', message: 'La descripción debe tener al menos 3 caracteres' });
    }
    // Igual que el backend real (`z.string().datetime().optional()`): ausente o instante UTC; null o un día suelto → 422.
    const dueDate = body?.due_date;
    if (dueDate !== undefined && (typeof dueDate !== 'string' || parseInstant(dueDate) === null)) {
      details.push({ path: 'due_date', message: 'La fecha debe ser un instante ISO-8601 en UTC' });
    }
    if (details.length > 0) return errorResponse(422, 'VALIDATION_ERROR', 'Datos inválidos', details);
    // null o ausente = tarea del conjunto; 'common' no es una torre en el cuerpo (igual que el backend).
    const towerId = body?.tower_id ?? null;
    if (towerId !== null && (typeof towerId !== 'string' || !db.towers.some((t) => t.tower_id === towerId))) {
      return errorResponse(404, 'NOT_FOUND', 'Torre no encontrada');
    }
    const task: MaintenanceTask = {
      id: `mt-${String(db.tasks.length + 1).padStart(4, '0')}`,
      tower_id: towerId,
      description: description.trim(),
      status: 'PENDING',
      due_date: typeof dueDate === 'string' ? dueDate : null,
      completed_at: null,
      completed_by: null,
      evidence_url: null,
    };
    db.tasks.push(task);
    return HttpResponse.json(task, { status: 201 });
  }),

  http.post('*/api/v1/maintenance/:id/complete', async ({ request, params }) => {
    const auth = admin(request);
    if (auth instanceof Response) return auth;
    const task = db.tasks.find((t) => t.id === String(params.id));
    if (!task) return errorResponse(404, 'NOT_FOUND', 'Tarea no encontrada');
    if (task.status === 'DONE') return errorResponse(409, 'ALREADY_DONE', 'La tarea ya está completada');
    if (db.settings.failNextUpload) {
      db.settings.failNextUpload = false;
      return errorResponse(500, 'INTERNAL_ERROR', 'Error simulado');
    }
    const file = await readEvidence(request);
    if (!file) return errorResponse(422, 'UPLOAD_MISSING', 'Falta el archivo de evidencia');
    if (file.bytes.length > MAX_EVIDENCE_BYTES)
      return errorResponse(413, 'UPLOAD_TOO_LARGE', 'El archivo supera 5 MB');
    if (!(EVIDENCE_TYPES as readonly string[]).includes(file.type)) {
      return errorResponse(422, 'UPLOAD_INVALID_TYPE', 'Tipo de archivo no permitido');
    }
    const name = task.id + '-' + safeName(file.name);
    db.files.set(name, { type: file.type, bytes: file.bytes });
    task.status = 'DONE';
    task.completed_at = new Date().toISOString();
    task.completed_by = auth.sub;
    task.evidence_url = `/api/v1/uploads/${name}`;
    return HttpResponse.json(task);
  }),

  http.get('*/api/v1/uploads/:name', ({ request, params }) => {
    const auth = admin(request);
    if (auth instanceof Response) return auth;
    const file = db.files.get(String(params.name));
    if (!file) return errorResponse(404, 'NOT_FOUND', 'Archivo no encontrado');
    return new HttpResponse(file.bytes, { headers: { 'Content-Type': file.type } });
  }),
];
