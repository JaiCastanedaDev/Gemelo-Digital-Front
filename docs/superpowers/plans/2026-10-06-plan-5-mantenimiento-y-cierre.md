# Plan 5 — Mantenimiento, reportes y cierre del MVP

> **For agentic workers:** REQUIRED SUB-SKILL: Use superpowers:subagent-driven-development (recommended) or superpowers:executing-plans to implement this plan task-by-task. Steps use checkbox (`- [ ]`) syntax for tracking.

**Goal:** Que el administrador cree tareas de mantenimiento, las complete subiendo una evidencia (≤5 MB), vea esa evidencia protegida y descargue el reporte de salud estructural en PDF; y dejar el MVP cerrado: política CSP estricta, carga diferida de páginas, activos 3D cacheables, suite de contrato contra el backend real e integración continua.

**Architecture:** La **Parte A** (Tasks 1–8) sigue las capas de siempre: reglas puras en `@gd/domain` (vencimiento, validación de evidencia, rangos de reporte), transporte en `@gd/api` (subida por XHR con progreso real e inyectable, descarga de archivos protegidos con una guarda de origen), hooks en `@gd/query`, backend simulado (multipart, 413, PDF de ejemplo) y páginas `/mantenimiento` y `/reportes` en `apps/web`. La **Parte B** (Tasks 9–11) endurece: rutas con `React.lazy`, URL con hash para el worker de fragments y carpeta versionada para el WASM, CSP inyectada solo en el build y probada con Playwright contra `vite preview`, una suite de contrato que corre contra el backend real cuando hay entorno, y el flujo de CI.

**Tech Stack:** Lo de los Planes 1–4. Sin dependencias nuevas de producción.

**Spec:** `docs/superpowers/specs/2026-10-02-gemelo-digital-front-design.md` (§7.3, §7.4, §10.2, §10.3, §11, §12, §13, §14)

**Punto de partida:** `main` en `fcaefe4` (Planes 1–4 completos). Interfaces existentes que este plan usa tal cual:
- `@gd/api`: `createHttpClient(options)` → `{ get, post, getBlob }` con reintento único tras 401 (`refreshAccessToken` → `waitForReauth`), `ApiError { status, code, details, fieldErrors, retryAfterSeconds }`, `ContractDriftError`, `apiErrorFromResponse`, `buildUrl`, `API_PREFIX = '/api/v1'`; `createApi(http)` ya trae `maintenance.list(status?)`, `maintenance.create({ description, due_date? })` y `reports.structuralHealth({ desde, hasta })` → `Blob`; `maintenanceTaskSchema` `{ id, description, status: 'PENDING'|'IN_PROGRESS'|'DONE', due_date?, completed_at?, completed_by?, evidence_url? }`.
- `@gd/domain`: `bogotaDayStart(date)`, `DAY_MS`, `parseTimestamp`, `formatDate`, `formatDateTime`, `formatNumber`.
- `@gd/query`: `useApi`, `queryKeys`, `POLL_INTERVALS_MS`.
- `apps/web`: `createServices` (`app/services.ts`), `errorMessage` (`app/errorMessage.ts`), `DataState`, `Button`, `ConfirmDialog` (patrón de foco y `aria-modal`), `useToasts`, `useNow`, `useSession`, `RequireRole`, `RouteErrorBoundary`, `routes.tsx` (hoy `mantenimiento` y `reportes` son `PendingSection`), mocks (`authenticate`, `requireRole`, `errorResponse` en `mocks/auth.ts`; `db`, `resetDb`; escenarios), `useMediaQuery` (`features/twin3d/useMediaQuery.ts`), helpers de test (`createTestServices`, `loginAs`, `renderApp`, `renderInApp`).
- El detalle de una alerta ya enlaza a `/mantenimiento?nueva=1&descripcion=<texto>` ("Crear tarea de mantenimiento").
- El panel de sensor ya ignora Escape si hay un `[aria-modal="true"]` abierto.

**Contrato del backend para esta parte (del pedido original):**
- `GET /maintenance?status=PENDING|IN_PROGRESS|DONE` → `{ count, data: tarea[] }`; `POST /maintenance` `{ description (≥3), due_date? }` → tarea.
- `POST /maintenance/:id/complete` (multipart, **un** archivo de evidencia, máx. 5 MB) → tarea `{ id, description, status, due_date, completed_at, completed_by, evidence_url }`.
- Las evidencias (`/api/v1/uploads/...`) requieren `Authorization: Bearer` y rol ADMIN: no sirven en un `<img src>` plano.
- `GET /reports/structural_health?desde&hasta` → PDF en streaming (por defecto últimos 30 días). `monthly_consumption` no existe.
- No hay transición a `IN_PROGRESS`: el MVP solo hace PENDING → DONE.

**Supuestos que el contrato no fija (se validan con la suite de contrato de la Task 11 y quedan en Notas):** el campo multipart se llama `evidence`; `due_date`, `desde` y `hasta` viajan como `YYYY-MM-DD`; tipos aceptados JPG/PNG/WebP/PDF; el tamaño excedido responde 413 con `code` que empieza por `UPLOAD_`.

## Global Constraints

- Todo lo de los Planes 1–4 sigue vigente: UI en español (Colombia); nunca "diagnóstico", "predicción" ni "riesgo de colapso"; fechas en `America/Bogota`; TypeScript `strict` + `noUncheckedIndexedAccess`; prohibido `any` explícito y `dangerouslySetInnerHTML`; `packages/*` no usa globales del navegador (`XMLHttpRequest` y `FormData` se **inyectan** desde `apps/web`).
- **Solo ADMIN**: `/mantenimiento` y `/reportes` siguen bajo `RequireRole ADMIN`; el RESIDENTE no hace ninguna petición a `/maintenance`, `/uploads` ni `/reports`.
- Evidencia: **un** archivo, ≤ 5 MB (`5 * 1024 * 1024` bytes), tipos `image/jpeg`, `image/png`, `image/webp`, `application/pdf`; se valida en el cliente **antes** de subir; el servidor puede responder 413/`UPLOAD_*` igual y se muestra "El archivo supera 5 MB" (o el mensaje según el código).
- El token **nunca** va a un origen que no sea el del backend: una `evidence_url` solo se pide si resuelve dentro de `<baseUrl>/api/v1/`. Sin tokens en URLs ni logs. Las URL de objeto (`blob:`) se revocan al desmontar.
- Formularios: el estado del formulario sobrevive a una expiración de sesión (el modal de re-login ya existe y la petición se reintenta una sola vez); un envío en curso deshabilita el botón (sin dobles envíos).
- Móvil (<768 px): las listas se leen; **crear, completar y generar reporte** muestran "Disponible en tablet o escritorio" (spec §11).
- CSP: se inyecta **solo en el build** de producción; `script-src` sin `'unsafe-inline'` ni `'unsafe-eval'` (se permite `'wasm-unsafe-eval'` por web-ifc); `worker-src 'self' blob:`; `object-src 'none'`; `base-uri 'self'`. Ningún recurso de CDN.
- El chunk inicial `index` no puede crecer respecto a 531,82 kB; tras la Task 9 debe **bajar**. Three.js/`@thatopen`/web-ifc siguen solo en el chunk de `/gemelo`; ECharts sigue diferido.
- Contraste AA en claro y oscuro; objetivos ≥44 px; teclado completo; foco atrapado y restaurado en los diálogos; sin desplazamiento horizontal a 390 px.

## Review Focus

1. **Subida interrumpida**: la sesión expira durante la subida (401 → re-login → se reintenta **una** vez con el mismo archivo), se cae la red, el usuario cancela, el servidor responde 413 o un tipo no permitido, archivo de 0 bytes, doble clic en "Completar". Nunca una tarea completada dos veces ni un formulario que pierde lo escrito. → tests en Task 2 y Task 7.
2. **`evidence_url` no confiable**: URL absoluta a otro host, `//otro.host/x`, `javascript:`, `..` en la ruta, o una respuesta que no es la imagen/PDF esperado. El token no sale del backend; se muestra "No se puede abrir la evidencia". → tests en Task 2 y Task 5.
3. **Fechas en Bogotá**: una tarea vence al **terminar** su día en Bogotá (no a medianoche UTC); el rango del reporte exige `desde < hasta ≤ hoy` (hoy en Bogotá); parámetros de URL inválidos se ignoran. → tests en Task 1, Task 6 y Task 8.
4. **CSP que no rompe nada**: gráficas, worker de reducción, visor 3D (WASM y workers `blob:`), service worker de mocks, imágenes `blob:` de evidencia y la descarga del PDF funcionan con la política activa; cero violaciones en consola. → e2e en Task 10.
5. **Carga diferida que falla**: si un chunk de ruta no descarga (despliegue nuevo, red caída) se ve un error con "Reintentar"/"Recargar", nunca una pantalla en blanco; las pruebas existentes siguen verdes con rutas asíncronas. → tests en Task 9.

---

## Estructura de archivos

```
packages/
├─ domain/src/   maintenance.ts · reports.ts (+tests) · index.ts
├─ api/src/      http.ts (upload, getBlobByUrl, resolveApiUrl) · errors.ts (apiErrorFromBody) · endpoints.ts (+tests)
└─ query/src/    keys.ts · intervals.ts · maintenance.ts (hooks y mutaciones) (+tests) · index.ts
apps/web/
├─ src/ui/                 Dialog.tsx · Dialog.module.css · useObjectUrl.ts · downloadBlob.ts · useMediaQuery.ts (movido) (+tests)
├─ src/features/files/     ProtectedFile.tsx · Files.module.css (+test)
├─ src/features/maintenance/  maintenanceView.ts · MaintenancePage.tsx · TaskList.tsx · CreateTaskDialog.tsx
│                             CompleteTaskDialog.tsx · EvidenceDialog.tsx · Maintenance.module.css (+tests)
├─ src/features/reports/   ReportsPage.tsx · Reports.module.css (+test)
├─ src/mocks/              handlers/maintenance.ts · handlers/reports.ts · seed.ts · db.ts · samplePdf.ts
├─ src/app/                routes.tsx (lazy) · services.ts (XHR/FormData) · errorMessage.ts (413) · layout/RouteErrorBoundary.tsx
├─ csp.ts · vite.config.ts · scripts/twin-assets.mjs · scripts/copy-3d-assets.mjs
├─ e2e/  maintenance.spec.ts · reports.spec.ts · mobile-forms.spec.ts
├─ e2e-csp/ csp.spec.ts · playwright.csp.config.ts · .env.e2e
└─ contract/ contract.test.ts · vitest.contract.config.ts
.github/workflows/ci.yml
docs/despliegue.md
```

---

# Parte A — Mantenimiento y reportes

### Task 1: Reglas de mantenimiento y de reportes (`@gd/domain`)

**Files:**
- Create: `packages/domain/src/maintenance.ts`, `maintenance.test.ts`, `reports.ts`, `reports.test.ts`
- Modify: `packages/domain/src/index.ts`

**Interfaces:**
- Consumes: `bogotaDayStart`, `DAY_MS`, `parseTimestamp`.
- Produces:
  - `MAX_EVIDENCE_BYTES = 5 * 1024 * 1024`; `EVIDENCE_TYPES = ['image/jpeg','image/png','image/webp','application/pdf'] as const`; `EVIDENCE_ACCEPT = EVIDENCE_TYPES.join(',')`; `type EvidenceIssue = 'vacio' | 'tamano' | 'tipo'`; `validateEvidence(file: { size: number; type: string }): EvidenceIssue | null`; `isImageType(type: string): boolean`
  - `type TaskStatus = 'PENDING' | 'IN_PROGRESS' | 'DONE'`; `interface TaskLike { id: string; status: TaskStatus; due_date?: string | null; completed_at?: string | null }`; `dueInstant(dueDate: string | null | undefined): number | null` (fin del día en Bogotá si es `YYYY-MM-DD`; el instante dado si es ISO completo); `isOverdue(task: TaskLike, now: Date): boolean`; `sortTasks<T extends TaskLike>(tasks: readonly T[], now: Date): T[]`
  - `DESCRIPTION_MIN = 3`, `DESCRIPTION_MAX = 500`; `type DescriptionIssue = 'corta' | 'larga'`; `validateDescription(text: string): DescriptionIssue | null`; `cleanDescription(raw: string): string` (quita caracteres de control, recorta y limita a 500)
  - `bogotaToday(now: Date): string` (`YYYY-MM-DD`); `addDays(date: string, days: number): string | null`; `REPORT_PRESETS = [7, 30, 90] as const`; `DEFAULT_REPORT_DAYS = 30`; `presetRange(days: number, now: Date): { desde: string; hasta: string }`; `type ReportRangeIssue = 'formato' | 'orden' | 'futuro'`; `validateReportRange(desde: string, hasta: string, now: Date): ReportRangeIssue | null`; `reportFileName(desde: string, hasta: string): string`

- [ ] **Step 1: Escribir los tests que fallan**

`packages/domain/src/maintenance.test.ts`:
```ts
import { describe, expect, it } from 'vitest';
import {
  MAX_EVIDENCE_BYTES,
  cleanDescription,
  dueInstant,
  isImageType,
  isOverdue,
  sortTasks,
  validateDescription,
  validateEvidence,
} from './maintenance';

describe('validateEvidence', () => {
  it('acepta imagen o PDF de hasta 5 MB exactos', () => {
    expect(validateEvidence({ size: MAX_EVIDENCE_BYTES, type: 'image/jpeg' })).toBeNull();
    expect(validateEvidence({ size: 1, type: 'application/pdf' })).toBeNull();
  });
  it('rechaza vacío, tamaño excedido y tipo no permitido (en ese orden)', () => {
    expect(validateEvidence({ size: 0, type: 'image/png' })).toBe('vacio');
    expect(validateEvidence({ size: MAX_EVIDENCE_BYTES + 1, type: 'image/png' })).toBe('tamano');
    expect(validateEvidence({ size: 10, type: 'application/zip' })).toBe('tipo');
    expect(validateEvidence({ size: 10, type: '' })).toBe('tipo');
    expect(validateEvidence({ size: MAX_EVIDENCE_BYTES + 1, type: 'video/mp4' })).toBe('tamano');
  });
  it('distingue imágenes de PDF', () => {
    expect(isImageType('image/webp')).toBe(true);
    expect(isImageType('application/pdf')).toBe(false);
  });
});

describe('vencimiento', () => {
  it('una fecha sin hora vence al terminar ese día en Bogotá (05:00Z del día siguiente)', () => {
    expect(dueInstant('2026-10-06')).toBe(Date.parse('2026-10-07T05:00:00Z'));
    expect(dueInstant('2026-10-06T15:00:00Z')).toBe(Date.parse('2026-10-06T15:00:00Z'));
    expect(dueInstant(null)).toBeNull();
    expect(dueInstant('ayer')).toBeNull();
  });
  it('no está vencida durante su día en Bogotá aunque en UTC ya sea el siguiente', () => {
    const task = { id: 't', status: 'PENDING' as const, due_date: '2026-10-06' };
    expect(isOverdue(task, new Date('2026-10-07T03:00:00Z'))).toBe(false); // 6 oct, 10 p. m. en Bogotá
    expect(isOverdue(task, new Date('2026-10-07T05:00:01Z'))).toBe(true);
  });
  it('una tarea completada o sin fecha nunca está vencida', () => {
    const now = new Date('2026-12-01T00:00:00Z');
    expect(isOverdue({ id: 't', status: 'DONE', due_date: '2026-10-06' }, now)).toBe(false);
    expect(isOverdue({ id: 't', status: 'PENDING', due_date: null }, now)).toBe(false);
    expect(isOverdue({ id: 't', status: 'IN_PROGRESS', due_date: '2026-10-06' }, now)).toBe(true);
  });
});

describe('sortTasks', () => {
  const now = new Date('2026-10-06T15:00:00Z');
  it('vencidas primero, luego por fecha de vencimiento, sin fecha al final', () => {
    const tasks = [
      { id: 'sin-fecha', status: 'PENDING' as const, due_date: null },
      { id: 'futura', status: 'PENDING' as const, due_date: '2026-10-20' },
      { id: 'vencida', status: 'PENDING' as const, due_date: '2026-10-01' },
      { id: 'pronto', status: 'PENDING' as const, due_date: '2026-10-08' },
    ];
    expect(sortTasks(tasks, now).map((t) => t.id)).toEqual(['vencida', 'pronto', 'futura', 'sin-fecha']);
  });
  it('las completadas van de la más reciente a la más antigua y no muta la entrada', () => {
    const tasks = [
      { id: 'a', status: 'DONE' as const, completed_at: '2026-10-01T10:00:00Z' },
      { id: 'b', status: 'DONE' as const, completed_at: '2026-10-05T10:00:00Z' },
    ];
    expect(sortTasks(tasks, now).map((t) => t.id)).toEqual(['b', 'a']);
    expect(tasks.map((t) => t.id)).toEqual(['a', 'b']);
  });
});

describe('descripción', () => {
  it('exige al menos 3 caracteres útiles y como máximo 500', () => {
    expect(validateDescription('  ab ')).toBe('corta');
    expect(validateDescription('abc')).toBeNull();
    expect(validateDescription('x'.repeat(501))).toBe('larga');
  });
  it('limpia caracteres de control y recorta', () => {
    expect(cleanDescription('  Revisar\u0000 bomba\n\t ')).toBe('Revisar bomba');
    expect(cleanDescription('x'.repeat(600))).toHaveLength(500);
  });
});
```

`packages/domain/src/reports.test.ts`:
```ts
import { describe, expect, it } from 'vitest';
import { addDays, bogotaToday, presetRange, reportFileName, validateReportRange } from './reports';

const NOW = new Date('2026-10-07T03:30:00Z'); // 6 oct, 10:30 p. m. en Bogotá

describe('fechas de Bogotá', () => {
  it('hoy es el día de Bogotá, no el de UTC', () => {
    expect(bogotaToday(NOW)).toBe('2026-10-06');
  });
  it('suma y resta días cruzando meses y años', () => {
    expect(addDays('2026-10-06', -30)).toBe('2026-09-06');
    expect(addDays('2026-12-31', 1)).toBe('2027-01-01');
    expect(addDays('2026-02-30', 1)).toBeNull();
  });
});

describe('rangos de reporte', () => {
  it('el preset de 30 días termina hoy', () => {
    expect(presetRange(30, NOW)).toEqual({ desde: '2026-09-06', hasta: '2026-10-06' });
    expect(presetRange(7, NOW)).toEqual({ desde: '2026-09-29', hasta: '2026-10-06' });
  });
  it('valida formato, orden y que no pase de hoy', () => {
    expect(validateReportRange('2026-09-06', '2026-10-06', NOW)).toBeNull();
    expect(validateReportRange('06/09/2026', '2026-10-06', NOW)).toBe('formato');
    expect(validateReportRange('2026-10-06', '2026-10-06', NOW)).toBe('orden');
    expect(validateReportRange('2026-10-07', '2026-10-01', NOW)).toBe('orden');
    expect(validateReportRange('2026-10-01', '2026-10-07', NOW)).toBe('futuro');
  });
  it('nombre del archivo', () => {
    expect(reportFileName('2026-09-06', '2026-10-06')).toBe('salud-estructural_2026-09-06_2026-10-06.pdf');
  });
});
```

- [ ] **Step 2: Correr y verificar que fallan**

Run: `pnpm --filter @gd/domain test`
Expected: FAIL — no se resuelven `./maintenance` ni `./reports`.

- [ ] **Step 3: Implementar**

`packages/domain/src/maintenance.ts`:
```ts
import { parseTimestamp } from './time';
import { DAY_MS, bogotaDayStart } from './timeRange';

/** Tope de la evidencia: 5 MB (contrato del backend). */
export const MAX_EVIDENCE_BYTES = 5 * 1024 * 1024;
export const EVIDENCE_TYPES = ['image/jpeg', 'image/png', 'image/webp', 'application/pdf'] as const;
export const EVIDENCE_ACCEPT = EVIDENCE_TYPES.join(',');

export type EvidenceIssue = 'vacio' | 'tamano' | 'tipo';

export function validateEvidence(file: { size: number; type: string }): EvidenceIssue | null {
  if (file.size <= 0) return 'vacio';
  if (file.size > MAX_EVIDENCE_BYTES) return 'tamano';
  if (!(EVIDENCE_TYPES as readonly string[]).includes(file.type)) return 'tipo';
  return null;
}

export function isImageType(type: string): boolean {
  return type.startsWith('image/');
}

export type TaskStatus = 'PENDING' | 'IN_PROGRESS' | 'DONE';

export interface TaskLike {
  id: string;
  status: TaskStatus;
  due_date?: string | null;
  completed_at?: string | null;
}

const DATE_ONLY = /^\d{4}-\d{2}-\d{2}$/;

/** Una fecha sin hora vence al terminar ese día en Bogotá. */
export function dueInstant(dueDate: string | null | undefined): number | null {
  if (!dueDate) return null;
  if (DATE_ONLY.test(dueDate)) {
    const start = bogotaDayStart(dueDate);
    return start === null ? null : start + DAY_MS;
  }
  return parseTimestamp(dueDate)?.getTime() ?? null;
}

export function isOverdue(task: TaskLike, now: Date): boolean {
  if (task.status === 'DONE') return false;
  const due = dueInstant(task.due_date);
  return due !== null && now.getTime() >= due;
}

/** Vencidas primero; luego por vencimiento (sin fecha al final). Las completadas, de la más reciente a la más antigua. */
export function sortTasks<T extends TaskLike>(tasks: readonly T[], now: Date): T[] {
  const completedAt = (task: T) => parseTimestamp(task.completed_at)?.getTime() ?? 0;
  const due = (task: T) => dueInstant(task.due_date) ?? Number.POSITIVE_INFINITY;
  return [...tasks].sort((a, b) => {
    if (a.status === 'DONE' || b.status === 'DONE') {
      if (a.status !== b.status) return a.status === 'DONE' ? 1 : -1;
      return completedAt(b) - completedAt(a);
    }
    const overdue = Number(isOverdue(b, now)) - Number(isOverdue(a, now));
    return overdue || due(a) - due(b);
  });
}

export const DESCRIPTION_MIN = 3;
export const DESCRIPTION_MAX = 500;
export type DescriptionIssue = 'corta' | 'larga';

export function validateDescription(text: string): DescriptionIssue | null {
  const trimmed = text.trim();
  if (trimmed.length < DESCRIPTION_MIN) return 'corta';
  if (trimmed.length > DESCRIPTION_MAX) return 'larga';
  return null;
}

/** Texto que llega por URL (`?descripcion=`): sin caracteres de control, recortado y acotado. */
export function cleanDescription(raw: string): string {
  let out = '';
  for (const char of raw) {
    const code = char.codePointAt(0) ?? 0;
    out += code < 32 || code === 127 ? ' ' : char;
  }
  return out.replace(/\s+/g, ' ').trim().slice(0, DESCRIPTION_MAX);
}
```

