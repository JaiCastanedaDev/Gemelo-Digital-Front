# Torres dentro del conjunto: plan de implementación

> **For agentic workers:** REQUIRED SUB-SKILL: Use superpowers:subagent-driven-development (recommended) or superpowers:executing-plans to implement this plan task-by-task. Steps use checkbox (`- [ ]`) syntax for tracking.

**Goal:** Que un conjunto (`buildingId`) tenga varias torres con pisos. Sensores, alertas y tareas saben su torre; la API filtra por torre; el front tiene el selector de torres del prototipo, el edificio SVG por pisos y el gemelo IFC opcional por torre.

**Architecture:** Backend: tablas `Tower` y `TowerFloor`, columnas nulas `towerId`/`floorId`, y un único resolvedor de alcance (`resolveTowerScope`) que traduce `?tower=` a un filtro Prisma, usado por todos los servicios. Front: `@gd/api` y `@gd/query` reciben la torre como parámetro explícito (la torre entra en las query keys); un `TowerProvider` en la app la lee de `?torre=` y las páginas se la pasan a los hooks.

**Tech Stack:** Backend: Express, Prisma 5.22, Postgres 16, zod, vitest + supertest. Front: pnpm/turbo, React, react-router, TanStack Query, zod, MSW, CSS Modules, vitest + Testing Library.

**Spec:** [`docs/superpowers/specs/2026-12-20-torres-por-conjunto-design.md`](../specs/2026-12-20-torres-por-conjunto-design.md)

## Global Constraints

- Dos repos: backend `d:\Personal\Gemelo-Digital-Back` (tareas B*), front `d:\Personal\Gemelo-Digital-Front` (tareas F*). Se hace primero B y después F.
- Sin `?tower=`, todos los endpoints responden **exactamente como hoy** (los tests existentes no cambian salvo los campos nuevos).
- `tower=<uuid>` = esa torre; `tower=common` = `towerId IS NULL`; una torre inexistente, ajena o un texto que no es uuid → **404** `NOT_FOUND` con el cuerpo de error estándar.
- Campos nuevos en las respuestas: `tower_id`, `floor_id`, siempre presentes y `null` si no aplica (sensores y alertas: ambos; tareas: `tower_id`).
- `level` de torre: `CRITICAL` si hay alguna crítica activa; si no, `WARNING` si hay alguna advertencia; si no, `OK`. INFO no cambia el nivel.
- El puntaje usa `calcularScore` existente; el del conjunto no cambia.
- Tests del backend **solo** contra `db-test` (puerto 5433): `DATABASE_URL=postgresql://gemelo:gemelo@localhost:5433/gemelo_test` (el valor de `.env.test`). Nunca contra `gemelo` en 5432.
- Front: CSS Modules + `apps/web/src/ui/tokens.css`. Sin Tailwind. Textos en español; etiquetas de nivel: `Óptimo` / `Advertencia` / `Crítico`.
- Parámetro de URL del front: `torre` (`?torre=<tower_id|common>`); sin parámetro = "Conjunto".
- Modelos IFC: `/models/{model_key}.ifc` y `/models/twin-mapping.{model_key}.json` (mismo origen; la CSP no cambia).
- **Commits:** el usuario no ha pedido commits en esta sesión. Los pasos "Commit" se ejecutan solo si lo autoriza al elegir el modo de ejecución; si no, se omiten y se deja todo en el árbol de trabajo.
- En el front hay cambios previos del usuario sin commitear (`apps/web/.env.api`, `ReportsPage.test.tsx`, `mocks/handlers/reports.ts`, …): no se revierten ni se pisan.

## Review Focus

1. **Alerta en vivo de otra torre:** con la lista de alertas filtrada por Torre 1, llega `alert:new` de Torre 2 → no debe aparecer en esa lista, y sí en la de "Conjunto". Test en F3.
2. **`?torre=` obsoleto** (marcador viejo, torre de otro conjunto, texto basura) → la app vuelve a "Conjunto" con un aviso, sin pantalla de error ni consultas con 404 en bucle. Test en F5.
3. **Conjunto sin torres** → `GET /towers` devuelve `towers: []`, no hay selector y no se envía `tower`. Tests en B2 y F5.
4. **Torre con sensores sin piso o con muchos pisos** (1 o 12) → el SVG se dibuja completo y dice "N sensores sin piso asignado". Test en F6.
5. **Residente**: recibe `tower_id`/`floor_id` en alertas, pero siguen faltando `value_triggered`/`threshold_configured`. Test en B3.

---

## Backend (`d:\Personal\Gemelo-Digital-Back`)

### Task B1: Modelo de datos y migración

**Files:**
- Modify: `prisma/schema.prisma`
- Create: `prisma/migrations/<timestamp>_towers/migration.sql` (generada)
- Modify: `tests/helpers/db.js` (tablas a truncar)
- Create: `tests/helpers/towers.js`
- Test: `tests/integration/schema.test.js`

