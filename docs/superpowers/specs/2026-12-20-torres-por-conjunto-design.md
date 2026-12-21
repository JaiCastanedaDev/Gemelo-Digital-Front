# Torres dentro del conjunto

Fecha: 2026-12-20. Afecta a dos repos: este front (`Gemelo-Digital-Front`) y
el backend (`Gemelo-Digital-Back`).

## Intención y por qué

El prototipo "Gemelo Digital 3D · Prototipo 1"
([referencia](./2026-11-20-prototype-reference.html)) modela un **conjunto
residencial con varias torres**: arriba hay un selector con una tarjeta por
torre (nombre, punto de color y "puntaje · nivel"), y toda la pantalla
(resumen, gemelo, consumos, alertas, mantenimiento) muestra la torre elegida.

La app real modela hoy un único "edificio". El usuario pidió que la app sea
fiel al prototipo y, en concreto, que un conjunto pueda tener más de una
torre. Es un MVP que no ha salido, así que se puede cambiar la base de datos
siempre que el cambio tenga sentido y funcione.

Estado actual relevante:

- No hay tabla de edificios: `buildingId` es un texto suelto en `User`,
  `Device`, `AlertRule`, `Alert` y `MaintenanceTask`. El JWT lo lleva, todo se
  filtra por él y las salas del socket son `building:{id}:{rol}`.
- El seed ya tiene dos torres, pero solo en texto: en los ids
  (`acc-t1-sotano`, `power-elev-t2`, `co2-lobby-t1`) y en nombres de zona.
  Hay sensores que no son de ninguna torre (`water-main`, `power-common`,
  `co2-gym`, …).
- El único modelo IFC (`building-v01`) tiene metidos sensores de ambas torres
  en pisos que no les corresponden (p. ej. `acc-t2-sotano` en "Planta baja").

## Decisiones del usuario

- **Las torres viven dentro del conjunto** (enfoque A). El conjunto es el
  `buildingId` actual. Las torres son una entidad nueva dentro de él. Login,
  token, permisos y salas del socket no cambian.
- **Gemelo por torre: IFC opcional, con el edificio SVG del prototipo de
  reserva.** Cada torre puede tener su propio modelo IFC y su mapeo. Si no lo
  tiene, se muestra el edificio por pisos del prototipo, generado a partir de
  los pisos de esa torre.
- Se permite cambiar la base de datos si el cambio tiene sentido.

## Enfoques considerados

| Enfoque | Qué es | Por qué sí / no |
|---|---|---|
| **A. Torres dentro del conjunto (elegido)** | Tabla `Tower` dentro del `buildingId`, con `towerId` en sensores, alertas y tareas; `?tower=` en los endpoints | Modela las torres de verdad, admite zonas comunes y no toca la autenticación |
| B. Cada torre como `buildingId` propio | Usuario con acceso a varios edificios | Obliga a cambiar el token, los permisos, el socket y el login, y pierde las zonas comunes. Descartado |
| C. Solo front, sacando la torre del texto de zona | Sin cambios en el backend | Es frágil, y alertas y tareas no tienen zona. Descartado |

Para el gemelo: (1) **IFC opcional + SVG de reserva (elegido)**, (2) solo SVG
para todas (descarta el visor real ya construido), (3) un IFC para todo el
conjunto filtrado por torre (los pisos no tendrían sentido).

## Goals

1. **Modelo de datos**: torres y pisos por torre; cada sensor sabe su torre y
   su piso; alertas y tareas saben su torre.
2. **Zonas comunes**: lo que no pertenece a ninguna torre (`towerId` nulo)
   se sigue viendo, sin forzarlo dentro de una torre.
3. **API**: un endpoint con las torres del conjunto y su estado, y un filtro
   `?tower=` en dashboards, alertas, sensores y mantenimiento.
4. **Selector de torres** fiel al prototipo (`.towers` / `.tw`), visible en la
   app, con la torre elegida en la URL.
5. **Edificio SVG por pisos** (`bld()` del prototipo): pisos coloreados por su
   peor alerta activa y un detalle al tocar un piso. Va en Resumen y como
   reserva del gemelo 3D.
6. **Gemelo 3D por torre**: el IFC de la torre si tiene uno; si no, el SVG.
7. **Seed y mocks** con torres reales: el backend y el MSW del front.

## Non-goals