`packages/domain/src/reports.ts`:
```ts
import { TIME_ZONE } from './format';
import { DAY_MS, bogotaDayStart } from './timeRange';

const isoDay = new Intl.DateTimeFormat('en-CA', { timeZone: TIME_ZONE, year: 'numeric', month: '2-digit', day: '2-digit' });

/** Día de hoy en Bogotá como `YYYY-MM-DD`. */
export function bogotaToday(now: Date): string {
  return isoDay.format(now);
}

export function addDays(date: string, days: number): string | null {
  const start = bogotaDayStart(date);
  return start === null ? null : isoDay.format(new Date(start + days * DAY_MS));
}

export const REPORT_PRESETS = [7, 30, 90] as const;
export const DEFAULT_REPORT_DAYS = 30;

export function presetRange(days: number, now: Date): { desde: string; hasta: string } {
  const hasta = bogotaToday(now);
  return { desde: addDays(hasta, -days) ?? hasta, hasta };
}

export type ReportRangeIssue = 'formato' | 'orden' | 'futuro';

/** Regla del spec: desde < hasta ≤ hoy (hoy en Bogotá). */
export function validateReportRange(desde: string, hasta: string, now: Date): ReportRangeIssue | null {
  const from = bogotaDayStart(desde);
  const to = bogotaDayStart(hasta);
  if (from === null || to === null) return 'formato';
  if (from >= to) return 'orden';
  const today = bogotaDayStart(bogotaToday(now));
  if (today !== null && to > today) return 'futuro';
  return null;
}

export function reportFileName(desde: string, hasta: string): string {
  return `salud-estructural_${desde}_${hasta}.pdf`;
}
```
(Si `Intl` con `en-CA` no devuelve `YYYY-MM-DD` en este Node, armar la cadena con `formatToParts`; el test lo detecta.)

Añadir a `packages/domain/src/index.ts`:
```ts
export * from './maintenance';
export * from './reports';
```

- [ ] **Step 4: Correr y verificar que pasan**

Run: `pnpm --filter @gd/domain test; pnpm --filter @gd/domain typecheck; pnpm lint`
Expected: PASS.

- [ ] **Step 5: Commit**

```
git add packages/domain
git commit -m "feat(domain): reglas de mantenimiento, evidencia y rangos de reporte"
```

---

### Task 2: Subida con progreso y archivos protegidos (`@gd/api`)

**Files:**
- Modify: `packages/api/src/http.ts`, `packages/api/src/errors.ts`, `packages/api/src/endpoints.ts`, `packages/api/src/http.test.ts`, `packages/api/src/endpoints.test.ts`
- Modify: `apps/web/src/app/services.ts`, `apps/web/src/app/errorMessage.ts`, `apps/web/src/app/errorMessage.test.ts`

**Interfaces:**
- Consumes: `ApiError`, `errorEnvelopeSchema`, `buildUrl`, `API_PREFIX`.
- Produces:
  - `errors.ts`: `apiErrorFromBody(status: number, body: unknown, statusText: string, retryAfter: string | null): ApiError` (lo usa también `apiErrorFromResponse`).
  - `http.ts`:
    - `interface UploadProgress { loaded: number; total: number; lengthComputable: boolean }`
    - `interface XhrLike { open(method: string, url: string): void; setRequestHeader(name: string, value: string): void; send(body: unknown): void; abort(): void; readonly status: number; readonly statusText: string; readonly responseText: string; getResponseHeader(name: string): string | null; upload: { onprogress: ((event: UploadProgress) => void) | null }; onload: (() => void) | null; onerror: (() => void) | null; onabort: (() => void) | null }`
    - `interface FormDataLike { append(name: string, value: unknown, fileName?: string): void }`
    - `HttpClientOptions` gana `createXhr?: () => XhrLike` y `createFormData?: () => FormDataLike` (los inyecta `apps/web`; el paquete no toca globales).
    - `interface UploadOptions<S> { schema: S; file: unknown; fieldName: string; fileName?: string; onProgress?: (fraction: number) => void; signal?: AbortSignal }`
    - `HttpClient.upload<S>(path, options): Promise<z.output<S>>` — POST multipart; progreso 0–1; **un** reintento tras 401 (refresh → reauth) reenviando el mismo archivo; errores → `ApiError` (incluye 413); abortar → error con `name: 'AbortError'`; sin transporte → `ApiError { status: 0, code: 'UPLOAD_UNSUPPORTED' }`.
    - `resolveApiUrl(baseUrl: string, target: string): string | null` — devuelve la URL final solo si `target` queda dentro de `<baseUrl>/api/v1/`; `null` para otro host, `//host`, otros esquemas, barras invertidas o segmentos `..`.
    - `HttpClient.getBlobByUrl(target: string, options?: { signal?: AbortSignal }): Promise<Blob>` — usa `resolveApiUrl`; si es `null` lanza `ApiError { status: 0, code: 'UNSAFE_URL' }` **sin hacer ninguna petición**.
  - `endpoints.ts`: `maintenance.complete(id: string, file: unknown, options?: { fileName?: string; onProgress?: (fraction: number) => void; signal?: AbortSignal })` → tarea (campo multipart `evidence`); `files.protected(url: string, signal?: AbortSignal): Promise<Blob>`.
  - `errorMessage`: 413 o `code` que empieza por `UPLOAD_` → "El archivo supera 5 MB." para `UPLOAD_TOO_LARGE`/413 sin código conocido; `UPLOAD_INVALID_TYPE` → "Formato no permitido. Usa JPG, PNG, WebP o PDF."; `UNSAFE_URL` → "No se puede abrir la evidencia."; `UPLOAD_UNSUPPORTED` → "Este dispositivo no permite subir archivos."

- [ ] **Step 1: Escribir los tests que fallan**

Añadir a `packages/api/src/http.test.ts` (reutilizar el `setup` del archivo para el cliente; el XHR es un doble inyectado):
```ts
import { z } from 'zod';
import { ApiError } from './errors';
import { createHttpClient, resolveApiUrl, type XhrLike } from './http';

class FakeXhr implements XhrLike {
  static instances: FakeXhr[] = [];
  method = '';
  url = '';
  headers: Record<string, string> = {};
  body: unknown = null;
  status = 0;
  statusText = '';
  responseText = '';
  aborted = false;
  upload: XhrLike['upload'] = { onprogress: null };
  onload: (() => void) | null = null;
  onerror: (() => void) | null = null;
  onabort: (() => void) | null = null;
  constructor() {
    FakeXhr.instances.push(this);
  }
  open(method: string, url: string) {
    this.method = method;
    this.url = url;
  }
  setRequestHeader(name: string, value: string) {
    this.headers[name] = value;
  }
  send(body: unknown) {
    this.body = body;
  }
  abort() {
    this.aborted = true;
    this.onabort?.();
  }
  getResponseHeader() {
    return null;
  }
  respond(status: number, body: unknown) {
    this.status = status;
    this.responseText = typeof body === 'string' ? body : JSON.stringify(body);
    this.onload?.();
  }
}

class FakeForm {
  entries: Array<[string, unknown, string | undefined]> = [];
  append(name: string, value: unknown, fileName?: string) {
    this.entries.push([name, value, fileName]);
  }
}

const taskSchema = z.object({ id: z.string(), status: z.string() });
const file = { size: 3, type: 'image/png' };

function uploadClient(overrides: Partial<Parameters<typeof createHttpClient>[0]> = {}) {
  FakeXhr.instances = [];
  let token = 'tok-1';
  const refresh = vi.fn(async () => {
    token = 'tok-2';
    return true;
  });
  const client = createHttpClient({
    baseUrl: 'https://api.test',
    getAccessToken: () => token,
    refreshAccessToken: refresh,
    validation: 'strict',
    createXhr: () => new FakeXhr(),
    createFormData: () => new FakeForm(),
    ...overrides,
  });
  return { client, refresh };
}
const settle = () => new Promise<void>((resolve) => setTimeout(resolve, 0));

describe('upload', () => {
  it('envía multipart con Bearer, informa el progreso y valida la respuesta', async () => {
    const { client } = uploadClient();
    const progress: number[] = [];
    const promise = client.upload('/maintenance/t1/complete', {
      schema: taskSchema, file, fieldName: 'evidence', fileName: 'foto.png', onProgress: (f) => progress.push(f),
    });
    await settle();
    const xhr = FakeXhr.instances[0]!;
    expect(xhr.method).toBe('POST');
    expect(xhr.url).toBe('https://api.test/api/v1/maintenance/t1/complete');
    expect(xhr.headers.Authorization).toBe('Bearer tok-1');
    expect(xhr.headers['Content-Type']).toBeUndefined(); // lo pone el navegador con el boundary
    expect((xhr.body as FakeForm).entries).toEqual([['evidence', file, 'foto.png']]);
    xhr.upload.onprogress?.({ loaded: 1, total: 4, lengthComputable: true });
    xhr.upload.onprogress?.({ loaded: 9, total: 4, lengthComputable: true });
    xhr.respond(200, { id: 't1', status: 'DONE' });
    await expect(promise).resolves.toEqual({ id: 't1', status: 'DONE' });
    expect(progress).toEqual([0.25, 1]);
  });

  it('tras un 401 renueva el token y reenvía el mismo archivo una sola vez', async () => {
    const { client, refresh } = uploadClient();
    const promise = client.upload('/x', { schema: taskSchema, file, fieldName: 'evidence' });
    await settle();
    FakeXhr.instances[0]!.respond(401, { error: { code: 'UNAUTHORIZED', message: 'x' } });
    await settle();
    expect(refresh).toHaveBeenCalledTimes(1);
    const second = FakeXhr.instances[1]!;
    expect(second.headers.Authorization).toBe('Bearer tok-2');
    expect((second.body as FakeForm).entries[0]?.[1]).toBe(file);
    second.respond(401, { error: { code: 'UNAUTHORIZED', message: 'x' } });
    await expect(promise).rejects.toMatchObject({ status: 401 });
    expect(FakeXhr.instances).toHaveLength(2);
  });

  it('413 es un ApiError con el código del servidor', async () => {
    const { client } = uploadClient();
    const promise = client.upload('/x', { schema: taskSchema, file, fieldName: 'evidence' });
    await settle();
    FakeXhr.instances[0]!.respond(413, { error: { code: 'UPLOAD_TOO_LARGE', message: 'Muy grande' } });
    await expect(promise).rejects.toMatchObject({ name: 'ApiError', status: 413, code: 'UPLOAD_TOO_LARGE' });
  });

  it('un fallo de red es NETWORK_ERROR y abortar rechaza con AbortError', async () => {
    const { client } = uploadClient();
    const failed = client.upload('/x', { schema: taskSchema, file, fieldName: 'evidence' });
    await settle();
    FakeXhr.instances[0]!.onerror?.();
    await expect(failed).rejects.toMatchObject({ code: 'NETWORK_ERROR' });

    const controller = new AbortController();
    const aborted = client.upload('/x', { schema: taskSchema, file, fieldName: 'evidence', signal: controller.signal });
    await settle();
    controller.abort();
    await expect(aborted).rejects.toMatchObject({ name: 'AbortError' });
    expect(FakeXhr.instances[1]!.aborted).toBe(true);
  });

  it('una respuesta fuera de contrato lanza ContractDriftError y sin transporte lanza UPLOAD_UNSUPPORTED', async () => {
    const { client } = uploadClient();
    const drift = client.upload('/x', { schema: taskSchema, file, fieldName: 'evidence' });
    await settle();
    FakeXhr.instances[0]!.respond(200, { nada: true });
    await expect(drift).rejects.toMatchObject({ name: 'ContractDriftError' });

    const { client: bare } = uploadClient({ createXhr: undefined, createFormData: undefined });
    await expect(bare.upload('/x', { schema: taskSchema, file, fieldName: 'evidence' })).rejects.toMatchObject({
      code: 'UPLOAD_UNSUPPORTED',
    });
  });
});

describe('resolveApiUrl / getBlobByUrl', () => {
  it('acepta rutas del API y URLs absolutas del mismo origen', () => {
    expect(resolveApiUrl('https://api.test', '/api/v1/uploads/a.png')).toBe('https://api.test/api/v1/uploads/a.png');
    expect(resolveApiUrl('https://api.test', 'https://api.test/api/v1/uploads/a.png')).toBe(
      'https://api.test/api/v1/uploads/a.png',
    );
    expect(resolveApiUrl('', '/api/v1/uploads/a.png')).toBe('/api/v1/uploads/a.png');
  });
  it('rechaza otros orígenes, esquemas, rutas fuera del API y trucos de ruta', () => {
    for (const target of [
      'https://evil.test/api/v1/uploads/a.png',
      '//evil.test/api/v1/uploads/a.png',
      'javascript:alert(1)',
      'data:text/html,x',
      '/otra/ruta.png',
      '/api/v1/../admin',
      '/api/v1/uploads/%2e%2e/secreto',
      '\\\\evil.test\\api\\v1\\x',
      'https://api.test.evil.test/api/v1/x',
      '',
    ]) {
      expect(resolveApiUrl('https://api.test', target), target).toBeNull();
    }
    expect(resolveApiUrl('', 'https://api.test/api/v1/uploads/a.png')).toBeNull();
  });
  it('getBlobByUrl no hace ninguna petición a una URL insegura', async () => {
    const fetchSpy = vi.fn(async () => new Response('x'));
    const client = createHttpClient({
      baseUrl: 'https://api.test',
      getAccessToken: () => 'tok',
      refreshAccessToken: async () => false,
      validation: 'strict',
      fetch: fetchSpy,
    });
    await expect(client.getBlobByUrl('https://evil.test/api/v1/x')).rejects.toBeInstanceOf(ApiError);
    await expect(client.getBlobByUrl('https://evil.test/api/v1/x')).rejects.toMatchObject({ code: 'UNSAFE_URL' });
    expect(fetchSpy).not.toHaveBeenCalled();
    await client.getBlobByUrl('/api/v1/uploads/a.png');
    expect(fetchSpy).toHaveBeenCalledTimes(1);
    const [url, init] = fetchSpy.mock.calls[0] as unknown as [string, { headers: Record<string, string> }];
    expect(url).toBe('https://api.test/api/v1/uploads/a.png');
    expect(init.headers.Authorization).toBe('Bearer tok');
  });
});
```
(Importar `vi`, `describe`, `expect`, `it` de `vitest` si el archivo no los trae todos.)

Añadir a `packages/api/src/endpoints.test.ts`:
```ts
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
```

Añadir a `apps/web/src/app/errorMessage.test.ts`:
```ts
it('traduce los errores de subida y de evidencia', () => {
  expect(errorMessage(new ApiError({ status: 413, code: 'UPLOAD_TOO_LARGE', message: 'x' }))).toBe('El archivo supera 5 MB.');
  expect(errorMessage(new ApiError({ status: 413, code: 'HTTP_413', message: 'x' }))).toBe('El archivo supera 5 MB.');
  expect(errorMessage(new ApiError({ status: 422, code: 'UPLOAD_INVALID_TYPE', message: 'x' }))).toBe(
    'Formato no permitido. Usa JPG, PNG, WebP o PDF.',
  );
  expect(errorMessage(new ApiError({ status: 0, code: 'UNSAFE_URL', message: 'x' }))).toBe('No se puede abrir la evidencia.');
  expect(errorMessage(new ApiError({ status: 0, code: 'UPLOAD_UNSUPPORTED', message: 'x' }))).toBe(
    'Este dispositivo no permite subir archivos.',
  );
});
```

- [ ] **Step 2: Correr y verificar que fallan**

Run: `pnpm --filter @gd/api test; pnpm --filter @gd/web exec vitest run src/app/errorMessage.test.ts`
Expected: FAIL — `upload`, `resolveApiUrl`, `getBlobByUrl`, `maintenance.complete`, `files` no existen.

- [ ] **Step 3: Implementar**

En `packages/api/src/errors.ts`, extraer el cuerpo de `apiErrorFromResponse`:
```ts
export function apiErrorFromBody(status: number, body: unknown, statusText: string, retryAfter: string | null): ApiError {
  const retryAfterSeconds = parseRetryAfter(retryAfter);
  const parsed = errorEnvelopeSchema.safeParse(body);
  if (parsed.success) {
    return new ApiError({
      status,
      code: parsed.data.error.code,
      message: parsed.data.error.message,
      details: parsed.data.error.details ?? null,
      retryAfterSeconds,
    });
  }
  return new ApiError({ status, code: `HTTP_${status}`, message: statusText || 'Error desconocido', retryAfterSeconds });
}

export async function apiErrorFromResponse(response: Response): Promise<ApiError> {
  let body: unknown = null;
  try {
    body = await response.json();
  } catch {
    body = null;
  }
  return apiErrorFromBody(response.status, body, response.statusText, response.headers.get('Retry-After'));
}
```

En `packages/api/src/http.ts`:
```ts
export interface UploadProgress {
  loaded: number;
  total: number;
  lengthComputable: boolean;
}

/** Lo mínimo de XMLHttpRequest que se usa (fetch no informa el progreso de subida). Lo inyecta la app. */
export interface XhrLike {
  open(method: string, url: string): void;
  setRequestHeader(name: string, value: string): void;
  send(body: unknown): void;
  abort(): void;
  readonly status: number;
  readonly statusText: string;
  readonly responseText: string;
  getResponseHeader(name: string): string | null;
  upload: { onprogress: ((event: UploadProgress) => void) | null };
  onload: (() => void) | null;
  onerror: (() => void) | null;
  onabort: (() => void) | null;
}

export interface FormDataLike {
  append(name: string, value: unknown, fileName?: string): void;
}

export interface UploadOptions<S extends z.ZodType> {
  schema: S;
  file: unknown;
  fieldName: string;
  fileName?: string;
  onProgress?: (fraction: number) => void;
  signal?: AbortSignal;
}

/**
 * URL final de un recurso protegido, o null si no queda dentro de `<baseUrl>/api/v1/`.
 * El token solo viaja al backend: nunca a otro host, esquema o ruta.
 */
export function resolveApiUrl(baseUrl: string, target: string): string | null {
  if (!target || target.includes('\\')) return null;
  let path: string;
  if (target.startsWith('/') && !target.startsWith('//')) {
    path = target;
  } else {
    if (!baseUrl) return null;
    let parsed: URL;
    let base: URL;
    try {
      parsed = new URL(target);
      base = new URL(baseUrl);
    } catch {
      return null;
    }
    if (parsed.origin !== base.origin) return null;
    path = `${parsed.pathname}${parsed.search}`;
  }
  let decoded: string;
  try {
    decoded = decodeURIComponent(path);
  } catch {
    return null;
  }
  if (!decoded.startsWith(`${API_PREFIX}/`)) return null;
  if (decoded.split(/[/?#]/).includes('..')) return null;
  return `${baseUrl}${path}`;
}
```
(`URL` existe en Node y en el navegador: no es un global prohibido para `packages/*`.)