**Interfaces:**
- Produces: modelos Prisma `Tower { id, buildingId, name, order, modelKey?, floors, createdAt }` y `TowerFloor { id, towerId, name, order }` (exactamente como en la sección 1 del spec, con `@@unique([buildingId,name])`, `@@unique([towerId,order])`, `@@unique([towerId,name])` y `onDelete: Cascade`); `Device.towerId?`, `Device.floorId?` (relaciones `tower`, `floor`; índice `[buildingId, towerId]`); `Alert.towerId?`, `Alert.floorId?` (índice `[buildingId, towerId, acknowledged]`); `MaintenanceTask.towerId?` (relación `tower`). Las relaciones de `Device`/`Alert`/`MaintenanceTask` hacia `Tower` usan `onDelete: SetNull`.
- Produces: helper `createTower({ name = 'Torre 1', order = 1, modelKey = null, floors = ['Sótano','Piso 1'], buildingId = BUILDING } = {}) → Promise<Tower & { floors: TowerFloor[] }>` (pisos con `order` = índice del array).

- [ ] **Step 1: Escribir el test que falla** en `schema.test.js`: `it('las torres tienen pisos y se borran en cascada')` crea una torre con `createTower({ floors: ['Sótano','Piso 1','Cubierta'] })`, comprueba `floors.map(f => f.order)` = `[0,1,2]`, borra la torre y comprueba `prisma.towerFloor.count()` = 0. Y `it('un sensor conserva su fila si se borra su torre')`: device con `towerId`/`floorId`; tras borrar la torre, el device existe con `towerId === null`.
- [ ] **Step 2: Ejecutar y verificar que falla.** `npx vitest run tests/integration/schema.test.js` → FAIL (`prisma.tower` undefined).
- [ ] **Step 3: Implementar** los modelos y generar la migración contra db-test: `DATABASE_URL=postgresql://gemelo:gemelo@localhost:5433/gemelo_test npx prisma migrate dev --name towers`. Añadir `'tower_floors', 'towers'` a `TABLES` en `tests/helpers/db.js`.
- [ ] **Step 4: Ejecutar.** `npx vitest run` → todo en verde (159 previos + nuevos).
- [ ] **Step 5: Commit** `feat(db): torres y pisos por conjunto`.

### Task B2: Alcance por torre y `GET /towers`

**Files:**
- Create: `src/repositories/tower.repository.js`, `src/services/towers.service.js`, `src/controllers/towers.controller.js`, `src/routes/towers.routes.js`, `src/validators/towers.validators.js`
- Modify: `src/app.js` (montar `/api/v1/towers`), `src/repositories/device.repository.js`, `src/repositories/alert.repository.js`, `src/services/dashboard.service.js` (exportar `nivelDe`)
- Test: `tests/integration/towers.test.js`

**Interfaces:**
- Produces: `towerQuerySchema = z.object({ tower: z.string().min(1).optional() })` en `towers.validators.js`; los demás validators lo combinan con `.merge(towerQuerySchema)`.
- Produces: `resolveTowerScope(buildingId: string, tower?: string) → Promise<undefined | null | string>` en `towers.service.js`: `undefined` sin parámetro; `null` para `'common'`; el `towerId` si existe una torre con ese id **y** ese `buildingId`; si no, lanza `notFound('Torre no encontrada')`. Un texto que no es uuid se trata como inexistente (sin consultar Postgres con un uuid inválido).
- Produces: `towerWhere(scope) → {} | { towerId: null } | { towerId: string }` (exportado en `towers.service.js`), para meter en cualquier `where` de Prisma.
- Produces: `deviceRepository.listByBuilding(buildingId, scope?)` y `listByCategory(buildingId, category, scope?)`; `alertRepository.list({ …, scope })` y `listActive({ …, scope })`. Todos aplican `towerWhere(scope)`; con `scope` undefined el comportamiento es el de hoy.
- Produces: `nivelDe(alertas) → 'CRITICAL'|'WARNING'|'OK'` en `dashboard.service.js`.
- Produces: `GET /api/v1/towers` (ADMIN y RESIDENTE) con la forma del spec, sección 2: `{ building_id, towers: [{ tower_id, name, order, model_key, floors: [{ floor_id, name, order }], health_score, level, alerts_summary }], common: { health_score, level, alerts_summary, sensors } | null }`. `common` es `null` si no hay sensores activos con `towerId` nulo.

- [ ] **Step 1: Escribir los tests que fallan** en `towers.test.js`:
  - `devuelve towers: [] y common con todos los sensores en un conjunto sin torres`: 1 device sin torre → `towers` = `[]`, `common.sensors` = 1.
  - `calcula puntaje y nivel por torre`: Torre 1 con un device y una alerta WARNING activa; Torre 2 con un device sin alertas → T1 `level: 'WARNING'`, `health_score: 100 - SCORE_PENALTIES.WARNING`; T2 `level: 'OK'`, `health_score: 100`; los devices tienen `lastSeenAt: new Date()` para no contar como offline.
  - `una alerta INFO no cambia el nivel` → `level: 'OK'`.
  - `ordena torres por order y pisos por order`.
  - `no muestra torres de otro conjunto`: torre con `buildingId: 'otro'` no aparece.
  - `el residente también puede listarlas` → 200.
- [ ] **Step 2: Ejecutar.** `npx vitest run tests/integration/towers.test.js` → FAIL (404 en la ruta).
- [ ] **Step 3: Implementar** repositorio (`listByBuilding(buildingId)` con `include: { floors: { orderBy: { order: 'asc' } } }`, `orderBy: { order: 'asc' }`; `findInBuilding(id, buildingId)`), servicio (`list(buildingId)` que reutiliza `calcularScore`, `deviceStatus` y `nivelDe` por grupo `towerId`), controlador, ruta y montaje en `app.js` junto a las demás.
- [ ] **Step 4: Ejecutar** el archivo nuevo y `npx vitest run` → verde.
- [ ] **Step 5: Commit** `feat(api): GET /towers y alcance por torre`.