- Las demás diferencias con el prototipo: navegación por pestañas en lugar
  del menú lateral, botones "Atender ahora/Marcar atendida" en la lista,
  tarjetas de CO₂ sótano e inclinación, cambio de rol en pantalla, vista
  celular. Se diseñan aparte, después de esto.
- Reportes PDF por torre: el reporte sigue siendo del conjunto.
- Pantallas para crear o editar torres. Se definen por seed o por base de
  datos en este MVP.
- Restringir a un residente a "su" torre. Todo usuario ve todas las torres de
  su conjunto, igual que en el prototipo.
- Varios conjuntos por usuario.

## Anti-goals (falla aunque "funcione")

- Contar dos veces: el puntaje del conjunto debe seguir siendo el de hoy
  (todas las alertas y sensores del `buildingId`), no la suma de torres.
- Que un conjunto **sin torres** deje de funcionar. En ese caso el selector
  no aparece y todo se comporta como hoy.
- Exponer torres, sensores o alertas de otro conjunto por medio de `?tower=`.
- Romper el visor IFC existente o su mapeo para la torre que sí tiene modelo.
- Mezclar otro sistema de estilos: se sigue con CSS Modules + `tokens.css`.

## Diseño

### 1. Base de datos (backend, Prisma)

Migración nueva y aditiva (columnas nulas; los datos existentes quedan como
zonas comunes hasta que el seed los asigne):

```prisma
model Tower {
  id         String       @id @default(uuid())
  buildingId String
  name       String
  order      Int          // orden en el selector
  modelKey   String?      // p. ej. "building-v01"; null = sin IFC → SVG
  floors     TowerFloor[]
  createdAt  DateTime     @default(now())

  @@unique([buildingId, name])
  @@index([buildingId, order])
  @@map("towers")
}

model TowerFloor {
  id      String @id @default(uuid())
  towerId String
  tower   Tower  @relation(fields: [towerId], references: [id], onDelete: Cascade)
  name    String // "Sótano", "Piso 1", "Cubierta"
  order   Int    // 0 = el más bajo; sube hacia la cubierta

  @@unique([towerId, order])
  @@unique([towerId, name])
  @@map("tower_floors")
}
```

- `Device`: `towerId String?` y `floorId String?`, con relaciones e índice
  `[buildingId, towerId]`. **Invariante:** si hay `floorId`, el piso pertenece
  a `towerId`, y la torre pertenece al mismo `buildingId`. Se valida donde se
  escriben (seed; no hay CRUD de sensores).
- `Alert`: `towerId String?` y `floorId String?`, **copiados del sensor al
  crear la alerta** (en `alerts.service`). Así el filtro es un índice directo,
  el evento del socket ya los lleva y la alerta histórica conserva dónde
  ocurrió aunque el sensor se mueva. Índice `[buildingId, towerId, acknowledged]`.
- `MaintenanceTask`: `towerId String?` (null = conjunto o zonas comunes).
- El campo `Device.zone` se mantiene como texto legible. Con torre y piso ya
  no hace falta codificar la torre en el texto.

### 2. API (backend)

**Nuevo** `GET /api/v1/towers` (ADMIN y RESIDENTE):

```json
{
  "building_id": "torres-demo",
  "towers": [
    {
      "tower_id": "uuid", "name": "Torre 1", "order": 1,
      "model_key": "building-v01",
      "floors": [{ "floor_id": "uuid", "name": "Sótano", "order": 0 }],
      "health_score": 91, "level": "WARNING",
      "alerts_summary": { "CRITICAL": 0, "WARNING": 1, "INFO": 0, "total": 1 }
    }
  ],
  "common": { "health_score": 100, "level": "OK", "alerts_summary": { } , "sensors": 7 }
}
```

- `health_score`: la misma `calcularScore` de hoy, sobre las alertas activas
  y los sensores offline **de esa torre**.
- `level`: `CRITICAL` si hay alguna crítica activa, si no `WARNING` si hay
  alguna advertencia, si no `OK` (las INFO no cambian el nivel, como en
  `st()` del prototipo).
- `common`: el mismo cálculo para `towerId = null`. Se omite si no hay
  sensores comunes.
- Torres ordenadas por `order`; pisos por `order`.

**Filtro `?tower=`** en `GET /dashboard/general|structural|consumption|comfort`,
`GET /alerts`, `GET /sensors` y `GET /maintenance`:

- Sin parámetro: todo el conjunto, **exactamente como hoy**.
- `tower=<uuid>`: solo esa torre.
- `tower=common`: solo zonas comunes (`towerId` nulo).
- Una torre que no existe o que es de otro conjunto devuelve **404**, con el
  mismo cuerpo de error que el resto de la API. Se valida con zod en los
  validators, y en el servicio se comprueba que pertenece al `buildingId` del
  token.

**Payloads ampliados** (campos nuevos, todos `null` si no aplica):

- Sensor (`serializeDevice`): `tower_id`, `floor_id`.
- Alerta (`serializeAlert`, ambos roles, también en `alert:new` del socket):
  `tower_id`, `floor_id`. El piso no es dato sensible; el residente lo
  necesita para colorear el edificio.
- Tarea: `tower_id`. `POST /maintenance` acepta `tower_id` opcional (validado
  contra el conjunto).
- Actualizar `src/docs/openapi.js`.

### 3. Front: datos (`@gd/api`, `@gd/query`, `@gd/domain`)

- `@gd/api`: `towersResponseSchema`, `endpoints.towers.list()`, parámetro
  opcional `tower` en los endpoints de arriba, campos nuevos en los esquemas
  (opcionales/nulables, para tolerar un backend viejo durante el desarrollo).
- `@gd/query`: `useTowers()`; **la torre forma parte de las query keys** de
  dashboards, alertas, sensores y mantenimiento (`['gd','alerts',role,filters,tower]`).
  Las invalidaciones por prefijo (`['gd','alerts']`) siguen funcionando.
  El caché que hoy inserta `alert:new` en las listas debe respetar la torre
  de cada lista (no meter una alerta de Torre 2 en la lista filtrada por
  Torre 1).
- `@gd/domain`: función pura `floorLevels(floors, alerts)` → nivel por piso
  (peor alerta activa no INFO; sin alertas = OK), equivalente a `fs()` del
  prototipo, con tests.

### 4. Front: selección de torre

- Estado en la URL: `?torre=<tower_id|common>`; sin parámetro = "Conjunto".
  Un `TowerProvider` la lee y la expone (`useSelectedTower()`). Los enlaces
  de navegación del menú **conservan** el parámetro al cambiar de sección.
- Si la torre de la URL no existe en `useTowers()`, se vuelve a "Conjunto"
  con un aviso discreto (no una pantalla de error).
- Si el conjunto no tiene torres, no se muestra selector y no se manda
  `tower`.

### 5. Front: componentes

- **`TowerSelector`** (fiel a `.towers`/`.tw`): una grilla con la tarjeta
  "Conjunto" (puntaje general y sensores comunes), una tarjeta por torre y,
  si hay sensores comunes, una tarjeta "Zonas comunes". Cada tarjeta muestra
  nombre, punto de color, "puntaje · Óptimo/Advertencia/Crítico" y
  `aria-pressed`. Va debajo del encabezado en todas las secciones **menos
  Reportes**. En móvil se desplaza en horizontal.