Añadir a `HttpClientOptions`: `createXhr?: () => XhrLike;` y `createFormData?: () => FormDataLike;`. Añadir a `HttpClient`:
```ts
  upload<S extends z.ZodType>(path: string, options: UploadOptions<S>): Promise<z.output<S>>;
  getBlobByUrl(target: string, options?: { signal?: AbortSignal }): Promise<Blob>;
```
Refactor mínimo dentro de `createHttpClient`: separar la validación de `parse` en `validate(data, schema, method, path)` (el `safeParse` + `onContractDrift` + `ContractDriftError` actuales) para reutilizarla, y que `send` acepte una URL ya construida (`sendUrl(url, init, retried)`) para `getBlobByUrl`. Implementación nueva:
```ts
  function abortError(): Error {
    const error = new Error('Subida cancelada');
    error.name = 'AbortError';
    return error;
  }

  function uploadOnce<S extends z.ZodType>(path: string, upload: UploadOptions<S>): Promise<{ status: number; xhr: XhrLike }> {
    const { createXhr, createFormData } = options;
    if (!createXhr || !createFormData) {
      return Promise.reject(
        new ApiError({ status: 0, code: 'UPLOAD_UNSUPPORTED', message: 'Este entorno no permite subir archivos' }),
      );
    }
    return new Promise((resolve, reject) => {
      if (upload.signal?.aborted) {
        reject(abortError());
        return;
      }
      const xhr = createXhr();
      const form = createFormData();
      form.append(upload.fieldName, upload.file, upload.fileName);
      const onAbort = () => xhr.abort();
      const cleanup = () => upload.signal?.removeEventListener('abort', onAbort);
      xhr.open('POST', buildUrl(options.baseUrl, path));
      xhr.setRequestHeader('Accept', 'application/json');
      const token = options.getAccessToken();
      if (token) xhr.setRequestHeader('Authorization', `Bearer ${token}`);
      // Sin Content-Type: el navegador pone multipart/form-data con su boundary.
      xhr.upload.onprogress = (event) => {
        if (event.lengthComputable && event.total > 0) upload.onProgress?.(Math.min(1, event.loaded / event.total));
      };
      xhr.onload = () => {
        cleanup();
        resolve({ status: xhr.status, xhr });
      };
      xhr.onerror = () => {
        cleanup();
        reject(networkError(null));
      };
      xhr.onabort = () => {
        cleanup();
        reject(abortError());
      };
      upload.signal?.addEventListener('abort', onAbort, { once: true });
      xhr.send(form);
    });
  }

  async function doUpload<S extends z.ZodType>(path: string, upload: UploadOptions<S>, retried = false): Promise<z.output<S>> {
    const { status, xhr } = await uploadOnce(path, upload);
    if (status === 401 && !retried) {
      let renewed = await options.refreshAccessToken();
      if (!renewed && options.waitForReauth) renewed = await options.waitForReauth();
      if (renewed) return doUpload(path, upload, true); // mismo archivo, una sola vez
    }
    let body: unknown = null;
    try {
      body = JSON.parse(xhr.responseText);
    } catch {
      body = null;
    }
    if (status < 200 || status >= 300) {
      throw apiErrorFromBody(status, body, xhr.statusText, xhr.getResponseHeader('Retry-After'));
    }
    if (body === null) {
      throw new ApiError({ status, code: 'INVALID_JSON', message: 'La respuesta del servidor no es JSON válido' });
    }
    return validate(body, upload.schema, 'POST', path);
  }
```
Y en el objeto devuelto:
```ts
    upload: (path, uploadOptions) => doUpload(path, uploadOptions),
    async getBlobByUrl(target, blobOptions = {}) {
      const url = resolveApiUrl(options.baseUrl, target);
      if (url === null) throw new ApiError({ status: 0, code: 'UNSAFE_URL', message: 'URL de archivo no permitida' });
      const response = await sendUrl(url, { method: 'GET', accept: '*/*', signal: blobOptions.signal });
      return response.blob();
    },
```

En `packages/api/src/endpoints.ts`:
```ts
    maintenance: {
      // …list y create existentes…
      complete: (
        id: string,
        file: unknown,
        options: { fileName?: string; onProgress?: (fraction: number) => void; signal?: AbortSignal } = {},
      ) =>
        http.upload(`/maintenance/${enc(id)}/complete`, {
          schema: maintenanceTaskSchema,
          file,
          fieldName: 'evidence',
          ...options,
        }),
    },
    files: {
      /** Archivo protegido (evidencia): se descarga con Bearer y nunca fuera del backend. */
      protected: (url: string, signal?: AbortSignal) => http.getBlobByUrl(url, { signal }),
    },
```

En `apps/web/src/app/services.ts`, al crear el cliente:
```ts
    createXhr: () => new XMLHttpRequest(),
    createFormData: () => new FormData(),
```

En `apps/web/src/app/errorMessage.ts`, antes de las reglas por `status`:
```ts
    if (error.code === 'UNSAFE_URL') return 'No se puede abrir la evidencia.';
    if (error.code === 'UPLOAD_UNSUPPORTED') return 'Este dispositivo no permite subir archivos.';
    if (error.code === 'UPLOAD_INVALID_TYPE') return 'Formato no permitido. Usa JPG, PNG, WebP o PDF.';
    if (error.status === 413 || error.code === 'UPLOAD_TOO_LARGE') return 'El archivo supera 5 MB.';
```

- [ ] **Step 4: Correr y verificar que pasan**

Run: `pnpm --filter @gd/api test; pnpm --filter @gd/api typecheck; pnpm --filter @gd/web exec vitest run src/app; pnpm typecheck; pnpm lint`
Expected: PASS. `XMLHttpRequest` real debe ser asignable a `XhrLike` en `services.ts` sin casts; si un tipo de evento no encaja, ajustar `XhrLike` (no usar `any`).

- [ ] **Step 5: Commit**

```
git add packages/api apps/web/src/app
git commit -m "feat(api): subida con progreso, archivos protegidos con guarda de origen y completar tarea"
```

---

### Task 3: Hooks de mantenimiento, archivos y reportes (`@gd/query`)

**Files:**
- Create: `packages/query/src/maintenance.ts`, `packages/query/src/maintenance.test.tsx`
- Modify: `packages/query/src/keys.ts`, `packages/query/src/intervals.ts`, `packages/query/src/index.ts`

**Interfaces:**
- Consumes: `Api`, `MaintenanceTask`, `MaintenanceStatus` (`@gd/api`); `useApi`, `queryKeys`, `POLL_INTERVALS_MS`.
- Produces:
  - `queryKeys.maintenance.all()` = `['gd','maintenance']`, `.list(status?)` = `['gd','maintenance', status ?? 'ALL']`; `queryKeys.files.protected(url)` = `['gd','file', url]`; `POLL_INTERVALS_MS.maintenance = 60_000`.
  - `useMaintenance(status?: MaintenanceStatus, options?: { enabled?: boolean }): UseQueryResult<{ count: number; data: MaintenanceTask[] }>`
  - `useCreateTask(): UseMutationResult<MaintenanceTask, unknown, { description: string; due_date?: string | null }>` — invalida `maintenance.all()`.
  - `interface CompleteTaskInput { id: string; file: unknown; fileName?: string; onProgress?: (fraction: number) => void; signal?: AbortSignal }`; `useCompleteTask(): UseMutationResult<MaintenanceTask, unknown, CompleteTaskInput>` — invalida `maintenance.all()`; no hay actualización optimista (la tarea solo cambia cuando el servidor confirma).
  - `useProtectedFile(url: string | null): UseQueryResult<Blob>` — `staleTime: Infinity`, `gcTime: 5 min`, `retry: false`, sin `refetchOnWindowFocus`.
  - `useStructuralReport(): UseMutationResult<Blob, unknown, { desde: string; hasta: string }>`

- [ ] **Step 1: Escribir los tests que fallan**

`packages/query/src/maintenance.test.tsx`:
```tsx
import type { Api, MaintenanceTask } from '@gd/api';
import { QueryClient, QueryClientProvider } from '@tanstack/react-query';
import { act, renderHook, waitFor } from '@testing-library/react';
import type { ReactNode } from 'react';
import { describe, expect, it, vi } from 'vitest';
import { ApiProvider } from './ApiContext';
import { queryKeys } from './keys';
import { useCompleteTask, useCreateTask, useMaintenance, useProtectedFile, useStructuralReport } from './maintenance';

const task: MaintenanceTask = { id: 't1', description: 'Revisar bomba', status: 'PENDING' };

function setup(api: Partial<Record<keyof Api, unknown>>) {
  const client = new QueryClient({ defaultOptions: { queries: { retry: false } } });
  const wrapper = ({ children }: { children: ReactNode }) => (
    <QueryClientProvider client={client}>
      <ApiProvider api={api as unknown as Api}>{children}</ApiProvider>
    </QueryClientProvider>
  );
  return { client, wrapper };
}

describe('hooks de mantenimiento', () => {
  it('lista por estado', async () => {
    const list = vi.fn(async () => ({ count: 1, data: [task] }));
    const { wrapper } = setup({ maintenance: { list } });
    const { result } = renderHook(() => useMaintenance('PENDING'), { wrapper });
    await waitFor(() => expect(result.current.isSuccess).toBe(true));
    expect(list.mock.calls[0]?.[0]).toBe('PENDING');
  });

  it('crear y completar invalidan todas las listas de mantenimiento', async () => {
    const create = vi.fn(async () => task);
    const complete = vi.fn(async () => ({ ...task, status: 'DONE' as const }));
    const { client, wrapper } = setup({ maintenance: { create, complete } });
    const invalidate = vi.spyOn(client, 'invalidateQueries');
    const created = renderHook(() => useCreateTask(), { wrapper });
    act(() => created.result.current.mutate({ description: 'Revisar bomba' }));
    await waitFor(() => expect(created.result.current.isSuccess).toBe(true));
    expect(invalidate).toHaveBeenCalledWith({ queryKey: queryKeys.maintenance.all() });

    const completed = renderHook(() => useCompleteTask(), { wrapper });
    const file = { size: 1 };
    const onProgress = vi.fn();
    act(() => completed.result.current.mutate({ id: 't1', file, fileName: 'a.png', onProgress }));
    await waitFor(() => expect(completed.result.current.isSuccess).toBe(true));
    expect(complete).toHaveBeenCalledWith('t1', file, { fileName: 'a.png', onProgress, signal: undefined });
    expect(invalidate).toHaveBeenCalledTimes(2);
  });

  it('el archivo protegido no se pide sin URL y no se reintenta', async () => {
    const protectedFile = vi.fn(async () => new Blob(['x']));
    const { wrapper } = setup({ files: { protected: protectedFile } });
    const idle = renderHook(() => useProtectedFile(null), { wrapper });
    expect(idle.result.current.fetchStatus).toBe('idle');
    const loaded = renderHook(() => useProtectedFile('/api/v1/uploads/a.png'), { wrapper });
    await waitFor(() => expect(loaded.result.current.isSuccess).toBe(true));
    expect(protectedFile).toHaveBeenCalledTimes(1);
  });

  it('el reporte pide el PDF con el rango', async () => {
    const structuralHealth = vi.fn(async () => new Blob(['%PDF']));
    const { wrapper } = setup({ reports: { structuralHealth } });
    const { result } = renderHook(() => useStructuralReport(), { wrapper });
    act(() => result.current.mutate({ desde: '2026-09-06', hasta: '2026-10-06' }));
    await waitFor(() => expect(result.current.isSuccess).toBe(true));
    expect(structuralHealth).toHaveBeenCalledWith({ desde: '2026-09-06', hasta: '2026-10-06' });
  });
});
```

- [ ] **Step 2: Correr y verificar que fallan**

Run: `pnpm --filter @gd/query test`
Expected: FAIL — no se resuelve `./maintenance`.

- [ ] **Step 3: Implementar**

En `keys.ts` añadir:
```ts
  maintenance: {
    all: () => ['gd', 'maintenance'] as const,
    list: (status?: MaintenanceStatus) => ['gd', 'maintenance', status ?? 'ALL'] as const,
  },
  files: {
    protected: (url: string) => ['gd', 'file', url] as const,
  },
```
(importar `MaintenanceStatus` de `@gd/api`). En `intervals.ts` añadir `maintenance: 60_000`.

`packages/query/src/maintenance.ts`:
```ts
import type { MaintenanceStatus, MaintenanceTask } from '@gd/api';
import { useMutation, useQuery, useQueryClient, type UseMutationResult, type UseQueryResult } from '@tanstack/react-query';
import { useApi } from './ApiContext';
import { POLL_INTERVALS_MS } from './intervals';
import { queryKeys } from './keys';

export function useMaintenance(
  status?: MaintenanceStatus,
  options: { enabled?: boolean } = {},
): UseQueryResult<{ count: number; data: MaintenanceTask[] }> {
  const api = useApi();
  return useQuery({
    queryKey: queryKeys.maintenance.list(status),
    queryFn: ({ signal }) => api.maintenance.list(status, signal),
    refetchInterval: POLL_INTERVALS_MS.maintenance,
    enabled: options.enabled ?? true,
  });
}

export function useCreateTask(): UseMutationResult<MaintenanceTask, unknown, { description: string; due_date?: string | null }> {
  const api = useApi();
  const queryClient = useQueryClient();
  return useMutation({
    mutationFn: (input) => api.maintenance.create(input),
    onSuccess: () => {
      void queryClient.invalidateQueries({ queryKey: queryKeys.maintenance.all() });
    },
  });
}

export interface CompleteTaskInput {
  id: string;
  file: unknown;
  fileName?: string;
  onProgress?: (fraction: number) => void;
  signal?: AbortSignal;
}

/** Sin actualización optimista: la tarea solo pasa a completada cuando el servidor confirma la evidencia. */
export function useCompleteTask(): UseMutationResult<MaintenanceTask, unknown, CompleteTaskInput> {
  const api = useApi();
  const queryClient = useQueryClient();
  return useMutation({
    mutationFn: ({ id, file, fileName, onProgress, signal }) =>
      api.maintenance.complete(id, file, { fileName, onProgress, signal }),
    onSuccess: () => {
      void queryClient.invalidateQueries({ queryKey: queryKeys.maintenance.all() });
    },
  });
}

export function useProtectedFile(url: string | null): UseQueryResult<Blob> {
  const api = useApi();
  return useQuery({
    queryKey: queryKeys.files.protected(url ?? ''),
    queryFn: ({ signal }) => api.files.protected(url ?? '', signal),
    enabled: url !== null,
    staleTime: Number.POSITIVE_INFINITY,
    gcTime: 5 * 60_000,
    retry: false,
    refetchOnWindowFocus: false,
  });
}

export function useStructuralReport(): UseMutationResult<Blob, unknown, { desde: string; hasta: string }> {
  const api = useApi();
  return useMutation({ mutationFn: (range) => api.reports.structuralHealth(range) });
}
```
Añadir a `index.ts`: `export * from './maintenance';`

- [ ] **Step 4: Correr y verificar que pasan**

Run: `pnpm --filter @gd/query test; pnpm --filter @gd/query typecheck; pnpm lint`
Expected: PASS.

- [ ] **Step 5: Commit**

```
git add packages/query
git commit -m "feat(query): hooks de mantenimiento, archivos protegidos y reporte"
```

---

### Task 4: Backend simulado — mantenimiento, evidencias y PDF

**Files:**
- Create: `apps/web/src/mocks/handlers/maintenance.ts`, `apps/web/src/mocks/handlers/reports.ts`, `apps/web/src/mocks/samplePdf.ts`, `apps/web/src/mocks/maintenance.test.ts`
- Modify: `apps/web/src/mocks/seed.ts`, `apps/web/src/mocks/db.ts`, `apps/web/src/mocks/handlers/index.ts`

**Interfaces:**
- Consumes: `authenticate`, `requireRole`, `errorResponse`, `db`, `resetDb`, `MaintenanceTask`, `MAX_EVIDENCE_BYTES`, `EVIDENCE_TYPES`.
- Produces:
  - `MockDb` gana `tasks: MaintenanceTask[]`, `files: Map<string, { type: string; bytes: Uint8Array }>` y `settings.failNextUpload: boolean`.
  - Seed (todos los escenarios menos `vacio`, que no tiene tareas): `mt-0001` PENDING vencida hace 3 días; `mt-0002` PENDING que vence en 5 días; `mt-0003` PENDING sin fecha; `mt-0004` IN_PROGRESS que vence mañana; `mt-0005` DONE hace 2 días con evidencia imagen (`/api/v1/uploads/mt-0005-evidencia.png`, PNG de 1×1); `mt-0006` DONE hace 10 días con evidencia PDF (`/api/v1/uploads/mt-0006-informe.pdf`). Fechas relativas a `now`, en `YYYY-MM-DD` de Bogotá para `due_date`.
  - `GET */api/v1/maintenance?status` (ADMIN) → `{ count, data }`; `status` inválido → 422.
  - `POST */api/v1/maintenance` (ADMIN): `description` con menos de 3 caracteres útiles → 422 `VALIDATION_ERROR` con `details: [{ path: 'description', message: 'La descripción debe tener al menos 3 caracteres' }]`; `due_date` que no sea `YYYY-MM-DD` válido → 422 con `path: 'due_date'`; crea `mt-NNNN` PENDING.
  - `POST */api/v1/maintenance/:id/complete` (ADMIN, multipart): sin archivo en `evidence` → 422 `UPLOAD_MISSING`; > 5 MB → 413 `UPLOAD_TOO_LARGE`; tipo no permitido → 422 `UPLOAD_INVALID_TYPE`; id inexistente → 404; ya DONE → 409 `ALREADY_DONE`; `settings.failNextUpload` → 500 una vez. Éxito: guarda el archivo, `status: 'DONE'`, `completed_at`, `completed_by` (el `sub` del token) y `evidence_url`.
  - `GET */api/v1/uploads/:name` (ADMIN; RESIDENTE → 403; sin token → 401): devuelve los bytes con su `Content-Type`; inexistente → 404.
  - `GET */api/v1/reports/structural_health?desde&hasta` (ADMIN): fechas inválidas o `desde >= hasta` → 422; devuelve `SAMPLE_PDF` con `Content-Type: application/pdf` y `Content-Disposition: attachment`.
  - `SAMPLE_PDF: Uint8Array` (PDF mínimo válido de una página); `SAMPLE_PNG: Uint8Array` (PNG 1×1).
  - `window.__gdMocks.failNextUpload()` en `mocks/browser.ts` (para e2e).

- [ ] **Step 1: Escribir el test que falla**

`apps/web/src/mocks/maintenance.test.ts`:
```ts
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
    expect((await api.maintenance.list()).count).toBe(6);
    expect((await api.maintenance.list('PENDING')).data.map((t) => t.id)).toEqual(['mt-0001', 'mt-0002', 'mt-0003']);
    expect((await api.maintenance.list('DONE')).data.every((t) => t.evidence_url)).toBe(true);
    resetDb('vacio');
    expect((await (await apiAs('admin')).maintenance.list()).count).toBe(0);
  });

  it('crea una tarea y valida la descripción y la fecha', async () => {
    const api = await apiAs('admin');
    const created = await api.maintenance.create({ description: 'Revisar bomba', due_date: '2026-12-01' });
    expect(created).toMatchObject({ status: 'PENDING', description: 'Revisar bomba', due_date: '2026-12-01' });
    await expect(api.maintenance.create({ description: ' a ' })).rejects.toMatchObject({
      status: 422,
      fieldErrors: [{ path: 'description', message: 'La descripción debe tener al menos 3 caracteres' }],
    });
    await expect(api.maintenance.create({ description: 'Tarea', due_date: '01/12/2026' })).rejects.toMatchObject({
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
    await expect(api.maintenance.complete('mt-0002', png())).rejects.toMatchObject({ status: 409, code: 'ALREADY_DONE' });
  });

  it('rechaza archivos de más de 5 MB, tipos no permitidos y tareas inexistentes', async () => {
    const api = await apiAs('admin');
    await expect(api.maintenance.complete('mt-0001', png(MAX_EVIDENCE_BYTES + 1))).rejects.toMatchObject({
      status: 413,
      code: 'UPLOAD_TOO_LARGE',
    });
    const zip = new File([new Uint8Array(4)], 'a.zip', { type: 'application/zip' });
    await expect(api.maintenance.complete('mt-0001', zip)).rejects.toMatchObject({ code: 'UPLOAD_INVALID_TYPE' });
    await expect(api.maintenance.complete('no-existe', png())).rejects.toMatchObject({ status: 404 });
    expect(db.tasks.find((t) => t.id === 'mt-0001')?.status).toBe('PENDING');
  });

  it('el residente no puede listar, crear, completar ni ver evidencias o reportes', async () => {
    const api = await apiAs('residente');
    await expect(api.maintenance.list()).rejects.toMatchObject({ status: 403 });
    await expect(api.maintenance.create({ description: 'Tarea' })).rejects.toMatchObject({ status: 403 });
    await expect(api.maintenance.complete('mt-0001', png())).rejects.toMatchObject({ status: 403 });
    await expect(api.files.protected('/api/v1/uploads/mt-0005-evidencia.png')).rejects.toMatchObject({ status: 403 });
    await expect(api.reports.structuralHealth({ desde: '2026-09-01', hasta: '2026-10-01' })).rejects.toMatchObject({ status: 403 });
  });

  it('el reporte es un PDF y valida el rango', async () => {
    const api = await apiAs('admin');
    const pdf = await api.reports.structuralHealth({ desde: '2026-09-06', hasta: '2026-10-06' });
    expect(pdf.type).toBe('application/pdf');
    expect(new TextDecoder().decode((await pdf.arrayBuffer()).slice(0, 5))).toBe('%PDF-');
    await expect(api.reports.structuralHealth({ desde: '2026-10-06', hasta: '2026-10-01' })).rejects.toMatchObject({ status: 422 });
  });
});
```

- [ ] **Step 2: Correr y verificar que falla**

Run: `pnpm --filter @gd/web exec vitest run src/mocks/maintenance.test.ts`
Expected: FAIL — no existen los handlers (MSW `onUnhandledRequest: 'error'`).

- [ ] **Step 3: Implementar**

`apps/web/src/mocks/samplePdf.ts`:
```ts
const PDF_TEXT = [
  '%PDF-1.4',
  '1 0 obj<</Type/Catalog/Pages 2 0 R>>endobj',
  '2 0 obj<</Type/Pages/Kids[3 0 R]/Count 1>>endobj',
  '3 0 obj<</Type/Page/Parent 2 0 R/MediaBox[0 0 300 144]/Contents 4 0 R/Resources<</Font<</F1 5 0 R>>>>>>endobj',
  '4 0 obj<</Length 58>>stream',
  'BT /F1 14 Tf 20 100 Td (Reporte de salud estructural) Tj ET',
  'endstream endobj',
  '5 0 obj<</Type/Font/Subtype/Type1/BaseFont/Helvetica>>endobj',
  'trailer<</Root 1 0 R>>',
  '%%EOF',
  '',
].join('\n');

/** PDF mínimo de ejemplo (los visores toleran la falta de tabla xref). */
export const SAMPLE_PDF: Uint8Array = new TextEncoder().encode(PDF_TEXT);

/** PNG de 1×1 px. */
export const SAMPLE_PNG: Uint8Array = Uint8Array.from(
  atob('iVBORw0KGgoAAAANSUhEUgAAAAEAAAABCAYAAAAfFcSJAAAADUlEQVR42mP8z8BQDwAEhQGAhKmMIQAAAABJRU5ErkJggg=='),
  (char) => char.charCodeAt(0),
);
```