### Task B3: Alertas con torre y piso

**Files:**
- Modify: `src/services/alerts.service.js`, `src/controllers/alerts.controller.js`, `src/validators/alerts.validators.js`, `src/utils/serializers.js`
- Test: `tests/integration/alerts.api.test.js`, `tests/integration/alerts.engine.test.js`, `tests/integration/realtime.test.js`

**Interfaces:**
- Consumes: `resolveTowerScope`, `towerQuerySchema`, `alertRepository.list({ …, scope })` (B2).
- Produces: `createOrUpdate` guarda `towerId: device.towerId ?? null, floorId: device.floorId ?? null` al crear la alerta. `serializeAlert` añade `tower_id` y `floor_id` en la base común (ambos roles), por lo que el evento `alert:new` ya los lleva. `alertsService.list({ buildingId, level, acknowledged, scope })`.

- [ ] **Step 1: Escribir los tests que fallan.**
  - engine: `copia towerId y floorId del sensor al crear la alerta` (una ingesta sobre el umbral de un device con torre y piso → `prisma.alert.findFirst()` con esos valores).
  - api: `GET /alerts?tower=<T1>` devuelve solo las de T1; `?tower=common` solo las de `towerId` null; `?tower=<torre de otro conjunto>` → 404; `?tower=no-es-uuid` → 404; sin parámetro → todas.
  - api: `el residente recibe tower_id y floor_id pero no value_triggered` → `body.data[0]` tiene `tower_id` y no tiene la propiedad `value_triggered`.
  - realtime: el payload de `alert:new` incluye `tower_id`.
- [ ] **Step 2: Ejecutar** los tres archivos → FAIL.
- [ ] **Step 3: Implementar.** En el controlador: `const { level, acknowledged, tower } = listAlertsQuerySchema.parse(req.query)` (schema con `.merge(towerQuerySchema)`), y `scope = await resolveTowerScope(req.user.buildingId, tower)`.
- [ ] **Step 4: Ejecutar** `npx vitest run` → verde.
- [ ] **Step 5: Commit** `feat(alerts): torre y piso en alertas y filtro ?tower=`.

### Task B4: Dashboards y sensores por torre

**Files:**
- Modify: `src/controllers/dashboard.controller.js`, `src/services/dashboard.service.js`, `src/routes/dashboard.routes.js` (sin cambio de permisos), `src/controllers/sensors.controller.js`, `src/services/sensors.service.js`, `src/utils/serializers.js` (`serializeDevice`)
- Test: `tests/integration/dashboard.test.js`, `dashboard.comfort.test.js`, `dashboard.consumption.test.js`, `sensors.test.js`

**Interfaces:**
- Consumes: B2.
- Produces: `dashboardService.general(buildingId, scope?)`, `structural(buildingId, scope?)`, `consumption(buildingId, scope?)`, `comfort(buildingId, role, scope?)`; `sensorsService.list(buildingId, scope?)`. `contexto()` pasa `scope` a `listByBuilding` y a `listActive`. `serializeDevice` añade `tower_id`, `floor_id`. Cada controlador parsea `towerQuerySchema` de `req.query` y resuelve el alcance.

- [ ] **Step 1: Escribir los tests que fallan:** para cada uno de general, structural, consumption, comfort y sensors, un `?tower=<T1>` que solo cuenta los devices/alertas de T1 (dos torres con datos distintos y números exactos); `?tower=common`; un 404 con torre ajena (basta uno por archivo); `GET /sensors` incluye `tower_id`/`floor_id`. En `dashboard.test.js`: `el puntaje del conjunto sin ?tower no cambia al haber torres` (mismo valor que la suma de penalizaciones de todas las alertas).
- [ ] **Step 2: Ejecutar** → FAIL.
- [ ] **Step 3: Implementar.**
- [ ] **Step 4: Ejecutar** `npx vitest run` → verde.
- [ ] **Step 5: Commit** `feat(dashboard,sensors): filtro ?tower= y torre/piso en sensores`.

### Task B5: Mantenimiento por torre

**Files:**
- Modify: `src/validators/maintenance.validators.js`, `src/controllers/maintenance.controller.js`, `src/services/maintenance.service.js`, `src/repositories/maintenance.repository.js`, `src/utils/serializers.js` (`serializeTask`)
- Test: `tests/integration/maintenance.test.js`

**Interfaces:**
- Consumes: B2.
- Produces: `createTaskSchema` acepta `tower_id: z.string().min(1).nullable().optional()`; `maintenanceService.create({ buildingId, description, dueDate, towerId })` valida con `resolveTowerScope` (`towerId` debe ser un uuid del conjunto; `null` o ausente = conjunto); `list({ buildingId, status, scope })`; `serializeTask` añade `tower_id`.

- [ ] **Step 1: Escribir los tests que fallan:** crear con `tower_id` de T1 → 201 y `tower_id` en la respuesta; con torre ajena → 404 y no se crea la fila; sin `tower_id` → `tower_id: null`; `GET /maintenance?tower=<T1>` y `?tower=common`.
- [ ] **Step 2: Ejecutar** → FAIL.
- [ ] **Step 3: Implementar.** `tower_id: 'common'` en el cuerpo no se acepta como torre: 404 (el cuerpo usa `null` para el conjunto).
- [ ] **Step 4: Ejecutar** `npx vitest run` → verde.
- [ ] **Step 5: Commit** `feat(maintenance): tareas por torre`.