- **`FloorBuilding`** (el `bld()` del prototipo en React/SVG): pisos
  isométricos apilados según `order`, color por `floorLevels`, ventanas,
  etiqueta del piso, `role="button"`, `tabIndex=0`, Enter/Espacio, y
  `aria-label="Piso: nivel"`. Debajo hay un panel de detalle ("Toque un piso
  para ver su estado…"), con las alertas activas del piso y la acción sugerida
  (`Sin acción requerida.` / `Revisión técnica en 48–72 h.` / `Intervención
  inmediata.`). La altura se adapta a la cantidad de pisos. Sensores de la
  torre sin piso: una nota "N sensores sin piso asignado".
- **Resumen (`HomePage`)**: grilla de dos columnas como en el prototipo.
  A la izquierda, puntaje y alertas de la selección; a la derecha, el
  `FloorBuilding` de la torre elegida. En "Conjunto" se muestran los edificios
  de todas las torres en miniatura, y al tocar uno se selecciona esa torre.
  En "Zonas comunes" no hay edificio, sino la lista de zonas.
- **Gemelo 3D (`Twin3DPage`)**:
  - torre con `model_key` → el visor IFC actual, cargando
    `/models/{model_key}.ifc` y `/models/twin-mapping.{model_key}.json` (el
    origen del modelo deja de ser fijo y pasa a depender de la torre);
  - torre sin modelo → `FloorBuilding` grande, con la lista de sensores al
    lado (se reutilizan `TwinSensorList`/`SensorDetailPanel`);
  - "Conjunto" → miniaturas de las torres para elegir una;
  - "Zonas comunes" → la lista de sensores comunes.
  El mapeo IFC solo considera los sensores de esa torre.
- **Alertas, Consumos, Confort, Estructural, Sensores, Mantenimiento**:
  pasan la torre a sus consultas. En las tarjetas de alertas y tareas se
  muestra el nombre de la torre (o "Zonas comunes") cuando la vista es
  "Conjunto". El diálogo de nueva tarea tiene un selector de torre que por
  defecto es la torre elegida.
- **Banner crítico y toasts**: siguen siendo de **todo el conjunto** (como el
  `.push` del prototipo, que avisa de cualquier torre) e incluyen el nombre
  de la torre: "Notificación push · Torre 2 · Crítico".

### 6. Seed (backend) y mocks (front)

- Seed `torres-demo`:
  - **Torre 1**: `modelKey = "building-v01"`, con pisos = los niveles del IFC
    que se usen (Sótano, Planta baja, Piso 1–3, etc., según los niveles reales
    del modelo). Sensores `*-t1-*`, `power-elev-t1` y `co2-lobby-t1`.
  - **Torre 2**: sin modelo. Pisos Sótano, Piso 1…Piso 5 y Cubierta (7, como
    en el prototipo). Sensores `*-t2-*`, `power-elev-t2` y `co2-lobby-t2`.
  - **Zonas comunes** (`towerId` nulo): `water-main`, `water-irrigation`,
    `power-common`, `co2-gym`, `co2-salon` y `co2-parking`.
  - El texto de las zonas vuelve a ser legible y coherente con el piso.
  - Tareas de mantenimiento repartidas entre torres y conjunto.
  - Sigue siendo idempotente (upsert por `[buildingId, name]`).
- `twin-mapping.building-v01.json`: solo los sensores de Torre 1, en los
  niveles correctos.
- MSW (`apps/web/src/mocks`): fixtures con las mismas torres y pisos;
  `/towers`; handlers que respetan `?tower=` y validan la torre igual que el
  backend (404).

### 7. Pruebas

- Backend (vitest + Postgres de pruebas): `/towers` (puntaje y nivel por
  torre, common, orden); filtro `?tower=` en cada endpoint, `common`, 404 de
  torre ajena; la alerta copia `towerId`/`floorId` del sensor; `POST
  /maintenance` con torre ajena → error; conjunto sin torres igual que hoy.
- Front: `floorLevels`; `TowerSelector` (aria-pressed, URL, conserva el
  parámetro al navegar); `FloorBuilding` (colores, teclado, detalle); query
  keys con torre; inserción de `alert:new` respetando la torre; `Twin3DPage`
  elige IFC o SVG; contrato contra el backend real actualizado.
- `pnpm lint`, `pnpm typecheck` y `pnpm test` en el front; `npx vitest run`
  en el backend.

## Restricciones

- Backend: Express + Prisma 5.22 + zod; capas routes → controllers →
  services → repositories; migraciones con `prisma migrate`.
- Front: CSS Modules + `tokens.css`, ECharts para gráficas, MSW para el
  desarrollo sin backend.
- Los tests del backend **solo** contra `db-test` (5433). Nunca contra la base
  nativa `gemelo` en 5432.
- Los modelos IFC son activos estáticos del mismo origen (`/models/…`): la
  CSP no cambia.

## Decisiones tomadas por mí (corregibles)

- `towerId`/`floorId` **copiados** en `Alert` en vez de filtrar con un join
  al sensor.
- `?tower=common` para las zonas comunes, y la tarjeta "Zonas comunes" en el
  selector solo si hay sensores comunes.
- Vista por defecto: "Conjunto". La selección vive en la URL, no se guarda
  por usuario.
- El banner y los toasts siguen siendo de todo el conjunto.
- El selector no aparece en Reportes.
- Seed con 2 torres (las que ya existen en los datos), no 3 como el
  prototipo. Añadir una tercera es solo un cambio del seed.
- Torre inexistente o ajena → 404.

## Qué queda a quien implemente

- Los nombres exactos de los niveles de `building-v01` para los pisos de
  Torre 1 (se leen del modelo o del mapeo actual).
- La proporción exacta del SVG cuando una torre tiene muchos o pocos pisos.
- Dónde vive `TowerProvider` (`app/` frente a `features/towers/`), siguiendo
  las convenciones existentes.
- Cómo se divide el trabajo en commits y el orden backend → front.