En `seed.ts`, exportar `createTasks(scenario: Scenario, now: number): { tasks: MaintenanceTask[]; files: Map<string, { type: string; bytes: Uint8Array }> }` con las seis tareas descritas (usar `bogotaToday`/`addDays` de `@gd/domain` para `due_date`; `vacio` → sin tareas ni archivos). En `db.ts`, añadir `tasks`, `files` y `settings.failNextUpload: false` a `MockDb`/`createDb`.

`apps/web/src/mocks/handlers/maintenance.ts`:
```ts
import { maintenanceStatusSchema, type MaintenanceTask } from '@gd/api';
import { EVIDENCE_TYPES, MAX_EVIDENCE_BYTES, bogotaDayStart, validateDescription } from '@gd/domain';
import { HttpResponse, http } from 'msw';
import { authenticate, errorResponse, requireRole } from '../auth';
import { db } from '../db';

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
    const status = new URL(request.url).searchParams.get('status');
    if (status !== null && !maintenanceStatusSchema.safeParse(status).success) {
      return errorResponse(422, 'VALIDATION_ERROR', 'Estado inválido', [{ path: 'status', message: 'Estado inválido' }]);
    }
    const data = db.tasks.filter((task) => status === null || task.status === status);
    return HttpResponse.json({ count: data.length, data });
  }),

  http.post('*/api/v1/maintenance', async ({ request }) => {
    const auth = admin(request);
    if (auth instanceof Response) return auth;
    const body = (await request.json().catch(() => null)) as { description?: unknown; due_date?: unknown } | null;
    const description = typeof body?.description === 'string' ? body.description : '';
    const details: { path: string; message: string }[] = [];
    if (validateDescription(description) === 'corta') {
      details.push({ path: 'description', message: 'La descripción debe tener al menos 3 caracteres' });
    }
    const dueDate = body?.due_date ?? null;
    if (dueDate !== null && (typeof dueDate !== 'string' || bogotaDayStart(dueDate) === null)) {
      details.push({ path: 'due_date', message: 'La fecha debe tener el formato AAAA-MM-DD' });
    }
    if (details.length > 0) return errorResponse(422, 'VALIDATION_ERROR', 'Datos inválidos', details);
    const task: MaintenanceTask = {
      id: `mt-${String(db.tasks.length + 1).padStart(4, '0')}`,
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
    const form = await request.formData().catch(() => null);
    const file = form?.get('evidence');
    if (!(file instanceof File)) return errorResponse(422, 'UPLOAD_MISSING', 'Falta el archivo de evidencia');
    if (file.size > MAX_EVIDENCE_BYTES) return errorResponse(413, 'UPLOAD_TOO_LARGE', 'El archivo supera 5 MB');
    if (!(EVIDENCE_TYPES as readonly string[]).includes(file.type)) {
      return errorResponse(422, 'UPLOAD_INVALID_TYPE', 'Tipo de archivo no permitido');
    }
    const name = `${task.id}-${safeName(file.name)}`;
    db.files.set(name, { type: file.type, bytes: new Uint8Array(await file.arrayBuffer()) });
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
```
`apps/web/src/mocks/handlers/reports.ts`:
```ts
import { bogotaDayStart } from '@gd/domain';
import { HttpResponse, http } from 'msw';
import { authenticate, errorResponse, requireRole } from '../auth';
import { SAMPLE_PDF } from '../samplePdf';

export const reportHandlers = [
  http.get('*/api/v1/reports/structural_health', ({ request }) => {
    const auth = authenticate(request);
    if (auth instanceof Response) return auth;
    const forbidden = requireRole(auth, ['ADMIN']);
    if (forbidden) return forbidden;
    const url = new URL(request.url);
    const desde = url.searchParams.get('desde');
    const hasta = url.searchParams.get('hasta');
    if (desde !== null || hasta !== null) {
      const from = desde ? bogotaDayStart(desde) : null;
      const to = hasta ? bogotaDayStart(hasta) : null;
      if (from === null || to === null || from >= to) {
        return errorResponse(422, 'VALIDATION_ERROR', 'Rango inválido', [{ path: 'desde', message: 'desde debe ser anterior a hasta' }]);
      }
    }
    return new HttpResponse(SAMPLE_PDF, {
      headers: { 'Content-Type': 'application/pdf', 'Content-Disposition': 'attachment; filename="salud-estructural.pdf"' },
    });
  }),
];
```
Registrar ambos en `handlers/index.ts` y añadir `failNextUpload()` a `window.__gdMocks` en `mocks/browser.ts` (pone `db.settings.failNextUpload = true`).

Nota: en jsdom, `request.formData()` de MSW puede fallar con el `FormData` de jsdom. Si el test de "completa con evidencia" no logra leer el archivo, resolverlo en el handler (p. ej. leyendo `request.clone()` o normalizando el cuerpo) y **no** debilitando el test; dejar constancia en el reporte de qué hizo falta.

- [ ] **Step 4: Correr y verificar que pasan**

Run: `pnpm --filter @gd/web test; pnpm --filter @gd/web typecheck; pnpm lint`
Expected: PASS (los tests de los Planes 1–4 siguen verdes).

- [ ] **Step 5: Commit**

```
git add apps/web/src/mocks
git commit -m "feat(mocks): mantenimiento con evidencias protegidas y PDF de reporte"
```

---

### Task 5: Diálogo modal, archivos protegidos y descarga

**Files:**
- Create: `apps/web/src/ui/Dialog.tsx`, `Dialog.module.css`, `Dialog.test.tsx`, `ui/useObjectUrl.ts`, `ui/useObjectUrl.test.tsx`, `ui/downloadBlob.ts`, `ui/downloadBlob.test.ts`
- Create: `apps/web/src/features/files/ProtectedFile.tsx`, `Files.module.css`, `ProtectedFile.test.tsx`
- Move: `apps/web/src/features/twin3d/useMediaQuery.ts` → `apps/web/src/ui/useMediaQuery.ts` (actualizar sus imports en `twin3d`)

**Interfaces:**
- Consumes: `useProtectedFile` (Task 3), `isImageType`, `errorMessage`, `Button`.
- Produces:
  - `Dialog({ title, onClose, busy?, children, footer?, size? })` — `role="dialog"`, `aria-modal="true"`, título `h2` enlazado con `aria-labelledby`; foco inicial en el primer campo (o en el título si no hay); **atrapa Tab** entre todos los elementos enfocables (campos, botones, enlaces); Escape y el botón "Cerrar" llaman a `onClose` salvo que `busy`; al cerrar devuelve el foco al elemento que lo abrió; z-index 300 (bajo `ReloginModal` 400). No cierra al hacer clic fuera.
  - `useObjectUrl(blob: Blob | null | undefined): string | null` — crea la URL `blob:` y la **revoca** al cambiar el blob o desmontar (seguro con StrictMode).
  - `downloadBlob(blob: Blob, fileName: string): void` — enlace temporal con `download`, clic y revocación diferida.
  - `ProtectedFile({ url, label })` — estados: cargando (`role="status"` "Cargando evidencia…"), error (`role="alert"` con `errorMessage` y "Reintentar"; para `UNSAFE_URL` no hay "Reintentar"), imagen (`<img alt={label}>` con la URL de objeto), PDF u otro tipo (nombre + "Abrir en una pestaña nueva" y "Descargar"). Nunca pone la `url` original en un `src`/`href`.

- [ ] **Step 1: Escribir los tests que fallan**

`apps/web/src/ui/Dialog.test.tsx`:
```tsx
import { render, screen } from '@testing-library/react';
import userEvent from '@testing-library/user-event';
import { useState } from 'react';
import { describe, expect, it, vi } from 'vitest';
import { Dialog } from './Dialog';

function Harness({ busy = false, onClose = () => {} }: { busy?: boolean; onClose?: () => void }) {
  const [open, setOpen] = useState(false);
  return (
    <>
      <button onClick={() => setOpen(true)}>Abrir</button>
      {open && (
        <Dialog
          title="Nueva tarea"
          busy={busy}
          onClose={() => {
            onClose();
            setOpen(false);
          }}
          footer={<button>Guardar</button>}
        >
          <label>
            Descripción
            <textarea />
          </label>
        </Dialog>
      )}
    </>
  );
}

describe('Dialog', () => {
  it('es modal, con nombre, y enfoca el primer campo', async () => {
    render(<Harness />);
    await userEvent.click(screen.getByRole('button', { name: 'Abrir' }));
    const dialog = screen.getByRole('dialog', { name: 'Nueva tarea' });
    expect(dialog).toHaveAttribute('aria-modal', 'true');
    expect(screen.getByLabelText('Descripción')).toHaveFocus();
  });
  it('atrapa el foco con Tab y Shift+Tab', async () => {
    render(<Harness />);
    await userEvent.click(screen.getByRole('button', { name: 'Abrir' }));
    await userEvent.tab();
    expect(screen.getByRole('button', { name: 'Guardar' })).toHaveFocus();
    await userEvent.tab();
    expect(screen.getByRole('button', { name: 'Cerrar' })).toHaveFocus();
    await userEvent.tab();
    expect(screen.getByLabelText('Descripción')).toHaveFocus();
    await userEvent.tab({ shift: true });
    expect(screen.getByRole('button', { name: 'Cerrar' })).toHaveFocus();
  });
  it('Escape cierra y devuelve el foco a quien lo abrió', async () => {
    const onClose = vi.fn();
    render(<Harness onClose={onClose} />);
    const opener = screen.getByRole('button', { name: 'Abrir' });
    await userEvent.click(opener);
    await userEvent.keyboard('{Escape}');
    expect(onClose).toHaveBeenCalledTimes(1);
    expect(screen.queryByRole('dialog')).not.toBeInTheDocument();
    expect(opener).toHaveFocus();
  });
  it('mientras está ocupado no se cierra con Escape ni con "Cerrar"', async () => {
    const onClose = vi.fn();
    render(<Harness busy onClose={onClose} />);
    await userEvent.click(screen.getByRole('button', { name: 'Abrir' }));
    await userEvent.keyboard('{Escape}');
    expect(screen.getByRole('button', { name: 'Cerrar' })).toBeDisabled();
    expect(onClose).not.toHaveBeenCalled();
  });
});
```

`apps/web/src/ui/useObjectUrl.test.tsx`:
```tsx
import { renderHook } from '@testing-library/react';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { useObjectUrl } from './useObjectUrl';

let counter = 0;
beforeEach(() => {
  counter = 0;
  URL.createObjectURL = vi.fn(() => `blob:test/${++counter}`);
  URL.revokeObjectURL = vi.fn();
});
afterEach(() => vi.restoreAllMocks());

describe('useObjectUrl', () => {
  it('crea la URL y la revoca al cambiar de blob y al desmontar', () => {
    const first = new Blob(['a']);
    const { result, rerender, unmount } = renderHook(({ blob }: { blob: Blob | null }) => useObjectUrl(blob), {
      initialProps: { blob: first as Blob | null },
    });
    expect(result.current).toBe('blob:test/1');
    rerender({ blob: new Blob(['b']) });
    expect(URL.revokeObjectURL).toHaveBeenCalledWith('blob:test/1');
    expect(result.current).toBe('blob:test/2');
    unmount();
    expect(URL.revokeObjectURL).toHaveBeenCalledWith('blob:test/2');
  });
  it('sin blob no crea nada', () => {
    const { result } = renderHook(() => useObjectUrl(null));
    expect(result.current).toBeNull();
    expect(URL.createObjectURL).not.toHaveBeenCalled();
  });
});
```

`apps/web/src/ui/downloadBlob.test.ts`:
```ts
import { afterEach, describe, expect, it, vi } from 'vitest';
import { downloadBlob } from './downloadBlob';

afterEach(() => {
  vi.useRealTimers();
  vi.restoreAllMocks();
});

describe('downloadBlob', () => {
  it('dispara la descarga con el nombre dado y revoca la URL después', () => {
    vi.useFakeTimers();
    URL.createObjectURL = vi.fn(() => 'blob:test/1');
    URL.revokeObjectURL = vi.fn();
    const clicks: HTMLAnchorElement[] = [];
    vi.spyOn(HTMLAnchorElement.prototype, 'click').mockImplementation(function (this: HTMLAnchorElement) {
      clicks.push(this);
    });
    downloadBlob(new Blob(['x']), 'salud-estructural_2026-09-06_2026-10-06.pdf');
    expect(clicks[0]?.download).toBe('salud-estructural_2026-09-06_2026-10-06.pdf');
    expect(clicks[0]?.href).toBe('blob:test/1');
    expect(document.querySelector('a[download]')).toBeNull();
    vi.advanceTimersByTime(60_000);
    expect(URL.revokeObjectURL).toHaveBeenCalledWith('blob:test/1');
  });
});
```

`apps/web/src/features/files/ProtectedFile.test.tsx`:
```tsx
import { screen } from '@testing-library/react';
import userEvent from '@testing-library/user-event';
import { http, HttpResponse } from 'msw';
import { beforeEach, describe, expect, it, vi } from 'vitest';
import { server } from '../../mocks/server';
import { createTestServices, loginAs, renderInApp } from '../../test/renderApp';
import { ProtectedFile } from './ProtectedFile';

beforeEach(() => {
  let n = 0;
  URL.createObjectURL = vi.fn(() => `blob:test/${++n}`);
  URL.revokeObjectURL = vi.fn();
});

async function show(url: string) {
  const services = createTestServices();
  await loginAs(services, 'admin');
  return renderInApp(services, <ProtectedFile url={url} label="Evidencia de la tarea" />);
}

describe('ProtectedFile', () => {
  it('muestra la imagen desde una URL de objeto, nunca desde la URL protegida', async () => {
    await show('/api/v1/uploads/mt-0005-evidencia.png');
    expect(screen.getByRole('status')).toHaveTextContent('Cargando evidencia…');
    const image = await screen.findByRole('img', { name: 'Evidencia de la tarea' });
    expect(image).toHaveAttribute('src', 'blob:test/1');
    expect(document.body.innerHTML).not.toContain('/api/v1/uploads/');
  });
  it('un PDF se ofrece para abrir en otra pestaña y para descargar', async () => {
    await show('/api/v1/uploads/mt-0006-informe.pdf');
    expect(await screen.findByRole('link', { name: 'Abrir en una pestaña nueva' })).toHaveAttribute('href', 'blob:test/1');
    expect(screen.getByRole('link', { name: 'Abrir en una pestaña nueva' })).toHaveAttribute('rel', 'noopener noreferrer');
    expect(screen.getByRole('button', { name: 'Descargar' })).toBeInTheDocument();
  });
  it('revoca la URL de objeto al desmontar', async () => {
    const { unmount } = await show('/api/v1/uploads/mt-0005-evidencia.png');
    await screen.findByRole('img', { name: 'Evidencia de la tarea' });
    unmount();
    expect(URL.revokeObjectURL).toHaveBeenCalledWith('blob:test/1');
  });
  it('una URL fuera del backend no se pide: avisa sin "Reintentar"', async () => {
    let requested = false;
    server.use(http.get('https://evil.test/*', () => { requested = true; return HttpResponse.text('x'); }));
    await show('https://evil.test/api/v1/uploads/a.png');
    expect(await screen.findByRole('alert')).toHaveTextContent('No se puede abrir la evidencia.');
    expect(screen.queryByRole('button', { name: 'Reintentar' })).not.toBeInTheDocument();
    expect(requested).toBe(false);
  });
  it('si la descarga falla se puede reintentar', async () => {
    server.use(http.get('*/api/v1/uploads/:name', () => HttpResponse.json({ error: { code: 'X', message: 'x' } }, { status: 500 }), { once: true }));
    await show('/api/v1/uploads/mt-0005-evidencia.png');
    await userEvent.click(await screen.findByRole('button', { name: 'Reintentar' }));
    expect(await screen.findByRole('img', { name: 'Evidencia de la tarea' })).toBeInTheDocument();
  });
});
```

- [ ] **Step 2: Correr y verificar que fallan**

Run: `pnpm --filter @gd/web exec vitest run src/ui src/features/files`
Expected: FAIL — módulos no encontrados.

- [ ] **Step 3: Implementar**

`apps/web/src/ui/useObjectUrl.ts`:
```ts
import { useEffect, useState } from 'react';

/** URL `blob:` de un Blob; se revoca al cambiar de blob y al desmontar. */
export function useObjectUrl(blob: Blob | null | undefined): string | null {
  const [url, setUrl] = useState<string | null>(null);
  useEffect(() => {
    if (!blob) {
      setUrl(null);
      return;
    }
    const created = URL.createObjectURL(blob);
    setUrl(created);
    return () => URL.revokeObjectURL(created);
  }, [blob]);
  return url;
}
```
(El test espera la URL ya en el primer `result.current` tras el efecto: `renderHook` espera los efectos; si no, usar `useMemo` + efecto de revocación. Con StrictMode se crea, se revoca y se vuelve a crear: correcto.)

`apps/web/src/ui/downloadBlob.ts`:
```ts
const REVOKE_AFTER_MS = 60_000;

/** Descarga un Blob con un nombre de archivo. La URL se revoca más tarde para no cortar la descarga. */
export function downloadBlob(blob: Blob, fileName: string): void {
  const url = URL.createObjectURL(blob);
  const link = document.createElement('a');
  link.href = url;
  link.download = fileName;
  link.rel = 'noopener';
  document.body.append(link);
  link.click();
  link.remove();
  window.setTimeout(() => URL.revokeObjectURL(url), REVOKE_AFTER_MS);
}
```

`apps/web/src/ui/Dialog.tsx`:
```tsx
import { X } from 'lucide-react';
import { useEffect, useId, useRef, useState, type KeyboardEvent, type ReactNode } from 'react';
import styles from './Dialog.module.css';

const FOCUSABLE =
  'a[href], button:not([disabled]), input:not([disabled]):not([type="hidden"]), select:not([disabled]), textarea:not([disabled]), [tabindex]:not([tabindex="-1"])';
const FIELDS = 'input:not([disabled]):not([type="hidden"]), select:not([disabled]), textarea:not([disabled])';

interface DialogProps {
  title: string;
  onClose: () => void;
  /** Con una operación en curso (p. ej. una subida) no se puede cerrar. */
  busy?: boolean;
  children: ReactNode;
  footer?: ReactNode;
  size?: 'normal' | 'wide';
}

export function Dialog({ title, onClose, busy = false, children, footer, size = 'normal' }: DialogProps) {
  const titleId = useId();
  const dialogRef = useRef<HTMLDivElement>(null);
  const [opener] = useState<Element | null>(() => document.activeElement);
  const closeRef = useRef(onClose);
  const busyRef = useRef(busy);
  useEffect(() => {
    closeRef.current = onClose;
    busyRef.current = busy;
  }, [onClose, busy]);

  useEffect(() => {
    const onKeyDown = (event: globalThis.KeyboardEvent) => {
      if (event.key !== 'Escape' || busyRef.current) return;
      event.preventDefault();
      closeRef.current();
    };
    document.addEventListener('keydown', onKeyDown);
    return () => document.removeEventListener('keydown', onKeyDown);
  }, []);

  // Mismo patrón que ConfirmDialog: seguro con StrictMode (montar → desmontar → montar).
  const mountedRef = useRef(false);
  useEffect(() => {
    mountedRef.current = true;
    const dialog = dialogRef.current;
    if (dialog && !dialog.contains(document.activeElement)) {
      (dialog.querySelector<HTMLElement>(FIELDS) ?? dialog.querySelector<HTMLElement>('h2'))?.focus();
    }
    return () => {
      mountedRef.current = false;
      queueMicrotask(() => {
        if (mountedRef.current) return;
        if (opener instanceof HTMLElement && opener !== document.body && opener.isConnected) opener.focus();
      });
    };
  }, [opener]);

  function trapTab(event: KeyboardEvent<HTMLDivElement>) {
    if (event.key !== 'Tab') return;
    const focusable = Array.from(dialogRef.current?.querySelectorAll<HTMLElement>(FOCUSABLE) ?? []);
    const first = focusable[0];
    const last = focusable[focusable.length - 1];
    if (!first || !last) return;
    const active = document.activeElement;
    const outside = !dialogRef.current?.contains(active);
    if (event.shiftKey && (active === first || outside)) {
      event.preventDefault();
      last.focus();
    } else if (!event.shiftKey && (active === last || outside)) {
      event.preventDefault();
      first.focus();
    }
  }

  return (
    <div className={styles.backdrop}>
      <div
        ref={dialogRef}
        className={styles.dialog}
        data-size={size}
        role="dialog"
        aria-modal="true"
        aria-labelledby={titleId}
        onKeyDown={trapTab}
      >
        <h2 id={titleId} tabIndex={-1}>
          {title}
        </h2>
        <div className={styles.body}>{children}</div>
        <div className={styles.footer}>
          {footer}
          <button type="button" className={styles.close} disabled={busy} onClick={onClose} aria-label="Cerrar">
            <X aria-hidden="true" size={20} />
          </button>
        </div>
      </div>
    </div>
  );
}
```
(El orden de tabulación del test es campo → pie → "Cerrar": por eso "Cerrar" va al final del DOM y se coloca arriba a la derecha con CSS `position: absolute`.)