### Task B6: OpenAPI y seed

**Files:**
- Modify: `src/docs/openapi.js`, `prisma/seed.js`
- Test: `tests/integration/docs.test.js`

**Interfaces:**
- Produces (seed, `BUILDING = 'torres-demo'`):
  - **Torre 1**: `order 1`, `modelKey 'building-v01'`, pisos `['Sótano','Planta baja','Piso 1','Piso 2','Piso 3']`. Sensores: `*-t1-sotano` → Sótano; `*-t1-cubierta` → Piso 3; `power-elev-t1` → Sótano; `co2-lobby-t1` → Planta baja.
  - **Torre 2**: `order 2`, `modelKey null`, pisos `['Sótano','Piso 1','Piso 2','Piso 3','Piso 4','Piso 5','Cubierta']`. Sensores: `*-t2-sotano` → Sótano; `*-t2-cubierta` → Cubierta; `power-elev-t2` → Sótano; `co2-lobby-t2` → Piso 1.
  - **Zonas comunes** (`towerId` null): `water-main`, `water-irrigation`, `power-common`, `co2-gym`, `co2-salon`, `co2-parking`.
  - `zone` legible: para sensores de torre, `"<piso> · <torre>"` (p. ej. `"Cubierta · Torre 2"`); comunes: `Cuarto de bombas`, `Subestación`, `Gimnasio`, `Salón social`, `Parqueadero sótano`. Se elimina el mapa `ZONES` de niveles IFC y su sobrescritura de nombres.
  - Tareas de mantenimiento: si no existen, la mitad con `towerId` de T1/T2 y el resto del conjunto; las tareas ya existentes no se tocan.
  - Torres por upsert `[buildingId, name]` y pisos por upsert `[towerId, name]`: idempotente.

- [ ] **Step 1: Escribir el test que falla** en `docs.test.js`: la especificación expone `paths['/towers'].get` y el parámetro `tower` en `/alerts`, `/sensors`, `/maintenance` y `/dashboard/general`.
- [ ] **Step 2: Ejecutar** → FAIL.
- [ ] **Step 3: Implementar** OpenAPI (esquemas `Tower`, `TowerFloor`, `TowersResponse`; campos `tower_id`/`floor_id`) y el seed.
- [ ] **Step 4: Verificar.** `npx vitest run` → verde. Con los contenedores levantados: `docker compose up -d --build --wait db api` y `docker compose exec -T api node prisma/seed.js` dos veces seguidas → exit 0 ambas. Con login de `admin@demo.co`, `GET /api/v1/towers` → 2 torres (7 pisos en Torre 2) y `common.sensors = 6`.
- [ ] **Step 5: Commit** `feat(seed,docs): torres en el seed y en OpenAPI`.

---

## Front (`d:\Personal\Gemelo-Digital-Front`)

### Task F1: `@gd/api` — esquemas y endpoints

**Files:**
- Create: `packages/api/src/schemas/towers.ts`
- Modify: `packages/api/src/schemas/sensors.ts`, `alerts.ts`, `maintenance.ts`, `packages/api/src/endpoints.ts`, `packages/api/src/index.ts`
- Test: `packages/api/src/endpoints.test.ts`, `packages/api/src/schemas/schemas.test.ts`

**Interfaces:**
- Produces: `type TowerScope = string | 'common' | null` (`null` = conjunto, no se envía el parámetro). `towerFloorSchema`, `towerSchema`, `towersResponseSchema` (campos del spec; `level: z.enum(['CRITICAL','WARNING','OK'])`; `common` nullable), tipos `Tower`, `TowerFloor`, `TowersResponse`.
- Produces: `tower_id: z.string().nullish()` y `floor_id: z.string().nullish()` en `sensorSchema` y `alertResidenteSchema`; `tower_id` en `maintenanceTaskSchema` (nullish para tolerar un backend viejo).
- Produces: `endpoints.towers.list(signal?)`; parámetro final `tower?: TowerScope` en `dashboard.general|structural|consumption|comfortAdmin|comfortResidente`, `sensors.list`, `alerts.listAdmin|listResidente(filters, signal, tower?)` y `maintenance.list(status, signal, tower?)`; `maintenance.create({ description, due_date, tower_id })` envía `tower_id` solo si no es `undefined`.

- [ ] **Step 1: Escribir los tests que fallan:** `towers.list` pide `/towers` y parsea; `dashboard.general(undefined, 'abc')` pide `/dashboard/general?tower=abc`; `tower: null` no añade parámetro; `'common'` → `?tower=common`; `alerts.listAdmin({ level: 'CRITICAL' }, undefined, 't1')` combina ambos parámetros; `maintenance.create` con `tower_id: null` envía `"tower_id": null` y sin la clave no la envía; el esquema de alerta acepta una alerta sin `tower_id` (backend viejo).
- [ ] **Step 2: Ejecutar** `pnpm --filter @gd/api test` → FAIL.
- [ ] **Step 3: Implementar.**
- [ ] **Step 4: Ejecutar** `pnpm --filter @gd/api test` y `pnpm typecheck` → verde.
- [ ] **Step 5: Commit** `feat(api): torres y parámetro tower`.

### Task F2: `@gd/domain` — niveles por piso

**Files:**
- Create: `packages/domain/src/floors.ts`, `packages/domain/src/floors.test.ts`
- Modify: `packages/domain/src/index.ts`

**Interfaces:**
- Produces: `type FloorLevel = 'CRITICAL' | 'WARNING' | 'OK'`; `floorLevels(floors: { floor_id: string }[], alerts: { floor_id?: string | null; level: AlertLevel; acknowledged: boolean }[]) → Map<string, FloorLevel>` (todos los pisos presentes; peor alerta activa no INFO); `floorAction(level: FloorLevel) → string` con los textos exactos `'Sin acción requerida.'`, `'Revisión técnica en 48–72 h.'`, `'Intervención inmediata.'`; `levelLabel(level: FloorLevel) → 'Óptimo'|'Advertencia'|'Crítico'`.

- [ ] **Step 1: Escribir los tests que fallan:** un piso sin alertas → `OK`; WARNING + CRITICAL en el mismo piso → `CRITICAL`; INFO → `OK`; alerta reconocida → ignorada; alerta con `floor_id` de otro piso o `null` → no afecta; los textos de `floorAction` y `levelLabel`.
- [ ] **Step 2: Ejecutar** `pnpm --filter @gd/domain test` → FAIL.
- [ ] **Step 3: Implementar.**
- [ ] **Step 4: Ejecutar** → verde.
- [ ] **Step 5: Commit** `feat(domain): nivel por piso`.

### Task F3: `@gd/query` — torre en hooks, claves y caché

**Files:**
- Modify: `packages/query/src/keys.ts`, `hooks.ts`, `maintenance.ts`, `alertCache.ts`, `mutations.ts`, `packages/query/src/index.ts`, `apps/web/src/features/realtime/RealtimeProvider.tsx`
- Test: `packages/query/src/alertCache.test.ts`, `hooks.test.tsx`, `dashboards.test.tsx`, `maintenance.test.tsx`

**Interfaces:**
- Consumes: F1.
- Produces: claves con la torre al final (`tower ?? 'all'`): `dashboard.general(tower)`, `structural(tower)`, `consumption(tower)`, `comfort(role, tower)`, `alerts.list(role, filters, tower)` = `['gd','alerts',role,filters,tower ?? 'all']`, `sensors.list(tower)` = `['gd','sensors',tower ?? 'all']`, `maintenance.list(status, tower)`; nuevas `towers.list()` = `['gd','towers']`. Los prefijos existentes (`['gd','alerts']`, `['gd','dashboard','general']`, `['gd','sensors']`, `['gd','maintenance']`) se mantienen para invalidar todas las torres a la vez: cada función de clave admite llamarse sin torre y devuelve el prefijo.
- Produces: hooks con un último parámetro `tower: TowerScope = null`: `useDashboardGeneral(tower)`, `useDashboardStructural(tower)`, `useDashboardConsumption(tower)`, `useComfort(role, tower)`, `useAlerts(role, filters, tower)`, `useSensors({ enabled, tower })`, `useMaintenance(status, tower)`; nuevo `useTowers()` con `refetchInterval: POLL_INTERVALS_MS.dashboardGeneral`. `useCreateTask` acepta `tower_id`.
- Produces: `matchesAlertTower(alert, tower: TowerScope | 'all') → boolean` en `alertCache.ts`; `applyAlertToCache` lee la torre del índice 4 de la clave y solo inserta si coincide.
- Las invalidaciones que hoy se hacen sobre `dashboard.general()` (en `mutations.ts` al reconocer y en `RealtimeProvider` con `alert:new`) incluyen también `towers.list()`.

- [ ] **Step 1: Escribir los tests que fallan:**
  - `alertCache.test.ts`: `no inserta una alerta de Torre 2 en la lista filtrada por Torre 1` (Review Focus 1); sí en `'all'`; con `common`, solo alertas con `tower_id` null.
  - `hooks.test.tsx`: `useAlerts('ADMIN', {}, 't1')` llama a `listAdmin` con `tower = 't1'` y usa la clave `['gd','alerts','ADMIN',{},'t1']`; `useTowers` pide `/towers`.
  - `mutations`: reconocer una alerta invalida `['gd','towers']`.
- [ ] **Step 2: Ejecutar** `pnpm --filter @gd/query test` → FAIL.
- [ ] **Step 3: Implementar.** Corregir los usos de las claves en `apps/web` que fallen con `pnpm typecheck` pasando `null` (sin cambiar todavía su comportamiento).
- [ ] **Step 4: Ejecutar** `pnpm typecheck` y `pnpm test` → verde.
- [ ] **Step 5: Commit** `feat(query): la torre forma parte de consultas y caché`.

### Task F4: Mocks MSW con torres

**Files:**
- Modify: `apps/web/src/mocks/seed.ts`, `db.ts`, `serialize.ts`, `handlers/index.ts`, `handlers/alerts.ts`, `handlers/dashboard.ts`, `handlers/sensors.ts`, `handlers/maintenance.ts`
- Create: `apps/web/src/mocks/handlers/towers.ts`, `apps/web/src/mocks/towerScope.ts`
- Test: `apps/web/src/mocks/handlers.test.ts`, `apps/web/src/mocks/maintenance.test.ts`