`apps/web/src/ui/Dialog.module.css`:
```css
.backdrop { position: fixed; inset: 0; z-index: 300; display: grid; place-items: center; padding: var(--space-4); background: rgb(0 0 0 / 0.5); }
.dialog { position: relative; display: grid; gap: var(--space-4); width: min(100%, 520px); max-height: calc(100vh - var(--space-8)); overflow-y: auto; padding: var(--space-6); border-radius: var(--radius); background: var(--surface); color: var(--text); box-shadow: 0 16px 48px rgb(0 0 0 / 0.3); }
.dialog[data-size='wide'] { width: min(100%, 880px); }
.dialog h2 { margin: 0; padding-right: 48px; font-size: 1.25rem; }
.dialog h2:focus-visible { outline: 3px solid var(--focus); outline-offset: 2px; }
.body { display: grid; gap: var(--space-4); min-width: 0; }
.footer { display: flex; flex-wrap: wrap; gap: var(--space-3); justify-content: flex-end; }
.close { position: absolute; top: var(--space-4); right: var(--space-4); display: grid; place-items: center; min-width: 44px; min-height: 44px; border: none; border-radius: var(--radius); background: transparent; color: var(--text-muted); cursor: pointer; }
.close:disabled { opacity: 0.5; cursor: not-allowed; }
```

`apps/web/src/features/files/ProtectedFile.tsx`:
```tsx
import { ApiError } from '@gd/api';
import { isImageType } from '@gd/domain';
import { useProtectedFile } from '@gd/query';
import { errorMessage } from '../../app/errorMessage';
import { Button } from '../../ui/Button';
import { downloadBlob } from '../../ui/downloadBlob';
import { useObjectUrl } from '../../ui/useObjectUrl';
import styles from './Files.module.css';

function fileNameOf(url: string): string {
  const last = url.split(/[/?#]/).filter(Boolean).pop() ?? 'evidencia';
  return last.replace(/[^A-Za-z0-9._-]+/g, '-');
}

/** Evidencia protegida: se descarga con Bearer y se muestra desde una URL `blob:` que se revoca al salir. */
export function ProtectedFile({ url, label }: { url: string; label: string }) {
  const file = useProtectedFile(url);
  const objectUrl = useObjectUrl(file.data);

  if (file.isPending) return <p role="status">Cargando evidencia…</p>;
  if (file.isError || !file.data) {
    const unsafe = file.error instanceof ApiError && file.error.code === 'UNSAFE_URL';
    return (
      <div role="alert" className={styles.error}>
        <p>{errorMessage(file.error)}</p>
        {!unsafe && (
          <Button variant="secondary" onClick={() => void file.refetch()}>
            Reintentar
          </Button>
        )}
      </div>
    );
  }
  if (!objectUrl) return <p role="status">Cargando evidencia…</p>;
  if (isImageType(file.data.type)) return <img className={styles.image} src={objectUrl} alt={label} />;
  const blob = file.data;
  return (
    <div className={styles.document}>
      <p>{label} (documento)</p>
      <div className={styles.actions}>
        <a href={objectUrl} target="_blank" rel="noopener noreferrer">
          Abrir en una pestaña nueva
        </a>
        <Button variant="secondary" onClick={() => downloadBlob(blob, fileNameOf(url))}>
          Descargar
        </Button>
      </div>
    </div>
  );
}
```
`Files.module.css`: `.image { max-width: 100%; max-height: 70vh; object-fit: contain; border-radius: var(--radius); }`, `.error` (como `DataState`), `.document`, `.actions { display: flex; flex-wrap: wrap; gap: var(--space-4); align-items: center; }` con enlaces de `min-height: 44px` y color `--accent`.

Mover `useMediaQuery.ts` a `src/ui/` y actualizar los imports de `features/twin3d` (sin cambiar su comportamiento ni sus tests).

- [ ] **Step 4: Correr y verificar que pasan**

Run: `pnpm --filter @gd/web test; pnpm --filter @gd/web typecheck; pnpm lint`
Expected: PASS.

- [ ] **Step 5: Commit**

```
git add apps/web/src
git commit -m "feat(web): diálogo modal, evidencia protegida con URL de objeto y descarga de archivos"
```

---

### Task 6: Página de Mantenimiento — lista, pestañas y crear tarea

**Files:**
- Create: `apps/web/src/features/maintenance/maintenanceView.ts`, `maintenanceView.test.ts`, `MaintenancePage.tsx`, `TaskList.tsx`, `CreateTaskDialog.tsx`, `Maintenance.module.css`, `MaintenancePage.test.tsx`
- Modify: `apps/web/src/app/routes.tsx`

**Interfaces:**
- Consumes: `useMaintenance`, `useCreateTask` (Task 3); `sortTasks`, `isOverdue`, `validateDescription`, `cleanDescription`, `bogotaToday`, `formatDate`, `formatDateTime` (`@gd/domain`); `Dialog`, `useMediaQuery` (Task 5); `DataState`, `Button`, `useNow`, `errorMessage`.
- Produces:
  - `type TaskTab = 'pendientes' | 'progreso' | 'completadas'`; `TAB_STATUS: Record<TaskTab, MaintenanceStatus>`; `interface MaintenanceView { tab: TaskTab; creating: boolean; description: string }`; `readMaintenanceView(params)` (`estado`, `nueva=1`, `descripcion` limpiada con `cleanDescription`); `withMaintenanceView(params, patch: { tab?: TaskTab; creating?: boolean })` (cerrar el formulario borra `nueva` y `descripcion`).
  - `/mantenimiento` → `MaintenancePage`: h1 "Mantenimiento"; `role="tablist"` "Estado de las tareas" con pestañas "Pendientes (N)", "En progreso (N)", "Completadas (N)" (URL `?estado=`); botón "Nueva tarea"; lista de la pestaña activa.
  - `TaskList({ tasks, now, onComplete, onViewEvidence, canAct })`: cada tarea muestra descripción, "Vence el {fecha}" o "Sin fecha de vencimiento", insignia "Vencida" (icono + texto) si aplica, "Completada el {fecha y hora}" en las completadas; acciones "Completar" (PENDING/IN_PROGRESS) y "Ver evidencia" (DONE con `evidence_url`). En esta tarea los botones existen pero "Completar" y "Ver evidencia" solo llaman a los callbacks (los diálogos llegan en la Task 7).
  - `CreateTaskDialog({ initialDescription, onClose, onCreated })`: campo "Descripción" (obligatorio, 3–500) y "Fecha de vencimiento (opcional)" (`type="date"`); validación al enviar; 422 → error bajo cada campo (`aria-describedby`, `aria-invalid`); otros errores en `role="alert"`; botón "Crear tarea" deshabilitado mientras envía.
  - En pantallas <768 px: "Nueva tarea" y "Completar" se reemplazan por la nota "Disponible en tablet o escritorio".

- [ ] **Step 1: Escribir los tests que fallan**

`maintenanceView.test.ts`:
```ts
import { describe, expect, it } from 'vitest';
import { readMaintenanceView, withMaintenanceView } from './maintenanceView';

describe('maintenanceView', () => {
  it('por defecto muestra pendientes y no abre el formulario', () => {
    expect(readMaintenanceView(new URLSearchParams(''))).toEqual({ tab: 'pendientes', creating: false, description: '' });
  });
  it('lee la pestaña y la tarea nueva con descripción limpia', () => {
    const view = readMaintenanceView(new URLSearchParams('estado=completadas&nueva=1&descripcion=Revisar%00%20sensor%20acc-1'));
    expect(view).toEqual({ tab: 'completadas', creating: true, description: 'Revisar sensor acc-1' });
  });
  it('ignora valores inválidos y acota la descripción', () => {
    const view = readMaintenanceView(new URLSearchParams(`estado=hack&nueva=si&descripcion=${'x'.repeat(900)}`));
    expect(view.tab).toBe('pendientes');
    expect(view.creating).toBe(false);
    expect(view.description).toHaveLength(500);
  });
  it('cerrar el formulario borra nueva y descripcion; cambiar de pestaña las conserva', () => {
    const base = new URLSearchParams('nueva=1&descripcion=Hola&estado=progreso');
    expect(withMaintenanceView(base, { creating: false }).toString()).toBe('estado=progreso');
    expect(withMaintenanceView(base, { tab: 'pendientes' }).toString()).toBe('nueva=1&descripcion=Hola');
    expect(withMaintenanceView(new URLSearchParams(''), { creating: true }).toString()).toBe('nueva=1');
  });
});
```

`MaintenancePage.test.tsx`:
```tsx
import { screen, waitFor, within } from '@testing-library/react';
import userEvent from '@testing-library/user-event';
import { http, HttpResponse } from 'msw';
import { afterEach, describe, expect, it, vi } from 'vitest';
import { db, resetDb } from '../../mocks/db';
import { server } from '../../mocks/server';
import { createTestServices, loginAs, renderApp } from '../../test/renderApp';

afterEach(() => vi.unstubAllGlobals());

async function openMaintenance(route = '/mantenimiento', who: 'admin' | 'residente' = 'admin') {
  const services = createTestServices();
  await loginAs(services, who);
  renderApp(services, route);
  return services;
}

describe('página de mantenimiento', () => {
  it('muestra las pendientes ordenadas, con la vencida primero y marcada', async () => {
    await openMaintenance();
    const list = await screen.findByRole('list', { name: 'Tareas pendientes' });
    const items = within(list).getAllByRole('listitem');
    expect(items).toHaveLength(3);
    expect(items[0]).toHaveTextContent('Vencida');
    expect(items[1]).not.toHaveTextContent('Vencida');
    expect(items[2]).toHaveTextContent('Sin fecha de vencimiento');
    expect(screen.getByRole('tab', { name: 'Pendientes (3)' })).toHaveAttribute('aria-selected', 'true');
    expect(screen.getByRole('tab', { name: 'En progreso (1)' })).toBeInTheDocument();
    expect(screen.getByRole('tab', { name: 'Completadas (2)' })).toBeInTheDocument();
  });

  it('las pestañas cambian la lista y la URL; las completadas ofrecen ver la evidencia', async () => {
    await openMaintenance();
    await userEvent.click(await screen.findByRole('tab', { name: 'Completadas (2)' }));
    const list = await screen.findByRole('list', { name: 'Tareas completadas' });
    expect(within(list).getAllByRole('button', { name: /Ver evidencia/ })).toHaveLength(2);
    expect(within(list).queryByRole('button', { name: /Completar/ })).not.toBeInTheDocument();
    expect(within(list).getAllByText(/^Completada el /)).toHaveLength(2);
  });

  it('sin tareas muestra el estado vacío', async () => {
    resetDb('vacio');
    await openMaintenance();
    expect(await screen.findByText('No hay tareas pendientes.')).toBeInTheDocument();
  });

  it('crea una tarea y aparece en la lista', async () => {
    await openMaintenance();
    await userEvent.click(await screen.findByRole('button', { name: 'Nueva tarea' }));
    const dialog = screen.getByRole('dialog', { name: 'Nueva tarea de mantenimiento' });
    await userEvent.type(within(dialog).getByLabelText('Descripción'), 'Cambiar luminaria del lobby');
    await userEvent.click(within(dialog).getByRole('button', { name: 'Crear tarea' }));
    await waitFor(() => expect(screen.queryByRole('dialog')).not.toBeInTheDocument());
    expect(await screen.findByText('Cambiar luminaria del lobby')).toBeInTheDocument();
    expect(screen.getByRole('tab', { name: 'Pendientes (4)' })).toBeInTheDocument();
  });

  it('valida la descripción antes de enviar y no hace ninguna petición', async () => {
    await openMaintenance();
    await userEvent.click(await screen.findByRole('button', { name: 'Nueva tarea' }));
    const dialog = screen.getByRole('dialog');
    await userEvent.type(within(dialog).getByLabelText('Descripción'), 'ab');
    await userEvent.click(within(dialog).getByRole('button', { name: 'Crear tarea' }));
    const field = within(dialog).getByLabelText('Descripción');
    expect(field).toHaveAttribute('aria-invalid', 'true');
    expect(within(dialog).getByText('Escribe al menos 3 caracteres.')).toBeInTheDocument();
    expect(db.tasks).toHaveLength(6);
  });

  it('un 422 del servidor marca el campo y conserva lo escrito', async () => {
    server.use(
      http.post('*/api/v1/maintenance', () =>
        HttpResponse.json(
          { error: { code: 'VALIDATION_ERROR', message: 'Datos inválidos', details: [{ path: 'due_date', message: 'La fecha no puede estar en el pasado' }] } },
          { status: 422 },
        ),
      ),
    );
    await openMaintenance();
    await userEvent.click(await screen.findByRole('button', { name: 'Nueva tarea' }));
    const dialog = screen.getByRole('dialog');
    await userEvent.type(within(dialog).getByLabelText('Descripción'), 'Pintar barandas');
    await userEvent.click(within(dialog).getByRole('button', { name: 'Crear tarea' }));
    expect(await within(dialog).findByText('La fecha no puede estar en el pasado')).toBeInTheDocument();
    expect(within(dialog).getByLabelText('Descripción')).toHaveValue('Pintar barandas');
  });

  it('llega desde una alerta con la descripción precargada y limpia la URL al cerrar', async () => {
    await openMaintenance('/mantenimiento?nueva=1&descripcion=Revisar%20sensor%20acc-t1-sotano');
    const dialog = await screen.findByRole('dialog', { name: 'Nueva tarea de mantenimiento' });
    expect(within(dialog).getByLabelText('Descripción')).toHaveValue('Revisar sensor acc-t1-sotano');
    await userEvent.click(within(dialog).getByRole('button', { name: 'Cancelar' }));
    expect(screen.queryByRole('dialog')).not.toBeInTheDocument();
    await userEvent.click(screen.getByRole('button', { name: 'Nueva tarea' }));
    expect(within(screen.getByRole('dialog')).getByLabelText('Descripción')).toHaveValue('');
  });

  it('en pantalla angosta los formularios no están disponibles', async () => {
    vi.stubGlobal('matchMedia', (query: string) => ({ matches: false, media: query, addEventListener() {}, removeEventListener() {} }));
    await openMaintenance();
    await screen.findByRole('list', { name: 'Tareas pendientes' });
    expect(screen.queryByRole('button', { name: 'Nueva tarea' })).not.toBeInTheDocument();
    expect(screen.queryByRole('button', { name: /Completar/ })).not.toBeInTheDocument();
    expect(screen.getAllByText('Disponible en tablet o escritorio').length).toBeGreaterThan(0);
  });

  it('el residente no entra ni consulta mantenimiento', async () => {
    const services = await openMaintenance('/mantenimiento', 'residente');
    expect(await screen.findByRole('heading', { name: 'Sin permiso' })).toBeInTheDocument();
    expect(services.queryClient.getQueryCache().findAll({ queryKey: ['gd', 'maintenance'] })).toHaveLength(0);
  });
});
```

- [ ] **Step 2: Correr y verificar que fallan**

Run: `pnpm --filter @gd/web exec vitest run src/features/maintenance`
Expected: FAIL — módulos no encontrados; la ruta muestra el marcador.

- [ ] **Step 3: Implementar**

`maintenanceView.ts`:
```ts
import type { MaintenanceStatus } from '@gd/api';
import { cleanDescription } from '@gd/domain';

export const TASK_TABS = ['pendientes', 'progreso', 'completadas'] as const;
export type TaskTab = (typeof TASK_TABS)[number];
export const TAB_STATUS: Record<TaskTab, MaintenanceStatus> = {
  pendientes: 'PENDING',
  progreso: 'IN_PROGRESS',
  completadas: 'DONE',
};
export const TAB_LABEL: Record<TaskTab, string> = {
  pendientes: 'Pendientes',
  progreso: 'En progreso',
  completadas: 'Completadas',
};

export interface MaintenanceView {
  tab: TaskTab;
  creating: boolean;
  description: string;
}

export function readMaintenanceView(params: URLSearchParams): MaintenanceView {
  const tab = params.get('estado');
  return {
    tab: (TASK_TABS as readonly string[]).includes(tab ?? '') ? (tab as TaskTab) : 'pendientes',
    creating: params.get('nueva') === '1',
    description: cleanDescription(params.get('descripcion') ?? ''),
  };
}

export function withMaintenanceView(params: URLSearchParams, patch: { tab?: TaskTab; creating?: boolean }): URLSearchParams {
  const next = new URLSearchParams(params);
  if (patch.tab !== undefined) {
    if (patch.tab === 'pendientes') next.delete('estado');
    else next.set('estado', patch.tab);
  }
  if (patch.creating === true) next.set('nueva', '1');
  if (patch.creating === false) {
    next.delete('nueva');
    next.delete('descripcion');
  }
  return next;
}
```

`MaintenancePage.tsx` — estructura y reglas (seguir los patrones de `SensorsPage`/`AlertsPage`):
```tsx
export function MaintenancePage() {
  const [params, setParams] = useSearchParams();
  const view = readMaintenanceView(params);
  const tasks = useMaintenance(); // una sola consulta; las pestañas filtran en el cliente (conteos y cambio instantáneo)
  const now = useNow();
  const wide = useMediaQuery('(min-width: 768px)');
  const byTab = useMemo(() => {
    const all = tasks.data?.data ?? [];
    return Object.fromEntries(
      TASK_TABS.map((tab) => [tab, sortTasks(all.filter((t) => t.status === TAB_STATUS[tab]), now)]),
    ) as Record<TaskTab, MaintenanceTask[]>;
  }, [tasks.data, now]);
  // …
}
```
- Pestañas: `<div role="tablist" aria-label="Estado de las tareas">` con `<button role="tab" aria-selected aria-controls id>`; flechas izquierda/derecha mueven el foco y activan la pestaña (patrón WAI-ARIA de pestañas con activación automática); el panel es `<div role="tabpanel" aria-labelledby>`.
- Cambiar de pestaña: `setParams(withMaintenanceView(params, { tab }), { replace: true })`.
- Lista: `<ul aria-label="Tareas pendientes | Tareas en progreso | Tareas completadas">`; vacío: "No hay tareas pendientes." / "No hay tareas en progreso." / "No hay tareas completadas." dentro del panel.
- "Nueva tarea" abre el diálogo poniendo `nueva=1` en la URL (push); cerrar o crear lo quita con `replace`.
- La nota "En progreso" bajo su pestaña: "Las tareas pasan a 'En progreso' desde el sistema del proveedor; aquí puedes completarlas con evidencia." (limitación del contrato).
- `DataState label="tareas de mantenimiento" query={tasks}` envuelve el panel.
- Estado de selección para los diálogos de la Task 7: `const [completing, setCompleting] = useState<MaintenanceTask | null>(null)` y `const [viewing, setViewing] = useState<MaintenanceTask | null>(null)`; en esta tarea solo se guardan.

`TaskList.tsx`: lista con, por tarea, `<li>` → descripción (`<p>`), meta (vencimiento con `formatDate`, insignia "Vencida" con icono `TriangleAlert` + texto y `data-overdue`), acciones. Los botones llevan nombre accesible completo: `aria-label={`Completar: ${task.description}`}` y `aria-label={`Ver evidencia: ${task.description}`}`.

`CreateTaskDialog.tsx`:
```tsx
export function CreateTaskDialog({ initialDescription, onClose, onCreated }: Props) {
  const create = useCreateTask();
  const [description, setDescription] = useState(initialDescription);
  const [dueDate, setDueDate] = useState('');
  const [errors, setErrors] = useState<{ description?: string; due_date?: string; form?: string }>({});
  const descriptionId = useId();
  const dueId = useId();

  async function submit(event: FormEvent) {
    event.preventDefault();
    if (create.isPending) return;
    const issue = validateDescription(description);
    if (issue) {
      setErrors({ description: issue === 'corta' ? 'Escribe al menos 3 caracteres.' : 'Usa como máximo 500 caracteres.' });
      return;
    }
    setErrors({});
    try {
      const task = await create.mutateAsync({ description: description.trim(), due_date: dueDate || null });
      onCreated(task);
    } catch (error) {
      const fields = error instanceof ApiError ? error.fieldErrors : [];
      const next: typeof errors = {};
      for (const field of fields) {
        if (field.path === 'description' || field.path === 'due_date') next[field.path] = field.message;
      }
      if (Object.keys(next).length === 0) next.form = errorMessage(error);
      setErrors(next);
    }
  }
  // <Dialog title="Nueva tarea de mantenimiento" busy={create.isPending} onClose={onClose}
  //   footer={<><Button variant="secondary" onClick={onClose} disabled={create.isPending}>Cancelar</Button>
  //            <Button type="submit" form={formId} disabled={create.isPending}>{create.isPending ? 'Creando…' : 'Crear tarea'}</Button></>}>
  //   <form id={formId} onSubmit={submit} noValidate> … campos con aria-invalid/aria-describedby … </form>
  // </Dialog>
}
```
(El `<form>` usa `noValidate` para que los mensajes sean los propios y accesibles; cada error va en un `<p id>` enlazado con `aria-describedby`; `errors.form` en `role="alert"`.)

En `routes.tsx`: reemplazar el `PendingSection` de `mantenimiento` por `<MaintenancePage />` (dentro de `RequireRole ADMIN`).

`Maintenance.module.css`: `.page`, `.toolbar`, `.tabs` (botones ≥44 px; la pestaña activa con `aria-selected='true'` usa `--accent`), `.list` sin viñetas, `.task` (tarjeta con borde), `.badge` (fondo `--status-critical-bg`, texto `--status-critical-fg`, icono), `.meta` (`--text-muted`), `.actions`, `.field` (label + control, 44 px), `.fieldError` (`--status-critical-fg`), `.note`.

- [ ] **Step 4: Correr y verificar que pasan**

Run: `pnpm --filter @gd/web test; pnpm --filter @gd/web typecheck; pnpm lint`
Expected: PASS.

- [ ] **Step 5: Commit**

```
git add apps/web/src
git commit -m "feat(web): página de mantenimiento con pestañas, vencidas y creación de tareas"
```

---

### Task 7: Completar con evidencia y ver la evidencia

**Files:**
- Create: `apps/web/src/features/maintenance/CompleteTaskDialog.tsx`, `EvidenceDialog.tsx`, `CompleteTaskDialog.test.tsx`
- Modify: `apps/web/src/features/maintenance/MaintenancePage.tsx`, `Maintenance.module.css`, `MaintenancePage.test.tsx`

**Interfaces:**
- Consumes: `useCompleteTask` (Task 3); `validateEvidence`, `EVIDENCE_ACCEPT`, `MAX_EVIDENCE_BYTES`, `isImageType`, `formatNumber` (`@gd/domain`); `Dialog`, `useObjectUrl` (Task 5); `ProtectedFile` (Task 5); `errorMessage`.
- Produces:
  - `CompleteTaskDialog({ task, onClose, onCompleted })`: título "Completar tarea"; muestra la descripción; campo "Evidencia (imagen o PDF, máximo 5 MB)" (`type="file"`, `accept={EVIDENCE_ACCEPT}`, un archivo); al elegir valida: "El archivo está vacío.", "El archivo supera 5 MB.", "Formato no permitido. Usa JPG, PNG, WebP o PDF."; vista previa (imagen con URL de objeto, o nombre y tamaño para PDF); botón "Completar tarea" deshabilitado sin archivo válido o mientras sube; durante la subida `<progress max={1} value>` con `aria-label="Progreso de la subida"` y texto "Subiendo… 42 %", y botón "Cancelar subida" que aborta; errores en `role="alert"` (413 → "El archivo supera 5 MB."); tras un error el archivo elegido se conserva para reintentar; cancelar no es un error.
  - `EvidenceDialog({ task, onClose })`: `Dialog` ancho "Evidencia" con `ProtectedFile`.
  - En la página: "Completar" abre `CompleteTaskDialog`; al completar, la tarea pasa a "Completadas" y se anuncia en un `role="status"` "Tarea completada."; "Ver evidencia" abre `EvidenceDialog`.

- [ ] **Step 1: Escribir los tests que fallan**

`CompleteTaskDialog.test.tsx`:
```tsx
import type { MaintenanceTask } from '@gd/api';
import { MAX_EVIDENCE_BYTES } from '@gd/domain';
import { screen, waitFor, within } from '@testing-library/react';
import userEvent from '@testing-library/user-event';
import { http, HttpResponse } from 'msw';
import { beforeEach, describe, expect, it, vi } from 'vitest';
import { db } from '../../mocks/db';
import { server } from '../../mocks/server';
import { createTestServices, loginAs, renderInApp } from '../../test/renderApp';
import { CompleteTaskDialog } from './CompleteTaskDialog';

const task: MaintenanceTask = { id: 'mt-0002', description: 'Revisar bomba de agua', status: 'PENDING' };
const png = (size = 16, name = 'foto.png') => new File([new Uint8Array(size)], name, { type: 'image/png' });

beforeEach(() => {
  let n = 0;
  URL.createObjectURL = vi.fn(() => `blob:test/${++n}`);
  URL.revokeObjectURL = vi.fn();
});

async function open(onCompleted = vi.fn(), onClose = vi.fn()) {
  const services = createTestServices();
  await loginAs(services, 'admin');
  renderInApp(services, <CompleteTaskDialog task={task} onClose={onClose} onCompleted={onCompleted} />);
  const dialog = await screen.findByRole('dialog', { name: 'Completar tarea' });
  return { dialog: within(dialog), onCompleted, onClose };
}
const fileInput = (dialog: ReturnType<typeof within>) => dialog.getByLabelText(/^Evidencia/);

describe('CompleteTaskDialog', () => {
  it('sin archivo no se puede completar', async () => {
    const { dialog } = await open();
    expect(dialog.getByText('Revisar bomba de agua')).toBeInTheDocument();
    expect(dialog.getByRole('button', { name: 'Completar tarea' })).toBeDisabled();
  });

  it('muestra la vista previa de una imagen y completa la tarea', async () => {
    const { dialog, onCompleted } = await open();
    await userEvent.upload(fileInput(dialog), png());
    expect(dialog.getByRole('img', { name: 'Vista previa de foto.png' })).toHaveAttribute('src', 'blob:test/1');
    await userEvent.click(dialog.getByRole('button', { name: 'Completar tarea' }));
    await waitFor(() => expect(onCompleted).toHaveBeenCalledWith(expect.objectContaining({ id: 'mt-0002', status: 'DONE' })));
    expect(db.tasks.find((t) => t.id === 'mt-0002')?.evidence_url).toMatch(/foto\.png$/);
  });

  it('un PDF muestra nombre y tamaño en lugar de imagen', async () => {
    const { dialog } = await open();
    await userEvent.upload(fileInput(dialog), new File([new Uint8Array(2048)], 'informe.pdf', { type: 'application/pdf' }));
    expect(dialog.getByText(/informe\.pdf/)).toBeInTheDocument();
    expect(dialog.getByText(/2 kB/)).toBeInTheDocument();
    expect(dialog.queryByRole('img')).not.toBeInTheDocument();
  });

  it('rechaza en el cliente un archivo de más de 5 MB sin subir nada', async () => {
    let uploads = 0;
    server.use(http.post('*/api/v1/maintenance/:id/complete', () => { uploads += 1; return HttpResponse.json({}); }));
    const { dialog } = await open();
    await userEvent.upload(fileInput(dialog), png(MAX_EVIDENCE_BYTES + 1, 'grande.png'));
    expect(dialog.getByRole('alert')).toHaveTextContent('El archivo supera 5 MB.');
    expect(dialog.getByRole('button', { name: 'Completar tarea' })).toBeDisabled();
    expect(uploads).toBe(0);
  });

  it('rechaza un tipo no permitido y un archivo vacío', async () => {
    const { dialog } = await open();
    const user = userEvent.setup({ applyAccept: false });
    await user.upload(fileInput(dialog), new File([new Uint8Array(8)], 'datos.zip', { type: 'application/zip' }));
    expect(dialog.getByRole('alert')).toHaveTextContent('Formato no permitido. Usa JPG, PNG, WebP o PDF.');
    await user.upload(fileInput(dialog), new File([], 'vacio.png', { type: 'image/png' }));
    expect(dialog.getByRole('alert')).toHaveTextContent('El archivo está vacío.');
  });

  it('si el servidor responde 413 lo dice y deja reintentar con el mismo archivo', async () => {
    server.use(
      http.post('*/api/v1/maintenance/:id/complete', () => HttpResponse.json({ error: { code: 'UPLOAD_TOO_LARGE', message: 'x' } }, { status: 413 }), { once: true }),
    );
    const { dialog, onCompleted } = await open();
    await userEvent.upload(fileInput(dialog), png());
    await userEvent.click(dialog.getByRole('button', { name: 'Completar tarea' }));
    expect(await dialog.findByRole('alert')).toHaveTextContent('El archivo supera 5 MB.');
    expect(dialog.getByRole('img', { name: 'Vista previa de foto.png' })).toBeInTheDocument();
    await userEvent.click(dialog.getByRole('button', { name: 'Completar tarea' }));
    await waitFor(() => expect(onCompleted).toHaveBeenCalled());
  });

  it('durante la subida muestra el progreso, bloquea el cierre y un doble clic no sube dos veces', async () => {
    let uploads = 0;
    let release: () => void = () => {};
    server.use(
      http.post('*/api/v1/maintenance/:id/complete', async () => {
        uploads += 1;
        await new Promise<void>((resolve) => { release = resolve; });
        return HttpResponse.json({ ...task, status: 'DONE', evidence_url: '/api/v1/uploads/x.png' });
      }),
    );
    const { dialog, onCompleted, onClose } = await open();
    await userEvent.upload(fileInput(dialog), png());
    const submit = dialog.getByRole('button', { name: 'Completar tarea' });
    await userEvent.dblClick(submit);
    expect(await dialog.findByRole('progressbar', { name: 'Progreso de la subida' })).toBeInTheDocument();
    expect(dialog.getByRole('button', { name: 'Cerrar' })).toBeDisabled();
    await userEvent.keyboard('{Escape}');
    expect(onClose).not.toHaveBeenCalled();
    release();
    await waitFor(() => expect(onCompleted).toHaveBeenCalledTimes(1));
    expect(uploads).toBe(1);
  });

  it('cancelar la subida no completa la tarea ni muestra un error', async () => {
    server.use(http.post('*/api/v1/maintenance/:id/complete', async () => { await new Promise(() => {}); return HttpResponse.json({}); }));
    const { dialog, onCompleted } = await open();
    await userEvent.upload(fileInput(dialog), png());
    await userEvent.click(dialog.getByRole('button', { name: 'Completar tarea' }));
    await userEvent.click(await dialog.findByRole('button', { name: 'Cancelar subida' }));
    await waitFor(() => expect(dialog.queryByRole('progressbar')).not.toBeInTheDocument());
    expect(dialog.queryByRole('alert')).not.toBeInTheDocument();
    expect(onCompleted).not.toHaveBeenCalled();
    expect(dialog.getByRole('button', { name: 'Completar tarea' })).toBeEnabled();
  });

  it('si la sesión expira durante la subida se renueva y se sube una sola vez más', async () => {
    let calls = 0;
    server.use(
      http.post('*/api/v1/maintenance/:id/complete', () => {
        calls += 1;
        return HttpResponse.json({ error: { code: 'UNAUTHORIZED', message: 'x' } }, { status: 401 });
      }, { once: true }),
    );
    const { dialog, onCompleted } = await open();
    await userEvent.upload(fileInput(dialog), png());
    await userEvent.click(dialog.getByRole('button', { name: 'Completar tarea' }));
    await waitFor(() => expect(onCompleted).toHaveBeenCalledWith(expect.objectContaining({ status: 'DONE' })));
    expect(calls).toBe(1);
    expect(db.tasks.find((t) => t.id === 'mt-0002')?.status).toBe('DONE');
  });
});
```
Añadir a `MaintenancePage.test.tsx`:
```tsx
it('completar una tarea la mueve a "Completadas" y deja ver su evidencia', async () => {
  URL.createObjectURL = vi.fn(() => 'blob:test/1');
  URL.revokeObjectURL = vi.fn();
  await openMaintenance();
  const list = await screen.findByRole('list', { name: 'Tareas pendientes' });
  await userEvent.click(within(list).getAllByRole('button', { name: /^Completar: / })[1]!);
  const dialog = within(screen.getByRole('dialog', { name: 'Completar tarea' }));
  await userEvent.upload(dialog.getByLabelText(/^Evidencia/), new File([new Uint8Array(8)], 'foto.png', { type: 'image/png' }));
  await userEvent.click(dialog.getByRole('button', { name: 'Completar tarea' }));
  await waitFor(() => expect(screen.queryByRole('dialog')).not.toBeInTheDocument());
  expect(await screen.findByText('Tarea completada.')).toBeInTheDocument();
  expect(await screen.findByRole('tab', { name: 'Completadas (3)' })).toBeInTheDocument();
  await userEvent.click(screen.getByRole('tab', { name: 'Completadas (3)' }));
  const done = await screen.findByRole('list', { name: 'Tareas completadas' });
  await userEvent.click(within(done).getAllByRole('button', { name: /^Ver evidencia: / })[0]!);
  const evidence = within(await screen.findByRole('dialog', { name: 'Evidencia' }));
  expect(await evidence.findByRole('img')).toHaveAttribute('src', 'blob:test/1');
});
```
(En jsdom, MSW intercepta `XMLHttpRequest`; si los eventos de progreso no se emiten, las pruebas no dependen del porcentaje exacto, solo de que la barra exista durante la subida.)

- [ ] **Step 2: Correr y verificar que fallan**

Run: `pnpm --filter @gd/web exec vitest run src/features/maintenance`
Expected: FAIL — no existen los diálogos.

- [ ] **Step 3: Implementar**

`CompleteTaskDialog.tsx`:
```tsx
import type { MaintenanceTask } from '@gd/api';
import { EVIDENCE_ACCEPT, formatNumber, isImageType, validateEvidence, type EvidenceIssue } from '@gd/domain';
import { useCompleteTask } from '@gd/query';
import { useId, useRef, useState, type ChangeEvent, type FormEvent } from 'react';
import { errorMessage } from '../../app/errorMessage';
import { Button } from '../../ui/Button';
import { Dialog } from '../../ui/Dialog';
import { useObjectUrl } from '../../ui/useObjectUrl';
import styles from './Maintenance.module.css';

const ISSUE_TEXT: Record<EvidenceIssue, string> = {
  vacio: 'El archivo está vacío.',
  tamano: 'El archivo supera 5 MB.',
  tipo: 'Formato no permitido. Usa JPG, PNG, WebP o PDF.',
};

function isAbort(error: unknown): boolean {
  return typeof error === 'object' && error !== null && (error as { name?: unknown }).name === 'AbortError';
}

export function CompleteTaskDialog({
  task,
  onClose,
  onCompleted,
}: {
  task: MaintenanceTask;
  onClose: () => void;
  onCompleted: (task: MaintenanceTask) => void;
}) {
  const complete = useCompleteTask();
  const [file, setFile] = useState<File | null>(null);
  const [problem, setProblem] = useState<string | null>(null);
  const [progress, setProgress] = useState<number | null>(null);
  const controllerRef = useRef<AbortController | null>(null);
  const preview = useObjectUrl(file && isImageType(file.type) ? file : null);
  const formId = useId();
  const inputId = useId();
  const uploading = complete.isPending;

  function choose(event: ChangeEvent<HTMLInputElement>) {
    const picked = event.target.files?.[0] ?? null;
    if (!picked) {
      setFile(null);
      setProblem(null);
      return;
    }
    const issue = validateEvidence(picked);
    setProblem(issue ? ISSUE_TEXT[issue] : null);
    setFile(issue ? null : picked);
  }

  async function submit(event: FormEvent) {
    event.preventDefault();
    if (!file || uploading) return; // un doble clic no sube dos veces
    const controller = new AbortController();
    controllerRef.current = controller;
    setProblem(null);
    setProgress(0);
    try {
      const done = await complete.mutateAsync({
        id: task.id,
        file,
        fileName: file.name,
        onProgress: setProgress,
        signal: controller.signal,
      });
      onCompleted(done);
    } catch (error) {
      if (!isAbort(error)) setProblem(errorMessage(error));
    } finally {
      setProgress(null);
      controllerRef.current = null;
    }
  }

  return (
    <Dialog
      title="Completar tarea"
      busy={uploading}
      onClose={onClose}
      footer={
        <>
          {uploading ? (
            <Button variant="secondary" onClick={() => controllerRef.current?.abort()}>
              Cancelar subida
            </Button>
          ) : (
            <Button variant="secondary" onClick={onClose}>
              Cancelar
            </Button>
          )}
          <Button type="submit" form={formId} disabled={!file || uploading}>
            Completar tarea
          </Button>
        </>
      }
    >
      <p className={styles.taskText}>{task.description}</p>
      <form id={formId} onSubmit={submit} noValidate className={styles.field}>
        <label htmlFor={inputId}>Evidencia (imagen o PDF, máximo 5 MB)</label>
        <input id={inputId} type="file" accept={EVIDENCE_ACCEPT} onChange={choose} disabled={uploading} />
      </form>
      {problem && (
        <p role="alert" className={styles.fieldError}>
          {problem}
        </p>
      )}
      {file && preview && <img className={styles.preview} src={preview} alt={`Vista previa de ${file.name}`} />}
      {file && !isImageType(file.type) && (
        <p className={styles.meta}>
          {file.name} · {formatNumber(file.size / 1024, 0)} kB
        </p>
      )}
      {uploading && progress !== null && (
        <div className={styles.upload}>
          <progress max={1} value={progress} aria-label="Progreso de la subida" />
          <span>Subiendo… {formatNumber(progress * 100, 0)} %</span>
        </div>
      )}
    </Dialog>
  );
}
```
`EvidenceDialog.tsx`:
```tsx
import type { MaintenanceTask } from '@gd/api';
import { Dialog } from '../../ui/Dialog';
import { ProtectedFile } from '../files/ProtectedFile';

export function EvidenceDialog({ task, onClose }: { task: MaintenanceTask; onClose: () => void }) {
  return (
    <Dialog title="Evidencia" size="wide" onClose={onClose}>
      <p>{task.description}</p>
      {task.evidence_url ? (
        <ProtectedFile url={task.evidence_url} label={`Evidencia de: ${task.description}`} />
      ) : (
        <p>Esta tarea no tiene evidencia.</p>
      )}
    </Dialog>
  );
}
```
En `MaintenancePage.tsx`: renderizar `CompleteTaskDialog` cuando `completing` (al completar: `setCompleting(null)`, `setNotice('Tarea completada.')`) y `EvidenceDialog` cuando `viewing`; un `<p role="status" aria-live="polite">{notice}</p>` siempre montado (vacío si no hay aviso). CSS: `.preview { max-width: 100%; max-height: 240px; object-fit: contain; }`, `.upload { display: flex; gap: var(--space-3); align-items: center; }`, `.upload progress { flex: 1; height: 12px; }`.

- [ ] **Step 4: Correr y verificar que pasan**

Run: `pnpm --filter @gd/web exec vitest run src/features/maintenance` (varias veces seguidas); `pnpm --filter @gd/web test; pnpm --filter @gd/web typecheck; pnpm lint`
Expected: PASS y estable. Si `formatNumber(2048/1024, 0)` no da "2", ajustar la aserción al formato es-CO real.

- [ ] **Step 5: Commit**

```
git add apps/web/src/features/maintenance
git commit -m "feat(web): completar tareas con evidencia, progreso de subida y visor de evidencia protegida"
```

---

### Task 8: Página de Reportes

**Files:**
- Create: `apps/web/src/features/reports/ReportsPage.tsx`, `Reports.module.css`, `ReportsPage.test.tsx`
- Modify: `apps/web/src/app/routes.tsx`

**Interfaces:**
- Consumes: `useStructuralReport` (Task 3); `REPORT_PRESETS`, `DEFAULT_REPORT_DAYS`, `presetRange`, `validateReportRange`, `reportFileName`, `bogotaToday`, `formatDate` (`@gd/domain`); `downloadBlob`, `useMediaQuery`, `Button`, `useNow`, `errorMessage`.
- Produces: `/reportes` → `ReportsPage`: h1 "Reportes"; tarjeta "Salud estructural" con `fieldset` "Periodo" (radios "Últimos 7 días", "Últimos 30 días" —por defecto—, "Últimos 90 días", "Personalizado"), campos "Desde" y "Hasta" (`type="date"`, visibles solo en "Personalizado", `max` = hoy en Bogotá), resumen "Del {fecha} al {fecha}", botón "Generar PDF"; durante la petición el botón dice "Generando…", queda deshabilitado y hay un `role="status"` "Generando el reporte…"; al terminar se descarga `salud-estructural_<desde>_<hasta>.pdf` y el estado dice "Reporte descargado: <archivo>"; errores de rango bajo los campos ("Usa fechas válidas.", "La fecha inicial debe ser anterior a la final.", "La fecha final no puede ser posterior a hoy."); error del servidor en `role="alert"` con "Reintentar"; si la respuesta no es un PDF: "El servidor no devolvió un PDF.". Tarjeta "Consumo mensual" con la etiqueta "Próximamente" y sin controles activos. En <768 px: "Disponible en tablet o escritorio" en lugar del formulario.

- [ ] **Step 1: Escribir el test que falla**