**Interfaces:**
- Consumes: F1 (esquemas).
- Produces: `db.towers: Tower[]` con las mismas torres, pisos y asignaciones que el seed del backend (B6), con ids fijos `'tower-1'`/`'tower-2'` y pisos `'tower-1-floor-0'`…; Torre 1 con `model_key: 'sample-1'`. Sensores y alertas del seed con `tower_id`/`floor_id`. Las tareas de `createTasks` se reparten como en B6.
- Produces: `resolveMockTowerScope(url: URL) → undefined | null | string | Response` en `towerScope.ts` (`Response` 404 con `errorResponse(404,'NOT_FOUND','Torre no encontrada')` si no existe); `GET */api/v1/towers` calcula `health_score` con la fórmula que ya usa el handler de `/dashboard/general` de los mocks (`100 - (25·critical + 10·warning + 2·info + 5·offline)`, mínimo 0), extraída a una función compartida `mockHealthScore(sensors, alerts)` en `handlers/dashboard.ts` y usada por ambos handlers.
- Escenarios del DevPanel: los existentes siguen funcionando; se añade el escenario `'sin-torres'` a `SCENARIOS` (`db.towers = []`, todos los sensores comunes) para probar el Review Focus 3.

- [ ] **Step 1: Escribir los tests que fallan:** `GET /towers` devuelve 2 torres, 7 pisos en Torre 2 y `common` con 6 sensores; `GET /alerts?tower=tower-1` solo devuelve alertas de T1; `?tower=nope` → 404; `GET /sensors?tower=common`; `POST /maintenance` con `tower_id: 'tower-2'` → la tarea guarda la torre; escenario `sin-torres` → `towers: []`.
- [ ] **Step 2: Ejecutar** `pnpm --filter web test src/mocks` → FAIL.
- [ ] **Step 3: Implementar.**
- [ ] **Step 4: Ejecutar** `pnpm --filter web test` → verde.
- [ ] **Step 5: Commit** `feat(mocks): torres en los datos simulados`.

### Task F5: Selección de torre y `TowerSelector`

**Files:**
- Create: `apps/web/src/features/towers/TowerProvider.tsx`, `TowerSelector.tsx`, `Towers.module.css`, `TowerSelector.test.tsx`, `TowerProvider.test.tsx`
- Modify: `apps/web/src/app/layout/AppShell.tsx`, `apps/web/src/app/layout/Sidebar.tsx`, `apps/web/src/app/layout/AppShell.module.css`

**Interfaces:**
- Consumes: `useTowers()` (F3), `levelLabel` (F2).
- Produces: `TowerProvider` (envuelve el `Outlet` del `AppShell`) y `useSelectedTower() → { scope: TowerScope; tower: Tower | null; towers: Tower[]; hasCommon: boolean; select(scope: TowerScope): void; nameOf(towerId: string | null | undefined): string }`. `nameOf(null)` = `'Zonas comunes'`. `scope` solo vale un id si existe en `useTowers()`; mientras `useTowers` carga se usa `null` (las páginas no consultan con una torre sin validar).
- Produces: `TowerSelector` con tarjetas `Conjunto`, una por torre y `Zonas comunes` (solo si `common` no es null), botones con `aria-pressed`, punto de color (`--status-critical` / `--status-warning` / `--status-ok`) y el texto `"{puntaje} · {Óptimo|Advertencia|Crítico}"`. Grilla como `.towers` del prototipo (`repeat(auto-fit, minmax(140px,1fr))`; en menos de 640px, una fila con desplazamiento horizontal).
- `AppShell` muestra `TowerSelector` encima del `Outlet`, salvo en `/reportes` o si `towers` está vacío. `Sidebar` conserva `?torre=` en los `NavLink`.

- [ ] **Step 1: Escribir los tests que fallan:**
  - `TowerSelector`: muestra `Conjunto`, `Torre 1`, `Torre 2` y `Zonas comunes`; al pulsar `Torre 2` la URL pasa a `?torre=tower-2` y queda `aria-pressed="true"`; `Torre 2` muestra `"… · Advertencia"` con el escenario que tenga una WARNING en T2.
  - `TowerProvider`: `?torre=no-existe` → `scope` null, la URL pierde el parámetro y aparece un `role="status"` con "La torre seleccionada ya no existe; se muestra el conjunto." (Review Focus 2); escenario `sin-torres` → no se renderiza el selector (Review Focus 3).
  - `Sidebar`: con `?torre=tower-1`, el enlace de Alertas apunta a `/alertas?torre=tower-1`.
  - En `/reportes` no hay selector.
- [ ] **Step 2: Ejecutar** `pnpm --filter web test src/features/towers src/app/layout` → FAIL.
- [ ] **Step 3: Implementar.**
- [ ] **Step 4: Ejecutar** → verde.
- [ ] **Step 5: Commit** `feat(towers): selector de torres del prototipo`.

### Task F6: Edificio SVG por pisos

**Files:**
- Create: `apps/web/src/features/towers/FloorBuilding.tsx`, `FloorBuilding.module.css`, `FloorBuilding.test.tsx`, `floorGeometry.ts`, `floorGeometry.test.ts`