`ReportsPage.test.tsx`:
```tsx
import { screen, waitFor, within } from '@testing-library/react';
import userEvent from '@testing-library/user-event';
import { http, HttpResponse } from 'msw';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { server } from '../../mocks/server';
import { createTestServices, loginAs, renderApp } from '../../test/renderApp';

const downloads: Array<{ name: string; type: string }> = [];
vi.mock('../../ui/downloadBlob', () => ({
  downloadBlob: (blob: Blob, name: string) => downloads.push({ name, type: blob.type }),
}));

beforeEach(() => {
  downloads.length = 0;
  vi.useFakeTimers({ toFake: ['Date'] });
  vi.setSystemTime(new Date('2026-10-07T03:30:00Z')); // 6 oct en Bogotá
});
afterEach(() => {
  vi.useRealTimers();
  vi.unstubAllGlobals();
});

async function openReports(who: 'admin' | 'residente' = 'admin') {
  const services = createTestServices();
  await loginAs(services, who);
  renderApp(services, '/reportes');
  return services;
}

describe('página de reportes', () => {
  it('por defecto propone los últimos 30 días y descarga el PDF con su nombre', async () => {
    const requested: string[] = [];
    server.use(
      http.get('*/api/v1/reports/structural_health', ({ request }) => {
        requested.push(new URL(request.url).search);
        return new HttpResponse('%PDF-1.4 x', { headers: { 'Content-Type': 'application/pdf' } });
      }),
    );
    await openReports();
    const card = within(await screen.findByRole('region', { name: 'Salud estructural' }));
    expect(card.getByRole('radio', { name: 'Últimos 30 días' })).toBeChecked();
    await userEvent.click(card.getByRole('button', { name: 'Generar PDF' }));
    await waitFor(() => expect(downloads).toEqual([{ name: 'salud-estructural_2026-09-06_2026-10-06.pdf', type: 'application/pdf' }]));
    expect(requested).toEqual(['?desde=2026-09-06&hasta=2026-10-06']);
    expect(card.getByRole('status')).toHaveTextContent('Reporte descargado: salud-estructural_2026-09-06_2026-10-06.pdf');
  });

  it('mientras genera deshabilita el botón y no permite un segundo envío', async () => {
    let calls = 0;
    let release: () => void = () => {};
    server.use(
      http.get('*/api/v1/reports/structural_health', async () => {
        calls += 1;
        await new Promise<void>((resolve) => { release = resolve; });
        return new HttpResponse('%PDF-1.4 x', { headers: { 'Content-Type': 'application/pdf' } });
      }),
    );
    await openReports();
    const card = within(await screen.findByRole('region', { name: 'Salud estructural' }));
    await userEvent.dblClick(card.getByRole('button', { name: 'Generar PDF' }));
    const busy = await card.findByRole('button', { name: 'Generando…' });
    expect(busy).toBeDisabled();
    expect(card.getByRole('status')).toHaveTextContent('Generando el reporte…');
    release();
    await waitFor(() => expect(downloads).toHaveLength(1));
    expect(calls).toBe(1);
  });

  it('valida el rango personalizado: orden y que no pase de hoy', async () => {
    await openReports();
    const card = within(await screen.findByRole('region', { name: 'Salud estructural' }));
    await userEvent.click(card.getByRole('radio', { name: 'Personalizado' }));
    const desde = card.getByLabelText('Desde');
    const hasta = card.getByLabelText('Hasta');
    expect(hasta).toHaveAttribute('max', '2026-10-06');
    await userEvent.clear(desde);
    await userEvent.type(desde, '2026-10-05');
    await userEvent.clear(hasta);
    await userEvent.type(hasta, '2026-10-01');
    await userEvent.click(card.getByRole('button', { name: 'Generar PDF' }));
    expect(card.getByText('La fecha inicial debe ser anterior a la final.')).toBeInTheDocument();
    await userEvent.clear(hasta);
    await userEvent.type(hasta, '2026-10-09');
    await userEvent.click(card.getByRole('button', { name: 'Generar PDF' }));
    expect(card.getByText('La fecha final no puede ser posterior a hoy.')).toBeInTheDocument();
    expect(downloads).toHaveLength(0);
  });

  it('si el servidor falla lo dice y se puede reintentar', async () => {
    server.use(http.get('*/api/v1/reports/structural_health', () => HttpResponse.json({ error: { code: 'X', message: 'x' } }, { status: 500 }), { once: true }));
    await openReports();
    const card = within(await screen.findByRole('region', { name: 'Salud estructural' }));
    await userEvent.click(card.getByRole('button', { name: 'Generar PDF' }));
    expect(await card.findByRole('alert')).toHaveTextContent('El servidor tuvo un problema');
    await userEvent.click(card.getByRole('button', { name: 'Reintentar' }));
    await waitFor(() => expect(downloads).toHaveLength(1));
  });

  it('si la respuesta no es un PDF no descarga nada', async () => {
    server.use(http.get('*/api/v1/reports/structural_health', () => HttpResponse.text('<html>')));
    await openReports();
    const card = within(await screen.findByRole('region', { name: 'Salud estructural' }));
    await userEvent.click(card.getByRole('button', { name: 'Generar PDF' }));
    expect(await card.findByRole('alert')).toHaveTextContent('El servidor no devolvió un PDF.');
    expect(downloads).toHaveLength(0);
  });

  it('el consumo mensual aparece como "Próximamente" sin controles activos', async () => {
    await openReports();
    const card = within(await screen.findByRole('region', { name: 'Consumo mensual' }));
    expect(card.getByText('Próximamente')).toBeInTheDocument();
    expect(card.queryByRole('button')).not.toBeInTheDocument();
  });

  it('en pantalla angosta el formulario no está disponible; el residente no entra', async () => {
    vi.stubGlobal('matchMedia', (query: string) => ({ matches: false, media: query, addEventListener() {}, removeEventListener() {} }));
    await openReports();
    expect(await screen.findByText('Disponible en tablet o escritorio')).toBeInTheDocument();
    expect(screen.queryByRole('button', { name: 'Generar PDF' })).not.toBeInTheDocument();
  });
});
```
(El caso del residente —"Sin permiso" y ninguna petición a `/reports`— va en un `it` aparte sin el stub de `matchMedia`.)

- [ ] **Step 2: Correr y verificar que falla**

Run: `pnpm --filter @gd/web exec vitest run src/features/reports`
Expected: FAIL — la ruta muestra el marcador.

- [ ] **Step 3: Implementar**

`ReportsPage.tsx` (reglas):
```tsx
type Mode = (typeof REPORT_PRESETS)[number] | 'custom';
const RANGE_ERROR: Record<ReportRangeIssue, string> = {
  formato: 'Usa fechas válidas.',
  orden: 'La fecha inicial debe ser anterior a la final.',
  futuro: 'La fecha final no puede ser posterior a hoy.',
};

export function ReportsPage() {
  const report = useStructuralReport();
  const now = useNow();
  const wide = useMediaQuery('(min-width: 768px)');
  const [mode, setMode] = useState<Mode>(DEFAULT_REPORT_DAYS);
  const [custom, setCustom] = useState(() => presetRange(DEFAULT_REPORT_DAYS, new Date()));
  const [rangeError, setRangeError] = useState<string | null>(null);
  const [message, setMessage] = useState<{ kind: 'done' | 'error'; text: string } | null>(null);
  const range = mode === 'custom' ? custom : presetRange(mode, now);
  const today = bogotaToday(now);

  async function generate() {
    if (report.isPending) return;
    const issue = validateReportRange(range.desde, range.hasta, now);
    if (issue) {
      setRangeError(RANGE_ERROR[issue]);
      return;
    }
    setRangeError(null);
    setMessage(null);
    try {
      const blob = await report.mutateAsync(range);
      if (blob.type && !blob.type.includes('pdf')) {
        setMessage({ kind: 'error', text: 'El servidor no devolvió un PDF.' });
        return;
      }
      const name = reportFileName(range.desde, range.hasta);
      downloadBlob(blob, name);
      setMessage({ kind: 'done', text: `Reporte descargado: ${name}` });
    } catch (error) {
      setMessage({ kind: 'error', text: errorMessage(error) });
    }
  }
  // …
}
```
- Marcado: `<section aria-labelledby>` "Salud estructural" (texto: "Resumen de vibraciones, inclinación y fisuras medidas en el periodo."), `<fieldset><legend>Periodo</legend>` con radios; campos de fecha con `max={today}`; resumen "Del {formatDate(desde)} al {formatDate(hasta)}"; `<p role="status">` siempre montado con "Generando el reporte…" o el mensaje `done`; `role="alert"` con el error y "Reintentar" (vuelve a llamar a `generate`).
- Un blob con `type` vacío se acepta (algunos servidores no lo envían): solo se rechaza un tipo explícito que no sea PDF. El test "no es un PDF" usa `text/plain`.
- `<section aria-labelledby>` "Consumo mensual": texto "Comparativo mensual de agua y energía." + insignia "Próximamente"; sin botones.
- Ruta: reemplazar el `PendingSection` de `reportes`.
- CSS: tarjetas como `Dashboards.module.css`; radios y campos ≥44 px; `.soon` (insignia neutra con `--status-offline-bg`/`--status-offline-fg`).

- [ ] **Step 4: Correr y verificar que pasan**

Run: `pnpm --filter @gd/web test; pnpm --filter @gd/web typecheck; pnpm lint`
Expected: PASS.

- [ ] **Step 5: Commit**

```
git add apps/web/src
git commit -m "feat(web): página de reportes con rango y descarga del PDF de salud estructural"
```

---

# Parte B — Cierre del MVP

### Task 9: Rutas diferidas y activos 3D cacheables

**Files:**
- Modify: `apps/web/src/app/routes.tsx`, `apps/web/src/app/layout/RouteErrorBoundary.tsx` (+ su test), `apps/web/src/app/routes.test.tsx`
- Create: `apps/web/scripts/twin-assets.mjs`; Modify: `apps/web/scripts/copy-3d-assets.mjs`, `apps/web/vite.config.ts`, `apps/web/src/vite-env.d.ts`, `apps/web/src/features/twin3d/twinEnvironment.tsx`, `apps/web/src/features/twin3d/assets.test.ts`, `apps/web/src/features/twin3d/twinEnvironment.test.ts`
- Modify: tests que asumían render síncrono de páginas (usar `findBy*`)

**Interfaces:**
- Produces:
  - Rutas con `React.lazy` + `Suspense` (fallback `<p role="status">Cargando la sección…</p>`): `estructural`, `consumos`, `sensores`, `aire`, `mantenimiento`, `reportes` (y `gemelo`, ya diferida). **Eager**: `login`, home (`/`), `alertas` y las páginas de error.
  - `RouteErrorBoundary`: si el error es de carga de un chunk (mensaje que contiene "Failed to fetch dynamically imported module", "error loading dynamically imported module" o "Importing a module script failed") muestra "No se pudo cargar esta sección. Puede haber una versión nueva de la aplicación." con el botón "Recargar" (`window.location.reload()`); para el resto mantiene su comportamiento actual.
  - `twin-assets.mjs`: `twinAssetsVersion(root)` → `"<versión de web-ifc>"`; `copy-3d-assets.mjs` copia **solo** el WASM a `public/3d/<versión>/web-ifc.wasm` (borra carpetas de versiones viejas); `vite.config.ts` define `__TWIN_WASM_PATH__ = "/3d/<versión>/"`.
  - El worker de fragments se importa con hash desde el paquete: `import fragmentsWorkerUrl from '@thatopen/fragments/worker?url'` en `twinEnvironment.tsx` (el paquete exporta `./worker` desde 3.4.8). Así deja de copiarse y desaparece el chunk duplicado de 1,3 MB. **Verificar** en el build y con la prueba de humo del 3D; si el export no existe o Vite no lo resuelve, conservar la copia pero en la carpeta versionada (`/3d/<versión>/fragments-worker.mjs`) y anotarlo.
  - Presupuesto: `index-*.js` ≤ 500 kB (hoy 531,82 kB) y sin el aviso de Vite de chunk > 500 kB para `index`.

- [ ] **Step 1: Escribir los tests que fallan**

Añadir a `RouteErrorBoundary.test.tsx`:
```tsx
it('si falla la descarga de una sección ofrece recargar', async () => {
  const reload = vi.fn();
  vi.stubGlobal('location', { ...window.location, reload });
  const Broken = () => {
    throw new TypeError('Failed to fetch dynamically imported module: http://localhost/assets/SensorsPage-abc.js');
  };
  renderBoundary(<Broken />); // helper existente del archivo para montar el boundary
  expect(await screen.findByText(/No se pudo cargar esta sección/)).toBeInTheDocument();
  await userEvent.click(screen.getByRole('button', { name: 'Recargar' }));
  expect(reload).toHaveBeenCalled();
  vi.unstubAllGlobals();
});
```
Añadir a `routes.test.tsx`:
```tsx
it('las secciones diferidas muestran un estado de carga y luego su contenido', async () => {
  const services = createTestServices();
  await loginAs(services, 'admin');
  renderApp(services, '/sensores');
  expect(await screen.findByRole('heading', { name: 'Sensores', level: 1 })).toBeInTheDocument();
});
```
Actualizar `assets.test.ts` (Plan 4) para la carpeta versionada:
```ts
it('el script copia el WASM de web-ifc a una carpeta con su versión', () => {
  execFileSync(process.execPath, [`${root}scripts/copy-3d-assets.mjs`], { cwd: root });
  const wasm = `${root}public/3d/0.0.77/web-ifc.wasm`;
  expect(existsSync(wasm) && statSync(wasm).size).toBeGreaterThan(100_000);
  expect([...read('public/3d/0.0.77/web-ifc.wasm').subarray(0, 4)]).toEqual([0x00, 0x61, 0x73, 0x6d]);
});
```
y `twinEnvironment.test.ts`:
```ts
it('el WASM sale de una ruta versionada y el worker de una URL del propio sitio', () => {
  const options = defaultTwinEnvironment.engineOptions();
  expect(options.wasmPath).toMatch(/^\/3d\/\d+\.\d+\.\d+\/$/);
  expect(options.workerUrl).not.toMatch(/^https?:\/\/(?!localhost)/);
});
```

- [ ] **Step 2: Correr y verificar que fallan**

Run: `pnpm --filter @gd/web test`
Expected: FAIL en los tests nuevos.

- [ ] **Step 3: Implementar**

`routes.tsx`:
```tsx
const lazyPage = <T extends Record<string, ComponentType>>(load: () => Promise<T>, name: keyof T) =>
  lazy(async () => ({ default: (await load())[name] as ComponentType }));

const SensorsPage = lazyPage(() => import('../features/sensors/SensorsPage'), 'SensorsPage');
const StructuralPage = lazyPage(() => import('../features/structural/StructuralPage'), 'StructuralPage');
const ConsumptionPage = lazyPage(() => import('../features/consumption/ConsumptionPage'), 'ConsumptionPage');
const ComfortPage = lazyPage(() => import('../features/comfort/ComfortPage'), 'ComfortPage');
const MaintenancePage = lazyPage(() => import('../features/maintenance/MaintenancePage'), 'MaintenancePage');
const ReportsPage = lazyPage(() => import('../features/reports/ReportsPage'), 'ReportsPage');
const Twin3DPage = lazy(() => import('../features/twin3d/Twin3DPage'));

function Section({ children }: { children: ReactNode }) {
  return <Suspense fallback={<p role="status">Cargando la sección…</p>}>{children}</Suspense>;
}
```
y envolver cada ruta diferida en `<Section>`. Revisar que ningún módulo eager (home, alertas, layout) importe de forma estática una página diferida o un componente pesado suyo (p. ej. `HomeDensity` importa `ZoneDensityCard` de `features/sensors`: eso está bien, es un componente pequeño; lo que no debe arrastrarse es `SensorDetailPanel` con sus series si no se usa en el arranque — comprobar con el build).

`scripts/twin-assets.mjs`:
```js
import { existsSync, readFileSync } from 'node:fs';
import { createRequire } from 'node:module';
import { dirname, join } from 'node:path';

/** Carpeta del paquete: se resuelve su entrada principal y se sube hasta su package.json. */
export function packageDir(root, name) {
  const require = createRequire(join(root, 'package.json'));
  let dir = dirname(require.resolve(name));
  while (!existsSync(join(dir, 'package.json'))) {
    const parent = dirname(dir);
    if (parent === dir) throw new Error(`No se encontró la carpeta de ${name}`);
    dir = parent;
  }
  return dir;
}

/** Versión que se usa como carpeta de los activos 3D: cambia la URL cuando cambia web-ifc (caché segura). */
export function twinAssetsVersion(root) {
  return JSON.parse(readFileSync(join(packageDir(root, 'web-ifc'), 'package.json'), 'utf8')).version;
}
```
`copy-3d-assets.mjs`: usar esos helpers; `rmSync(join(root,'public','3d'), { recursive: true, force: true })` y copiar el WASM a `public/3d/<versión>/web-ifc.wasm` (y el worker ahí también solo si se usa el plan B). `vite.config.ts`:
```ts
import { fileURLToPath } from 'node:url';
import { twinAssetsVersion } from './scripts/twin-assets.mjs';

const root = fileURLToPath(new URL('.', import.meta.url));
export default defineConfig({
  plugins: [react()],
  define: { __TWIN_WASM_PATH__: JSON.stringify(`/3d/${twinAssetsVersion(root)}/`) },
  server: { port: 5173, strictPort: true },
});
```
(Si TypeScript no acepta importar el `.mjs` sin tipos, añadir `scripts/twin-assets.d.mts` con las dos firmas.) `vite-env.d.ts`: `declare const __TWIN_WASM_PATH__: string;`. `twinEnvironment.tsx`:
```ts
import fragmentsWorkerUrl from '@thatopen/fragments/worker?url';
// …
  engineOptions: () => ({ workerUrl: fragmentsWorkerUrl, wasmPath: __TWIN_WASM_PATH__, background: readBackground() }),
```
`RouteErrorBoundary.tsx`: detectar el error de chunk con una función `isChunkLoadError(error)` (regex sobre `error.message`) y renderizar el mensaje y el botón descritos.

- [ ] **Step 4: Ajustar las pruebas a rutas asíncronas**

Con las páginas diferidas, cualquier test que hiciera `renderApp(...)` y consultara de inmediato con `getBy*` una de esas páginas debe esperar con `findBy*`/`waitFor`. Corregir solo eso (sin cambiar aserciones). Listar en el reporte los archivos tocados.

- [ ] **Step 5: Correr y verificar**

Run:
```
pnpm --filter @gd/web test
pnpm --filter @gd/web typecheck; pnpm lint
pnpm --filter @gd/web build
pnpm e2e
```
Expected: PASS. Citar del build: tamaño de `index-*.js` (≤ 500 kB), los chunks por página, que ya **no** existe un `worker-*.mjs` duplicado junto a otro worker de fragments, y que `dist/3d/<versión>/web-ifc.wasm` existe. El e2e completo (incluido el 3D) debe seguir verde: el worker con hash y la ruta versionada del WASM funcionan en Chromium.

- [ ] **Step 6: Commit**

```
git add apps/web
git commit -m "perf(web): rutas diferidas, worker de fragments con hash y WASM en carpeta versionada"
```

---

### Task 10: CSP estricta y guía de despliegue

**Files:**
- Create: `apps/web/csp.ts`, `apps/web/csp.test.ts`, `apps/web/.env.e2e`, `apps/web/playwright.csp.config.ts`, `apps/web/e2e-csp/csp.spec.ts`, `docs/despliegue.md`
- Modify: `apps/web/vite.config.ts`, `apps/web/vitest.config.ts` (incluir `csp.test.ts`), `apps/web/package.json` (scripts), `apps/web/tsconfig.json` (incluir `csp.ts`, `e2e-csp`, `playwright.csp.config.ts`)

**Interfaces:**
- Produces:
  - `buildCsp(input: { apiOrigin?: string; realtimeOrigin?: string }): string` y `cspMetaPlugin(env)` (plugin de Vite con `apply: 'build'` que inserta `<meta http-equiv="Content-Security-Policy" content="…">` al inicio de `<head>`).
  - Política base:
    ```
    default-src 'self';
    script-src 'self' 'wasm-unsafe-eval';
    style-src 'self';
    img-src 'self' blob: data:;
    font-src 'self';
    connect-src 'self' <apiOrigin> <realtimeOrigin y su equivalente ws/wss>;
    worker-src 'self' blob:;
    object-src 'none';
    base-uri 'self';
    form-action 'self';
    frame-src 'none'
    ```
    `connect-src` solo añade orígenes válidos y distintos de `'self'`; nunca `*`.
  - Scripts: `build:e2e` (`pnpm prepare:3d && vite build --mode e2e`), `preview:e2e` (`vite preview --port 4173 --strictPort`), `e2e:csp` (`playwright test -c playwright.csp.config.ts`); `.env.e2e` con `VITE_USE_MOCKS=true` y `VITE_API_BASE_URL=`.
  - `docs/despliegue.md`: cabeceras que debe poner el servidor (la misma CSP **más** `frame-ancestors 'none'`, que un `<meta>` no puede expresar; `X-Content-Type-Options: nosniff`; `Referrer-Policy: strict-origin-when-cross-origin`), caché (`/assets/*` y `/3d/<versión>/*` → `public, max-age=31536000, immutable`; `index.html`, `/models/*` y `mockServiceWorker.js` → `no-cache`), fallback de SPA a `index.html`, variables `VITE_API_BASE_URL`/`VITE_REALTIME_URL`, y los pedidos al backend (cookie httpOnly para el refresh; evidencias con URL firmada).

- [ ] **Step 1: Escribir los tests que fallan**

`apps/web/csp.test.ts`:
```ts
import { describe, expect, it } from 'vitest';
import { buildCsp } from './csp';

const directives = (csp: string) => Object.fromEntries(csp.split(';').map((d) => d.trim()).filter(Boolean).map((d) => {
  const [name, ...values] = d.split(/\s+/);
  return [name, values];
}));

describe('buildCsp', () => {
  it('política base sin orígenes externos', () => {
    const d = directives(buildCsp({}));
    expect(d['default-src']).toEqual(["'self'"]);
    expect(d['script-src']).toEqual(["'self'", "'wasm-unsafe-eval'"]);
    expect(d['style-src']).toEqual(["'self'"]);
    expect(d['worker-src']).toEqual(["'self'", 'blob:']);
    expect(d['img-src']).toEqual(["'self'", 'blob:', 'data:']);
    expect(d['object-src']).toEqual(["'none'"]);
    expect(d['base-uri']).toEqual(["'self'"]);
    expect(d['connect-src']).toEqual(["'self'"]);
  });
  it('nunca permite scripts en línea, eval ni comodines', () => {
    const csp = buildCsp({ apiOrigin: 'https://api.conjunto.co', realtimeOrigin: 'https://rt.conjunto.co' });
    expect(csp).not.toMatch(/script-src[^;]*'unsafe-inline'/);
    expect(csp).not.toMatch(/script-src[^;]*'unsafe-eval'/);
    expect(csp).not.toMatch(/(^|\s)\*(\s|;|$)/);
  });
  it('añade el API y el tiempo real (http y ws) a connect-src', () => {
    const d = directives(buildCsp({ apiOrigin: 'https://api.conjunto.co/', realtimeOrigin: 'https://rt.conjunto.co' }));
    expect(d['connect-src']).toEqual(["'self'", 'https://api.conjunto.co', 'https://rt.conjunto.co', 'wss://rt.conjunto.co']);
  });
  it('ignora orígenes inválidos o peligrosos y no los duplica', () => {
    const d = directives(buildCsp({ apiOrigin: "javascript:alert(1)", realtimeOrigin: 'no es url' }));
    expect(d['connect-src']).toEqual(["'self'"]);
    const same = directives(buildCsp({ apiOrigin: 'https://api.co', realtimeOrigin: 'https://api.co' }));
    expect(same['connect-src']).toEqual(["'self'", 'https://api.co', 'wss://api.co']);
  });
});
```
`apps/web/e2e-csp/csp.spec.ts`:
```ts
import { expect, test, type Page } from '@playwright/test';
import { ADMIN, PASSWORD, expectHome, login } from '../e2e/helpers';

async function collectViolations(page: Page) {
  const violations: string[] = [];
  await page.addInitScript(() => {
    document.addEventListener('securitypolicyviolation', (event) => {
      (window as unknown as { __csp: string[] }).__csp ??= [];
      (window as unknown as { __csp: string[] }).__csp.push(`${event.violatedDirective} ${event.blockedURI}`);
    });
  });
  page.on('console', (message) => {
    if (/Content Security Policy|Content-Security-Policy/i.test(message.text())) violations.push(message.text());
  });
  return async () => [...violations, ...(await page.evaluate(() => (window as unknown as { __csp?: string[] }).__csp ?? []))];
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
  await page.getByRole('list', { name: 'Tareas completadas' }).getByRole('button', { name: /^Ver evidencia: / }).first().click();
  await expect(page.getByRole('dialog', { name: 'Evidencia' })).toBeVisible();
  // descarga del PDF
  await page.goto('/reportes');
  const download = page.waitForEvent('download');
  await page.getByRole('button', { name: 'Generar PDF' }).click();
  expect((await download).suggestedFilename()).toMatch(/^salud-estructural_\d{4}-\d{2}-\d{2}_\d{4}-\d{2}-\d{2}\.pdf$/);

  expect(await read()).toEqual([]);
});
```