**Interfaces:**
- Consumes: `floorLevels`, `floorAction`, `levelLabel` (F2).
- Produces: `floorGeometry(count: number) → { viewBox: string; floors: { y: number }[] }` usando las medidas de `bld()` del prototipo (`W=150, H=32, dx=64, dy=32, x0=60`, separación 2) y una altura de viewBox que crece con `count` (el prototipo usa `0 0 400 315` para 7 pisos; la base y la sombra quedan bajo el piso 0).
- Produces: `FloorBuilding({ tower: Tower; alerts: AlertResidente[]; unplacedSensors?: number; size?: 'full' | 'mini'; onSelectTower?: () => void })`. En `full`: un `g` por piso con `role="button"`, `tabIndex=0` y `aria-label="{piso}: {Óptimo|Advertencia|Crítico}"`; Enter o Espacio (o clic) abre el detalle (`<div aria-live="polite">`) con `"{torre} · {piso}"`, una pill de nivel, los mensajes de las alertas activas no INFO del piso (o `"Sensores dentro de parámetros normales."`) y `floorAction(level)`. Texto inicial: `"Toque un piso para ver su estado. El color indica el nivel de alerta."`. Si `unplacedSensors > 0`: `"{n} sensores sin piso asignado"`. En `mini`: sin interacción por piso; todo el SVG es un botón `aria-label="Ver {torre}"` que llama a `onSelectTower`. Colores: tokens de estado con los tres tonos del prototipo (`shade` ×0,9 frente, ×0,66 lateral, ×1,15 techo), calculados en `floorGeometry.ts` sobre los hex de los tokens.

- [ ] **Step 1: Escribir los tests que fallan:** `floorGeometry(1)` y `floorGeometry(12)` devuelven 1 y 12 pisos con `y` decreciente y dentro del viewBox (Review Focus 4); `FloorBuilding` con Torre 2 de 7 pisos y una CRITICAL en `Sótano` → el botón `"Sótano: Crítico"`; con Enter muestra `"Intervención inmediata."` y el mensaje de la alerta; un piso sin alertas muestra `"Sin acción requerida."`; `unplacedSensors=2` → `"2 sensores sin piso asignado"`; en `mini`, el clic llama a `onSelectTower`.
- [ ] **Step 2: Ejecutar** → FAIL.
- [ ] **Step 3: Implementar.**
- [ ] **Step 4: Ejecutar** → verde, y `pnpm lint`.
- [ ] **Step 5: Commit** `feat(towers): edificio SVG por pisos`.

### Task F7: Resumen por torre

**Files:**
- Modify: `apps/web/src/features/home/HomePage.tsx`, `Home.module.css`, `HealthScoreCard.tsx` (si necesita recibir datos de torre), `AlertKpis.tsx`
- Test: `apps/web/src/features/home/HomePage.test.tsx`

**Interfaces:**
- Consumes: `useSelectedTower` (F5), `FloorBuilding` (F6), hooks con torre (F3).
- Produces: `HomePage` con grilla de dos columnas (`.grid` del prototipo: `1fr 1.2fr`, una columna por debajo de 820px). Izquierda: puntaje (`useDashboardGeneral(scope)`) y alertas activas de la selección (`useAlerts(role, { acknowledged: false }, scope)`). Derecha: `Conjunto` → `FloorBuilding size="mini"` por torre (el clic llama a `select(tower.tower_id)`); torre → `FloorBuilding size="full"`, con `unplacedSensors` = sensores de esa torre con `floor_id` null (solo ADMIN, que puede listar sensores; el residente no lo ve); `Zonas comunes` → la lista de zonas de los sensores comunes (ADMIN) o un texto `"Zonas comunes del conjunto"` (residente). Título: `"Estado general · {Conjunto|nombre de la torre|Zonas comunes}"`.

- [ ] **Step 1: Escribir los tests que fallan:** en `Conjunto` hay dos botones `"Ver Torre 1"`/`"Ver Torre 2"`, y al pulsar uno la URL cambia a `?torre=`; con `?torre=tower-2`, el título es `"Estado general · Torre 2"` y se ven 7 pisos; el residente ve el edificio sin el aviso de sensores sin piso; los tests actuales de `HomePage` siguen pasando.
- [ ] **Step 2: Ejecutar** → FAIL.
- [ ] **Step 3: Implementar.**
- [ ] **Step 4: Ejecutar** `pnpm --filter web test src/features/home` → verde.
- [ ] **Step 5: Commit** `feat(home): resumen por torre con el edificio por pisos`.

### Task F8: Gemelo 3D por torre

**Files:**
- Modify: `apps/web/src/features/twin3d/twinEnvironment.tsx`, `useTwinScene.ts`, `Twin3DPage.tsx`, `Twin3D.module.css`, `apps/web/src/vite-env.d.ts`, `apps/web/.env.api` (solo quitar las tres líneas `VITE_TWIN_*`, sin tocar las demás)
- Rename: `apps/web/public/models/twin-mapping.json` → `twin-mapping.sample-1.json`
- Modify: `apps/web/public/models/twin-mapping.building-v01.json` (solo las entradas de Torre 1: `*-t1-*`, `power-elev-t1`, `co2-lobby-t1`)
- Test: `Twin3DPage.test.tsx`, `twinEnvironment.test.ts`, `assets.test.ts`

**Interfaces:**
- Consumes: `useSelectedTower` (F5), `FloorBuilding` (F6), `useSensors({ tower })` (F3).
- Produces: `TwinEnvironment` sustituye `modelSource`/`mappingSource` por `sourcesFor(modelKey: string) → { modelSource: ModelSource; mappingSource: MappingSource }` (URLs `/models/{key}.ifc` y `/models/twin-mapping.{key}.json`, `version = key`). `useTwinScene(containerRef, enabled, modelKey: string | null)`: no carga nada con `null` y vuelve a cargar al cambiar `modelKey`. Se eliminan `VITE_TWIN_MODEL_URL`, `VITE_TWIN_MODEL_VERSION` y `VITE_TWIN_MAPPING_URL`.
- `Twin3DPage`: torre con `model_key` → visor actual (con `sensorRefs` solo de esa torre); torre sin modelo → `FloorBuilding size="full"` + `TwinSensorList` y `SensorDetailPanel` con los sensores de esa torre; `Conjunto` → miniaturas para elegir; `Zonas comunes` → `TwinSensorList` de sensores comunes.

- [ ] **Step 1: Escribir los tests que fallan:** `sourcesFor('building-v01')` usa las URLs indicadas; con `?torre=tower-1` (mock `sample-1`) la página monta el visor (motor falso de los tests existentes) y solo localiza sensores de T1; con `?torre=tower-2` no se crea el motor y aparecen el botón `"Sótano: …"` y la lista de sensores; en `Conjunto` aparecen `"Ver Torre 1"` y `"Ver Torre 2"`; `assets.test.ts` comprueba que cada `model_key` de los mocks tiene su `.ifc` y su mapeo en `public/models`, y que `twin-mapping.building-v01.json` solo contiene sensores de Torre 1.
- [ ] **Step 2: Ejecutar** `pnpm --filter web test src/features/twin3d` → FAIL.
- [ ] **Step 3: Implementar.**
- [ ] **Step 4: Ejecutar** → verde, y `pnpm --filter web build` (el chunk de entrada sigue por debajo de 500 kB).
- [ ] **Step 5: Commit** `feat(twin3d): IFC por torre con el edificio SVG de reserva`.

### Task F9: Resto de pantallas, banner y toasts

**Files:**
- Modify: `apps/web/src/features/alerts/AlertsPage.tsx`, `AlertList.tsx`; `features/consumption/ConsumptionPage.tsx`; `features/comfort/ComfortPage.tsx`; `features/structural/StructuralPage.tsx`; `features/sensors/SensorsPage.tsx`, `useSensorStatuses.ts`; `features/maintenance/MaintenancePage.tsx`, `TaskList.tsx`, `CreateTaskDialog.tsx`; `features/home/CriticalBanner.tsx`; `features/realtime/alertToast.ts`
- Test: los `*.test.tsx` de esas features

**Interfaces:**
- Consumes: `useSelectedTower` (F5), hooks con torre (F3).
- Cada página pasa `scope` a sus hooks. Con `scope === null`, cada alerta y cada tarea muestra un rótulo `nameOf(tower_id)`. `CreateTaskDialog` añade el campo `<select>` "Torre" (`Conjunto / zonas comunes` + torres), con valor inicial igual a la torre elegida (`common` y `null` → `Conjunto / zonas comunes`, enviado como `tower_id: null`). `CriticalBanner` y el toast de `alert:new` siguen consultando todo el conjunto, y su título pasa a `"Notificación push · {nameOf(tower_id)} · Crítico"` (banner) y `"{nameOf(tower_id)} · {mensaje}"` (toast).

- [ ] **Step 1: Escribir los tests que fallan:** en `AlertsPage` con `?torre=tower-1` solo hay alertas de T1, y en `Conjunto` cada alerta muestra su rótulo; en `MaintenancePage`, crear una tarea con la torre `Torre 2` la deja con `tower_id: 'tower-2'` en el mock; el banner con una CRITICAL de T2 dice `"Notificación push · Torre 2 · Crítico"` aunque la torre elegida sea T1; en Consumos, Confort, Estructural y Sensores, con `?torre=tower-2` solo aparecen datos de T2 (un test por página).
- [ ] **Step 2: Ejecutar** → FAIL.
- [ ] **Step 3: Implementar.**
- [ ] **Step 4: Ejecutar** `pnpm lint`, `pnpm typecheck` y `pnpm test` → verde.
- [ ] **Step 5: Commit** `feat: filtrado por torre en todas las secciones`.

### Task F10: Contrato contra el backend real y verificación final

**Files:**
- Modify: `apps/web/contract/contract.test.ts`

**Interfaces:**
- Consumes: B1–B6, F1.

- [ ] **Step 1: Escribir los tests del contrato:** `GET /towers` valida con `towersResponseSchema`; `GET /alerts?tower=<primera torre>` y `GET /sensors?tower=common` validan y cada elemento tiene el `tower_id` esperado; `?tower=00000000-0000-0000-0000-000000000000` → 404.
- [ ] **Step 2: Ejecutar** el contrato contra la API del contenedor (con el seed de B6), con el comando y las variables que ya documenta `apps/web/contract` → verde.
- [ ] **Step 3: Verificación final:** front `pnpm lint && pnpm typecheck && pnpm test` → exit 0; backend `npx vitest run` (db-test) → verde; `pnpm --filter web dev` con `.env.api` contra la API → login como admin, el selector muestra Conjunto / Torre 1 / Torre 2 / Zonas comunes, Torre 1 abre el IFC `building-v01` y Torre 2 el edificio SVG de 7 pisos.
- [ ] **Step 4: Commit** `test(contract): torres contra el backend real`.