- [ ] **Step 2: Correr y verificar que fallan**

Run: `pnpm --filter @gd/web exec vitest run csp.test.ts`
Expected: FAIL — no existe `./csp`.

- [ ] **Step 3: Implementar**

`apps/web/csp.ts`:
```ts
import type { Plugin } from 'vite';

function originOf(value: string | undefined): string | null {
  if (!value) return null;
  try {
    const url = new URL(value);
    return url.protocol === 'https:' || url.protocol === 'http:' ? url.origin : null;
  } catch {
    return null;
  }
}

/** Política de seguridad de contenido del build. Sin scripts en línea ni eval; WASM solo para el visor 3D. */
export function buildCsp(input: { apiOrigin?: string; realtimeOrigin?: string }): string {
  const connect = new Set<string>(["'self'"]);
  const api = originOf(input.apiOrigin);
  if (api) connect.add(api);
  const realtime = originOf(input.realtimeOrigin);
  if (realtime) {
    connect.add(realtime);
    connect.add(realtime.replace(/^http/, 'ws'));
  }
  return [
    "default-src 'self'",
    "script-src 'self' 'wasm-unsafe-eval'",
    "style-src 'self'",
    "img-src 'self' blob: data:",
    "font-src 'self'",
    `connect-src ${[...connect].join(' ')}`,
    "worker-src 'self' blob:",
    "object-src 'none'",
    "base-uri 'self'",
    "form-action 'self'",
    "frame-src 'none'",
  ].join('; ');
}

/** Inserta la CSP solo en el build: el servidor de desarrollo de Vite necesita scripts en línea para HMR. */
export function cspMetaPlugin(env: Record<string, string>): Plugin {
  return {
    name: 'gd-csp-meta',
    apply: 'build',
    transformIndexHtml(html) {
      const content = buildCsp({
        apiOrigin: env.VITE_API_BASE_URL,
        realtimeOrigin: env.VITE_REALTIME_URL || env.VITE_API_BASE_URL,
      });
      return html.replace('<head>', `<head>\n    <meta http-equiv="Content-Security-Policy" content="${content}" />`);
    },
  };
}
```
(La prueba de "tiempo real" espera `wss://` para un origen `https://`: `'https://rt…'.replace(/^http/, 'ws')` → `wss://rt…` ✓; para `http://` → `ws://`.)

`vite.config.ts`: pasar a la forma `defineConfig(({ mode }) => { const env = loadEnv(mode, root, 'VITE_'); return { plugins: [react(), cspMetaPlugin(env)], define: …, server: … }; })`.

`playwright.csp.config.ts`:
```ts
import { defineConfig, devices } from '@playwright/test';

/** Corre contra el build de producción (con mocks) para probar la CSP real. */
export default defineConfig({
  testDir: './e2e-csp',
  reporter: process.env.CI ? 'github' : 'list',
  use: { baseURL: 'http://localhost:4173', locale: 'es-CO', timezoneId: 'America/Bogota' },
  projects: [{ name: 'escritorio', use: { ...devices['Desktop Chrome'], viewport: { width: 1440, height: 900 } } }],
  webServer: {
    command: 'pnpm build:e2e && pnpm preview:e2e',
    url: 'http://localhost:4173',
    reuseExistingServer: !process.env.CI,
    timeout: 180_000,
  },
});
```

- [ ] **Step 4: Ejecutar la prueba de CSP y corregir las violaciones reales**

Run: `pnpm --filter @gd/web e2e:csp`
Expected: PASS con cero violaciones. Si aparecen violaciones:
- **De estilo** (`style-src`): identificar el origen. Atributos `style=""` escritos como HTML (p. ej. un tooltip de ECharts con marcado propio) o `<style>` inyectados por una librería (p. ej. el overlay del logo del visor 3D o `camera-controls`). Preferir corregir la causa (clases CSS, `element.style`); si la causa es una librería que no se puede cambiar, relajar **solo** la directiva mínima (`style-src-attr 'unsafe-inline'` o `style-src-elem 'self' 'unsafe-inline'`), nunca `script-src`, y documentarlo en `csp.ts`, en su test y en `docs/despliegue.md` con el motivo exacto.
- **De script, worker o conexión**: no relajar; corregir el código (p. ej. un worker que no sea `'self'`/`blob:`).
- Cada cambio de política va con su prueba en `csp.test.ts` y queda listado en el reporte.

- [ ] **Step 5: Escribir `docs/despliegue.md`**

Con las secciones: "Qué se despliega" (carpeta `apps/web/dist`), "Variables de entorno" (tabla), "Cabeceras HTTP" (CSP completa que produce `buildCsp` + `frame-ancestors 'none'`, y las otras dos), "Caché" (tabla de rutas), "Fallback de SPA", "Modo con backend real" (`pnpm dev:api`, `pnpm contract`), "Pendientes con el backend". Texto en español, para quien configure el servidor web.

- [ ] **Step 6: Correr y verificar**

Run: `pnpm --filter @gd/web test; pnpm typecheck; pnpm lint; pnpm --filter @gd/web build; pnpm --filter @gd/web e2e:csp; pnpm e2e`
Expected: PASS. Confirmar que `pnpm dev` **no** lleva el `<meta>` de CSP (solo el build) y que el build normal de producción sí (`grep -c "Content-Security-Policy" apps/web/dist/index.html` → 1). Ningún servidor queda corriendo.

- [ ] **Step 7: Commit**

```
git add apps/web docs/despliegue.md
git commit -m "feat(web): CSP estricta en el build, prueba contra el build de producción y guía de despliegue"
```

---

### Task 11: Suite de contrato, CI y E2E de cierre

**Files:**
- Create: `apps/web/contract/contract.test.ts`, `apps/web/vitest.contract.config.ts`, `.github/workflows/ci.yml`
- Create: `apps/web/e2e/maintenance.spec.ts`, `apps/web/e2e/reports.spec.ts`, `apps/web/e2e/mobile-forms.spec.ts`
- Modify: `apps/web/package.json` (script `contract`), `package.json` raíz (scripts `contract`, `e2e:csp`, `check`), `apps/web/e2e/twin3d.spec.ts` (clic sobre el modelo, pendiente del Plan 4), `README.md`

**Interfaces:**
- Produces:
  - `pnpm contract`: suite Vitest (entorno `node`, sin MSW) que corre **solo** si existe `CONTRACT_BASE_URL`; usa `CONTRACT_ADMIN_EMAIL`/`CONTRACT_ADMIN_PASSWORD` y `CONTRACT_RESIDENT_EMAIL`/`CONTRACT_RESIDENT_PASSWORD`; las pruebas que escriben (acuse, crear y completar tarea) solo con `CONTRACT_ALLOW_WRITES=1`. Sin entorno, la suite se marca como omitida y explica cómo correrla.
  - `pnpm check`: `pnpm lint && pnpm typecheck && pnpm test && pnpm build`.
  - CI en cada push y PR: job `check` y job `e2e` (Playwright `e2e` + `e2e:csp`), con caché de pnpm y de Turborepo y el reporte de Playwright como artefacto si falla.

- [ ] **Step 1: Suite de contrato**

`apps/web/vitest.contract.config.ts`:
```ts
import { defineConfig } from 'vitest/config';

export default defineConfig({
  test: { environment: 'node', include: ['contract/**/*.test.ts'], testTimeout: 30_000 },
});
```
`apps/web/contract/contract.test.ts`:
```ts
import {
  MemoryTokenStore,
  alertListAdminSchema,
  alertListResidenteSchema,
  createApi,
  createHttpClient,
  createSessionManager,
  maintenanceTaskSchema,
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
    for (const path of ['/sensors', '/dashboard/structural', '/dashboard/consumption', '/maintenance', '/reports/structural_health']) {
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
    const response = await raw('/reports/structural_health?desde=2026-09-01&hasta=2026-10-01', session.getAccessToken());
    expect(response.status).toBe(200);
    expect(response.headers.get('content-type')).toContain('application/pdf');
    expect(new TextDecoder().decode((await response.arrayBuffer()).slice(0, 5))).toBe('%PDF-');
  });

  it('una evidencia requiere token y rol ADMIN', async () => {
    const { api, session } = await client(ADMIN);
    const done = (await api.maintenance.list('DONE')).data.find((t) => t.evidence_url);
    if (!done?.evidence_url) return; // sin tareas completadas no hay qué verificar
    const path = done.evidence_url.replace(/^.*\/api\/v1/, '');
    expect((await raw(path, null)).status).toBe(401);
    expect((await raw(path, session.getAccessToken())).status).toBe(200);
    const resident = await client(RESIDENT);
    expect((await raw(path, resident.session.getAccessToken())).status).toBe(403);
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
      const send = (bytes: Uint8Array) => {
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
    });

    it('acusar una alerta devuelve la alerta de administrador', async () => {
      const { api, session } = await client(ADMIN);
      const open = (await api.alerts.listAdmin({ acknowledged: false })).data[0];
      if (!open) return;
      await api.alerts.ack(open.alert_id);
      const body = await (await raw('/alerts', session.getAccessToken())).json();
      expect(alertListAdminSchema.safeParse(body).success).toBe(true);
    });
  });
});

describe.skipIf(enabled)('contrato con el backend real (omitido)', () => {
  it('define CONTRACT_BASE_URL y las credenciales para correr esta suite', () => {
    expect(enabled).toBe(false);
  });
});
```
(En Node la subida de contrato usa `fetch` + `FormData` nativos; la app usa `XMLHttpRequest` por el progreso, pero el contrato del servidor es el mismo.)

Scripts: en `apps/web/package.json` `"contract": "vitest run -c vitest.contract.config.ts"`; en la raíz `"contract": "pnpm --filter @gd/web contract"`, `"e2e:csp": "pnpm --filter @gd/web e2e:csp"`, `"check": "pnpm lint && pnpm typecheck && pnpm test && pnpm build"`.

Run: `pnpm contract`
Expected: 1 test pasado (el de "omitido") y el bloque principal omitido.

- [ ] **Step 2: E2E de mantenimiento, reportes y móvil**

`apps/web/e2e/maintenance.spec.ts`:
```ts
import AxeBuilder from '@axe-core/playwright';
import { expect, test } from '@playwright/test';
import { ADMIN, PASSWORD, RESIDENTE, expectHome, login } from './helpers';

const WCAG = ['wcag2a', 'wcag2aa', 'wcag21a', 'wcag21aa'];
const PNG = Buffer.from('iVBORw0KGgoAAAANSUhEUgAAAAEAAAABCAYAAAAfFcSJAAAADUlEQVR42mP8z8BQDwAEhQGAhKmMIQAAAABJRU5ErkJggg==', 'base64');

test('crear una tarea, completarla con evidencia y ver la evidencia', async ({ page }) => {
  await login(page, ADMIN, PASSWORD, '/login?escenario=sano');
  await expectHome(page);
  await page.getByRole('navigation', { name: 'Secciones' }).getByRole('link', { name: 'Mantenimiento' }).click();
  await expect(page.getByRole('tab', { name: 'Pendientes (3)' })).toBeVisible();

  await page.getByRole('button', { name: 'Nueva tarea' }).click();
  const create = page.getByRole('dialog', { name: 'Nueva tarea de mantenimiento' });
  await create.getByLabel('Descripción').fill('Revisar bomba de presión');
  await create.getByRole('button', { name: 'Crear tarea' }).click();
  await expect(page.getByRole('tab', { name: 'Pendientes (4)' })).toBeVisible();

  await page.getByRole('button', { name: 'Completar: Revisar bomba de presión' }).click();
  const complete = page.getByRole('dialog', { name: 'Completar tarea' });
  await complete.getByLabel(/^Evidencia/).setInputFiles({ name: 'foto.png', mimeType: 'image/png', buffer: PNG });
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
  await login(page, RESIDENTE);
  await expectHome(page);
  for (const path of ['/mantenimiento', '/reportes']) {
    await page.goto(path);
    await expect(page.getByRole('heading', { name: 'Sin permiso' })).toBeVisible();
  }
  expect(requests.filter((p) => /\/api\/v1\/(maintenance|uploads|reports)/.test(p))).toEqual([]);
});
```
`apps/web/e2e/reports.spec.ts`:
```ts
import AxeBuilder from '@axe-core/playwright';
import { expect, test } from '@playwright/test';
import { ADMIN, PASSWORD, expectHome, login } from './helpers';

test('descargar el PDF de salud estructural', async ({ page }) => {
  await login(page, ADMIN, PASSWORD, '/login?escenario=sano');
  await expectHome(page);
  await page.goto('/reportes');
  await expect(page.getByRole('radio', { name: 'Últimos 30 días' })).toBeChecked();
  const download = page.waitForEvent('download');
  await page.getByRole('button', { name: 'Generar PDF' }).click();
  const file = await download;
  expect(file.suggestedFilename()).toMatch(/^salud-estructural_\d{4}-\d{2}-\d{2}_\d{4}-\d{2}-\d{2}\.pdf$/);
  await expect(page.getByRole('region', { name: 'Salud estructural' }).getByRole('status')).toContainText('Reporte descargado');
  await expect(page.getByRole('region', { name: 'Consumo mensual' })).toContainText('Próximamente');
  const results = await new AxeBuilder({ page }).withTags(['wcag2a', 'wcag2aa', 'wcag21a', 'wcag21aa']).analyze();
  expect(results.violations).toEqual([]);
});
```
`apps/web/e2e/mobile-forms.spec.ts`:
```ts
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
```
Añadir a `e2e/twin3d.spec.ts` (pendiente del Plan 4 — clic sobre el modelo en un navegador real):
```ts
test('un clic sobre un sensor en el modelo abre su detalle', async ({ page }) => {
  await openTwin(page, '/gemelo?sensor=co2-gym');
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
```
(Si el centro no cae sobre el nodo —por el encuadre o el panel lateral— localizar el punto con `prefers-reduced-motion` activo para que la cámara no anime, o probar una pequeña rejilla de puntos alrededor del centro; si aun así resulta inestable, **no** dejar un test intermitente: reportarlo como `DONE_WITH_CONCERNS` con lo observado.)

- [ ] **Step 3: Flujo de CI**

`.github/workflows/ci.yml`:
```yaml
name: CI

on:
  push:
    branches: [main]
  pull_request:

concurrency:
  group: ci-${{ github.ref }}
  cancel-in-progress: true

jobs:
  check:
    runs-on: ubuntu-latest
    timeout-minutes: 20
    steps:
      - uses: actions/checkout@v4
      - uses: pnpm/action-setup@v4
      - uses: actions/setup-node@v4
        with:
          node-version: 24
          cache: pnpm
      - uses: actions/cache@v4
        with:
          path: .turbo
          key: turbo-${{ runner.os }}-${{ github.sha }}
          restore-keys: turbo-${{ runner.os }}-
      - run: pnpm install --frozen-lockfile
      - run: pnpm lint
      - run: pnpm typecheck
      - run: pnpm test
      - run: pnpm build

  e2e:
    runs-on: ubuntu-latest
    timeout-minutes: 30
    steps:
      - uses: actions/checkout@v4
      - uses: pnpm/action-setup@v4
      - uses: actions/setup-node@v4
        with:
          node-version: 24
          cache: pnpm
      - run: pnpm install --frozen-lockfile
      - run: pnpm --filter @gd/web exec playwright install --with-deps chromium
      - run: pnpm e2e
      - run: pnpm e2e:csp
      - uses: actions/upload-artifact@v4
        if: failure()
        with:
          name: playwright-report
          path: |
            apps/web/playwright-report
            apps/web/test-results
          retention-days: 7
```
(`pnpm/action-setup@v4` lee la versión de `packageManager` del `package.json` raíz. La suite de contrato no corre en CI: necesita un backend y credenciales; se documenta en el README cómo correrla.)

Actualizar `README.md` (hoy casi vacío) con: qué es, requisitos (Node 24, pnpm 10), comandos (`pnpm dev`, `pnpm dev:api`, `pnpm check`, `pnpm e2e`, `pnpm e2e:csp`, `pnpm contract` con sus variables), usuarios de demostración del modo mock, escenarios `?escenario=` y enlace a `docs/despliegue.md` y a los planes.

- [ ] **Step 4: Verificación completa**

Run: `pnpm check; pnpm e2e; pnpm e2e:csp; pnpm contract`
Expected: todo en verde en `tablet` y `escritorio`. Citar en el reporte: número de pruebas unitarias y E2E; tamaño final de `index-*.js`; que la CSP está en `dist/index.html`; resultado de axe en mantenimiento y reportes; y que no queda ningún servidor ni navegador corriendo. Validar la sintaxis del YAML de CI (por ejemplo cargándolo con un parser de YAML en un script de una línea).

- [ ] **Step 5: Commit**

```
git add .github apps/web package.json README.md
git commit -m "test: suite de contrato, CI y E2E de mantenimiento, reportes y móvil"
```

---

## Cobertura del spec en este plan

| Spec | Cubierto en | Pendiente para |
|---|---|---|
| §10.2 Mantenimiento: pestañas, "Vencida", crear (≥3, fecha opcional, 422 → campos), completar con evidencia (≤5 MB, vista previa, progreso real por XHR, 413/`UPLOAD_*`) | Tasks 1, 2, 3, 4, 6, 7 | Transición a `IN_PROGRESS` (pedido #3 al backend); kanban y calendario (fuera del MVP) |
| §10.2 Evidencia protegida (`ProtectedFile`: Bearer → blob → URL de objeto → revocar; imagen en la app, PDF en pestaña nueva y descarga; 401 → refresh) | Tasks 2, 5, 7 | URLs firmadas (pedido #10) |
| §10.3 Reportes: presets 7/30/90 o personalizado, `desde < hasta ≤ hoy`, descarga con nombre, carga indeterminada, "Consumo mensual — Próximamente" | Tasks 1, 3, 4, 8 | Reporte `monthly_consumption` (pedido #11) |
| §7.3 Mapeo de errores 413/422/5xx en formularios | Tasks 2, 6, 7, 8 | — |
| §7.4 CSP estricta; sin tokens en URLs | Tasks 2, 10 | `frame-ancestors` y cabeceras en el servidor (documentado); refresh en cookie httpOnly (pedido #5) |
| §11 Móvil: formularios "Disponible en tablet o escritorio"; teclado y foco en diálogos | Tasks 5, 6, 7, 8, 11 | — |
| §12.3 Testing Library (formulario 422, modal de evidencia, `ProtectedFile`); Playwright (crear → completar con evidencia; descargar PDF); `contract.spec`; CI | Tasks 5–8, 10, 11 | Correr `pnpm contract` cuando exista el entorno del backend |
| Pendientes de planes anteriores: carga diferida de páginas (Plan 3), caché de activos 3D, worker duplicado y clic sobre el modelo (Plan 4) | Tasks 9, 11 | Conversión del IFC fuera del hilo principal; modelo real |

## Notas de ejecución

- **Supuestos a confirmar con el backend** (la suite de contrato los detecta): nombre del campo multipart (`evidence`); formato de `due_date`, `desde` y `hasta` (`YYYY-MM-DD`); tipos de archivo aceptados; código exacto del 413; si `completed_by` es un id o un nombre (hoy no se muestra); si `evidence_url` llega como ruta (`/api/v1/uploads/…`) o como URL absoluta (ambas se aceptan si son del backend).
- **Pedidos al backend que siguen abiertos** (spec §14): `IN_PROGRESS`, `alert_id` opcional en la tarea (hoy la relación viaja en el texto de la descripción), URLs firmadas para evidencias, refresh en cookie httpOnly, `monthly_consumption`.
- **Decisiones para revisar con el usuario**: (1) las pestañas de mantenimiento filtran en el cliente una sola consulta (conteos al instante); con miles de tareas habría que paginar por estado; (2) crear, completar y generar reporte no están disponibles bajo 768 px (regla del spec §11); (3) si la prueba de CSP obliga a relajar `style-src` por una librería, queda documentado el motivo exacto; (4) el selector "Sensor" del centro de alertas sigue visible para el residente (pendiente de decisión desde el Plan 3).
- **Fuera de este plan**: tarjeta de mantenimiento con conteos en el home; notificaciones push/correo; app móvil.
