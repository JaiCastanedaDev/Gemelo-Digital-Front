# Plan 4 — Gemelo 3D

> **For agentic workers:** REQUIRED SUB-SKILL: Use superpowers:subagent-driven-development (recommended) or superpowers:executing-plans to implement this plan task-by-task. Steps use checkbox (`- [ ]`) syntax for tracking.

**Goal:** Que el administrador vea el conjunto en 3D con cada sensor coloreado por su estado (Crítico, Advertencia, Informativo, Normal, Sin datos), pueda aislar un piso, filtrar por categoría, hacer clic en un sensor para abrir su panel de detalle y llegar desde "Ver en 3D" con la cámara enfocada en ese sensor.

**Architecture:** El visor vive solo en una ruta `/gemelo` cargada de forma diferida (`React.lazy`). Un motor (`createTwinEngine`, sobre `@thatopen/components` + Three.js + web-ifc) queda detrás de la interfaz `TwinEngine`: la UI (React) nunca toca Three.js y se prueba con un motor falso en jsdom; el motor real se prueba en Chromium con Playwright. El IFC de ejemplo (`sample-1`) y su mapa `twin-mapping.json` los genera un script determinista y se versionan; un test vigila que sigan alineados con los 22 sensores del seed. El worker de fragments y el WASM de web-ifc se sirven desde el propio sitio (`/3d/`), nunca desde unpkg. El estado de cada sensor sale de `useSensorStatuses` (Plan 3), así que se recolorea solo cuando llegan alertas por socket o por polling.

**Tech Stack:** Lo de los Planes 1–3 + `three@^0.186`, `@thatopen/components@~3.4.8`, `@thatopen/fragments@~3.4.7`, `web-ifc@0.0.77` (versión exacta), `camera-controls@^3.1`, `zod` (ya usado por `@gd/api`).

**Spec:** `docs/superpowers/specs/2026-10-02-gemelo-digital-front-design.md` (§5.3, §8.1, §10.4, §11, §12, riesgos de §14)

**Punto de partida:** `main` en `ea10a5c` (Planes 1–3 completos). Interfaces existentes que este plan usa tal cual:
- `useSensorStatuses()` → `{ sensors, alerts, alertsState, statuses: Map<string, SensorStatus>, now, retryAlerts }`; `SensorStatusBadge`, `AlertsNotice` (`features/sensors/StatusParts.tsx`). Con alertas sin cargar, `statuses` solo trae los OFFLINE: el resto es "desconocido" y **nunca** se pinta como Normal (R11 del Plan 3).
- `SensorDetailPanel({ sensorId, range, onRangeChange, onClose })` y `useSensorSelection()` → `{ view: { sensorId?, range }, select, close, setRange }` (`?sensor=`/`?rango=`); `withSensorView`.
- `STATUS_META` (`ui/statusMeta.ts`), `Button`, `useNow`, `useSession`, `RequireRole`, `routes.tsx` (hoy `gemelo` es un `PendingSection`), `test/renderApp.tsx` (`createTestServices`, `loginAs`, `renderApp`, `renderInApp`), `CATEGORY_OPTIONS`/`categoryLabel` (`features/alerts/alertCopy.ts`), `emitMockAlert` (`mocks/emit.ts`), `db`/`resetDb`/escenarios `sano|critico|caido|vacio`.
- Enlaces existentes a `/gemelo?sensor=<id>`: `SensorDetailPanel` y `AlertDetailPanel` ("Ver en 3D"); ítem "Gemelo 3D" del menú (solo ADMIN).
- `RealtimeProvider.handleAlert` ya invalida `sensors.list` y `dashboard.general` (el 3D se recolorea sin más cableado).

**Hallazgos de la investigación previa (verificados con una prueba real en Chromium; condicionan el diseño):**
1. `web-ifc@0.0.78` **no funciona** con `@thatopen/fragments@3.4.7` (`StreamMeshes called with 4 arguments, expected 3`). Con `0.0.77` carga el IFC de ejemplo en ~0,4 s. Se fija **exacta** en `0.0.77` y un test lo vigila.
2. `FragmentsManager.getWorker()` y `IfcLoader.setup({ autoSetWasm: true })` descargan el worker y el WASM **desde unpkg en ejecución**. Eso rompe el uso sin internet y el CSP del Plan 5. Aquí se sirven locales (`/3d/fragments-worker.mjs`, `/3d/web-ifc.wasm`) copiados desde `node_modules` por un script, y `autoSetWasm: false`.
3. Los paquetes restringen `exports`, así que el worker y el WASM no se pueden importar con `?url`: hay que copiarlos (Task 1).
4. API que se usa (todas verificadas): `IfcLoader.load(bytes, true, name, { processData: { progressCallback } })` (progreso 0–1), `model.getLocalIdsByGuids`, `getGuidsByLocalIds`, `getItemsOfCategories([/IFCBUILDINGSTOREY/])`, `getItemsData(ids, { attributesDefault: true })`, `getItemsChildren([storeyId])`, `getItemsIdsWithGeometry()`, `getBoxes(ids)`, `setVisible(ids | undefined, bool)`, `FragmentsManager.highlight(material, { [modelId]: Set })`, `resetHighlight()`, `raycast({ camera, mouse, dom })` con `mouse` en **coordenadas de cliente (viewport)**, y `core.update(true)`.
5. web-ifc **no genera geometría para `IfcSpace`**: los espacios no se ven ni se pueden colorear. Por eso cada sensor se mapea a **su propio elemento** (un "nodo" `IfcBuildingElementProxy`), y `ifc_space` queda soportado en el formato pero sin efecto visual (YAGNI, ver Notas).
6. La compilación de producción del stack 3D funciona: ~6,0 MB (1,09 MB gzip) en el chunk diferido + un worker de ~3,3 MB. Es pesado pero queda fuera del arranque; el Plan 5 lo vigila.
7. `SimpleRenderer` ya observa el tamaño del contenedor (no hace falta código de *resize*). El overlay con el logo de That Open Company viene activado por defecto; se deja así (ver Notas).

## Global Constraints

- Todo lo de los Planes 1–3 sigue vigente: UI en español (Colombia); nunca "diagnóstico", "predicción" ni "riesgo de colapso"; fechas en `America/Bogota`; TypeScript `strict` + `noUncheckedIndexedAccess`; prohibido `any` explícito y `dangerouslySetInnerHTML`; `packages/*` no usa globales del navegador (el visor vive solo en `apps/web`).
- **Solo ADMIN**: `/gemelo` sigue bajo `RequireRole ADMIN`. El RESIDENTE no ve el 3D, no descarga el modelo ni el mapa (ni una petición a `/models/*` o `/3d/*`).
- Three.js, `@thatopen/*` y web-ifc entran **solo** en el chunk diferido de `/gemelo`: el chunk inicial `index` no puede crecer más de 5 kB respecto a 531,2 kB. Ningún import estático de `three`/`@thatopen`/`web-ifc` fuera de `features/twin3d/engine/`.
- Sin descargas de CDN en ejecución (ni unpkg): worker y WASM salen de `/3d/`. Los activos se copian con `pnpm prepare:3d`.
- `web-ifc` fijada **exacta** en `0.0.77` (ver hallazgo 1).
- Un sensor nunca se pinta como Normal (verde) si las alertas no están cargadas: usa el estilo `UNKNOWN`. OFFLINE = gris **semitransparente** (spec §8/§10.4).
- El estado nunca se comunica solo con color: leyenda con texto + icono, y la lista "Sensores en el modelo" con el estado en texto es el equivalente accesible del 3D (spec §11).
- Plan B: sin WebGL, error de descarga/proceso o pérdida de contexto → "El visor 3D no está disponible en este dispositivo" (o el mensaje específico) + enlace a la tabla de sensores; nunca un recuadro en blanco. Bajo 768 px: "Disponible en tablet o escritorio" y **no** se descarga nada.
- `dispose()` al salir de la ruta, al reintentar y con StrictMode (sin motores ni WebGL contexts huérfanos).
- `prefers-reduced-motion`: sin pulso y la cámara salta sin animación.
- Contraste AA en claro y oscuro; objetivos ≥44 px; teclado completo (la lista de sensores es la vía por teclado); sin desplazamiento horizontal a 390 px.
- URL como estado: `/gemelo?sensor=<id>&piso=<slug>&categoria=<cat>` (más `rango` del panel). Los valores inválidos se ignoran.

## Review Focus

1. **Sin WebGL, descarga fallida, archivo corrupto, pérdida de contexto o móvil**: nunca pantalla en blanco ni spinner infinito; mensaje claro, enlace a `/sensores`, "Reintentar" donde aplique, y en móvil no se descarga el modelo. → tests en Task 4 y Task 7; e2e en Task 8.
2. **Sensor sin ubicación**: sin entrada en el mapa, `ifc_global_id` nulo, GlobalId que no existe en el modelo, o `model_version` distinto del modelo → aparece en "Sin ubicación en el modelo" con el motivo, y el resto del visor funciona. → tests en Task 3 y Task 7.
3. **`?sensor=` malicioso, desconocido o sin ubicación**; `?piso=`/`?categoria=` inválidos: se ignoran o avisan; el panel abre igual con un sensor real aunque no esté en el 3D. → tests en Task 3 y Task 6.
4. **Estado desconocido / alertas cargando o caídas**: nada verde; OFFLINE sigue gris semitransparente; la leyenda dice "Estado no disponible". → tests en Task 5.
5. **Ciclo de vida**: montar/desmontar rápido, StrictMode, cambiar de piso o categoría en ráfaga (carreras), reintentar tras error. Sin fugas de motores, workers ni contextos WebGL; las operaciones del motor se serializan. → tests en Task 4, Task 6 y Task 7.

---

## Estructura de archivos

```
apps/web/
├─ scripts/
│   ├─ sample-ifc.ts · generate-sample-ifc.mjs      generador determinista del IFC y del mapa
│   └─ copy-3d-assets.mjs                            worker de fragments + web-ifc.wasm → public/3d/
├─ public/
│   ├─ models/ sample-1.ifc · twin-mapping.json      versionados (los produce el generador)
│   └─ 3d/                                           generado, ignorado por git
├─ e2e/ twin3d.spec.ts
└─ src/features/twin3d/
    ├─ model/        twinMapping.ts · statusStyle.ts · visibility.ts · storeyId.ts · twinView.ts
    │                twinErrors.ts · twinSources.ts · sampleModel.test.ts · assets.test.ts (+tests)
    ├─ engine/       twinEngine.ts (interfaz) · createTwinEngine.ts (Three.js + @thatopen, solo aquí)
    ├─ twinEnvironment.tsx · useWebGLSupport.ts · useMediaQuery.ts · useTwinScene.ts
    ├─ Twin3DPage.tsx (export default, lazy) · TwinViewport.tsx · TwinToolbar.tsx · TwinLegend.tsx
    ├─ TwinSensorList.tsx · UnlocatedSensors.tsx · TwinFallback.tsx · Twin3D.module.css (+tests)
    └─ test/fakeTwinEngine.ts
apps/web/src/app/routes.tsx    ruta lazy
```

---

### Task 1: Dependencias y activos 3D locales

**Files:**
- Modify: `apps/web/package.json`, `pnpm-lock.yaml`, `.gitignore` (raíz)
- Create: `apps/web/scripts/copy-3d-assets.mjs`, `apps/web/src/features/twin3d/assets.test.ts`

**Interfaces:**
- Produces: `public/3d/fragments-worker.mjs` y `public/3d/web-ifc.wasm` (copiados desde `node_modules`); scripts `prepare:3d`, `dev`/`build`/`e2e` que lo ejecutan antes; test que fija `web-ifc@0.0.77`.

- [ ] **Step 1: Instalar dependencias**

```bash
pnpm --filter @gd/web add three@^0.186.1 @thatopen/components@~3.4.8 @thatopen/fragments@~3.4.7 camera-controls@^3.1.2
pnpm --filter @gd/web add --save-exact web-ifc@0.0.77
pnpm --filter @gd/web add -D @types/three@^0.186.0
```
Verificar que `apps/web/package.json` tiene `"web-ifc": "0.0.77"` (sin `^`). `zod` se instala en la Task 3.

- [ ] **Step 2: Escribir el test que falla**

`apps/web/src/features/twin3d/assets.test.ts`:
```ts
import { execFileSync } from 'node:child_process';
import { existsSync, readFileSync, statSync } from 'node:fs';
import { fileURLToPath } from 'node:url';
import { describe, expect, it } from 'vitest';

const root = fileURLToPath(new URL('../../../', import.meta.url));
const read = (path: string) => readFileSync(`${root}${path}`);

describe('activos 3D locales', () => {
  it('web-ifc está fijada exacta en 0.0.77 (0.0.78 rompe @thatopen/fragments 3.4.7)', () => {
    const pkg = JSON.parse(read('package.json').toString()) as { dependencies: Record<string, string> };
    expect(pkg.dependencies['web-ifc']).toBe('0.0.77');
    const installed = JSON.parse(read('node_modules/web-ifc/package.json').toString()) as { version: string };
    expect(installed.version).toBe('0.0.77');
  });

  it('el script copia el worker de fragments y el WASM de web-ifc a public/3d', () => {
    execFileSync(process.execPath, [`${root}scripts/copy-3d-assets.mjs`], { cwd: root });
    const worker = `${root}public/3d/fragments-worker.mjs`;
    const wasm = `${root}public/3d/web-ifc.wasm`;
    expect(existsSync(worker) && statSync(worker).size).toBeGreaterThan(10_000);
    expect(existsSync(wasm) && statSync(wasm).size).toBeGreaterThan(100_000);
    // Un WASM válido empieza por el número mágico \0asm.
    expect([...read('public/3d/web-ifc.wasm').subarray(0, 4)]).toEqual([0x00, 0x61, 0x73, 0x6d]);
  });
});
```

- [ ] **Step 3: Correr y verificar que falla**

Run: `pnpm --filter @gd/web test -- assets`
Expected: FAIL — no existe `scripts/copy-3d-assets.mjs`.

- [ ] **Step 4: Implementar**

`apps/web/scripts/copy-3d-assets.mjs`:
```js
// Copia a public/3d los dos archivos que el visor 3D necesita y que los paquetes no exponen vía `exports`.
// Se sirven desde el propio sitio para no depender de un CDN (uso sin internet, CSP del Plan 5).
import { copyFileSync, existsSync, mkdirSync } from 'node:fs';
import { createRequire } from 'node:module';
import { dirname, join, resolve } from 'node:path';
import { fileURLToPath } from 'node:url';

const root = resolve(dirname(fileURLToPath(import.meta.url)), '..');
const require = createRequire(join(root, 'package.json'));

/** Carpeta del paquete: se resuelve su entrada principal y se sube hasta su package.json. */
function packageDir(name) {
  let dir = dirname(require.resolve(name));
  while (!existsSync(join(dir, 'package.json'))) {
    const parent = dirname(dir);
    if (parent === dir) throw new Error(`No se encontró la carpeta de ${name}`);
    dir = parent;
  }
  return dir;
}

const target = join(root, 'public', '3d');
mkdirSync(target, { recursive: true });
copyFileSync(join(packageDir('@thatopen/fragments'), 'dist', 'Worker', 'worker.mjs'), join(target, 'fragments-worker.mjs'));
copyFileSync(join(packageDir('web-ifc'), 'web-ifc.wasm'), join(target, 'web-ifc.wasm'));
console.log('Activos 3D copiados a public/3d');
```
En `apps/web/package.json`, scripts (el resto igual):
```json
    "prepare:3d": "node scripts/copy-3d-assets.mjs",
    "model:generate": "node scripts/generate-sample-ifc.mjs",
    "dev": "pnpm prepare:3d && vite",
    "dev:api": "pnpm prepare:3d && vite --mode api",
    "build": "pnpm prepare:3d && tsc --noEmit && vite build",
    "e2e": "pnpm prepare:3d && playwright test",
```
(No se confía en los hooks `pre*` de pnpm: se encadena de forma explícita.) En el `.gitignore` de la raíz añadir `apps/web/public/3d/`.

- [ ] **Step 5: Correr y verificar que pasa**

Run: `pnpm --filter @gd/web test -- assets; pnpm lint; pnpm typecheck`
Expected: PASS. Comprobar que `git status` no muestra `public/3d/` (ignorado).

- [ ] **Step 6: Commit**

```
git add apps/web/package.json apps/web/scripts apps/web/src/features/twin3d/assets.test.ts .gitignore pnpm-lock.yaml
git commit -m "feat(web): dependencias del visor 3D y activos locales (worker y WASM)"
```

---

### Task 2: Modelo IFC de ejemplo y mapa sensor → elemento

**Files:**
- Create: `apps/web/scripts/sample-ifc.ts`, `apps/web/scripts/generate-sample-ifc.mjs`
- Create (generados y versionados): `apps/web/public/models/sample-1.ifc`, `apps/web/public/models/twin-mapping.json`
- Test: `apps/web/src/features/twin3d/model/sampleModel.test.ts`

**Interfaces:**
- Produces: `buildSample(): { ifc: string; twinMapping: TwinMappingFile }`, `ifcGuid(seed)`, `MODEL_VERSION = 'sample-1'`, `STOREYS`, `SAMPLE_SENSORS`; tipos `TwinMappingEntry`, `TwinMappingFile` (`{ model_version, mappings: [{ sensor_id, ifc_global_id, ifc_space, zone }] }`).
- Modelo: 3 pisos (`Sótano` z −3,2 · `Piso 1` z 0 · `Cubierta` z 3,5), 13 zonas (cada una con `IfcSpace` + `IfcSlab`) y **22 nodos** `IfcBuildingElementProxy` (uno por sensor, "Nodo <sensor_id>"). Los GlobalId son deterministas (`sha1("sample-1:<semilla>")` comprimido a 22 caracteres).

- [ ] **Step 1: Escribir los tests que fallan**

`apps/web/src/features/twin3d/model/sampleModel.test.ts`:
```ts
import { readFileSync } from 'node:fs';
import { describe, expect, it } from 'vitest';
import { db, resetDb } from '../../../mocks/db';
import { MODEL_VERSION, buildSample, ifcGuid } from '../../../../scripts/sample-ifc';

const publicFile = (name: string) =>
  readFileSync(new URL(`../../../../public/models/${name}`, import.meta.url), 'utf8');

describe('modelo de ejemplo', () => {
  it('es determinista', () => {
    expect(buildSample()).toEqual(buildSample());
  });

  it('los archivos versionados coinciden con lo que genera el script (si no, correr pnpm model:generate)', () => {
    const { ifc, twinMapping } = buildSample();
    expect(publicFile('sample-1.ifc')).toBe(ifc);
    expect(JSON.parse(publicFile('twin-mapping.json'))).toEqual(twinMapping);
  });

  it('los GlobalId son válidos y únicos', () => {
    const { twinMapping } = buildSample();
    const guids = twinMapping.mappings.map((m) => m.ifc_global_id);
    for (const guid of guids) expect(guid).toMatch(/^[0-3][0-9A-Za-z_$]{21}$/);
    expect(new Set(guids).size).toBe(guids.length);
    expect(ifcGuid('x')).toBe(ifcGuid('x'));
    expect(ifcGuid('x')).not.toBe(ifcGuid('y'));
  });

  it('el mapa cubre exactamente los sensores del seed, con la misma zona', () => {
    resetDb('sano');
    const { twinMapping } = buildSample();
    const fromSeed = db.sensors.map((s) => `${s.sensor_id}|${s.zone}`).sort();
    const fromMap = twinMapping.mappings.map((m) => `${m.sensor_id}|${m.zone}`).sort();
    expect(fromMap).toEqual(fromSeed);
    expect(twinMapping.model_version).toBe(MODEL_VERSION);
  });

  it('cada GlobalId mapeado existe como elemento del IFC', () => {
    const { ifc, twinMapping } = buildSample();
    for (const { ifc_global_id } of twinMapping.mappings) expect(ifc).toContain(`'${ifc_global_id}'`);
    expect(ifc.match(/IFCBUILDINGELEMENTPROXY\(/g)).toHaveLength(22);
    expect(ifc.match(/IFCBUILDINGSTOREY\(/g)).toHaveLength(3);
    expect(ifc.match(/IFCSPACE\(/g)).toHaveLength(13);
    expect(ifc).toContain("FILE_SCHEMA(('IFC4'))");
  });
});
```

- [ ] **Step 2: Correr y verificar que fallan**

Run: `pnpm --filter @gd/web test -- sampleModel`
Expected: FAIL — no se resuelve `scripts/sample-ifc` y faltan los archivos de `public/models`.

- [ ] **Step 3: Implementar el generador**

`apps/web/scripts/sample-ifc.ts` (solo sintaxis borrable, para correrlo con Node sin compilar; verificado con web-ifc y en el visor real):
```ts
import { createHash } from 'node:crypto';

/**
 * Generador determinista del IFC de ejemplo (IFC4) y de su mapa sensor → elemento.
 * Solo sintaxis "borrable" (sin enums ni parameter properties) para ejecutarlo con Node sin compilar.
 */
export const MODEL_VERSION = 'sample-1';

const IFC_CHARS = '0123456789ABCDEFGHIJKLMNOPQRSTUVWXYZabcdefghijklmnopqrstuvwxyz_$';

/** GlobalId comprimido de IFC (22 caracteres) a partir de una semilla estable. */
export function ifcGuid(seed: string): string {
  const hash = createHash('sha1').update(`${MODEL_VERSION}:${seed}`).digest().subarray(0, 16);
  let value = 0n;
  for (const byte of hash) value = (value << 8n) | BigInt(byte);
  let out = IFC_CHARS.charAt(Number(value >> 126n));
  for (let shift = 120n; shift >= 0n; shift -= 6n) out += IFC_CHARS.charAt(Number((value >> shift) & 63n));
  return out;
}

interface Storey {
  key: string;
  name: string;
  z: number;
  height: number;
}
interface Zone {
  zone: string;
  storey: string;
  x: number;
  y: number;
  w: number;
  d: number;
}
interface SampleSensor {
  id: string;
  zone: string;
}
export interface TwinMappingEntry {
  sensor_id: string;
  ifc_global_id: string;
  ifc_space: string | null;
  zone: string;
}
export interface TwinMappingFile {
  model_version: string;
  mappings: TwinMappingEntry[];
}

export const STOREYS: readonly Storey[] = [
  { key: 'sotano', name: 'Sótano', z: -3.2, height: 3.0 },
  { key: 'piso1', name: 'Piso 1', z: 0, height: 3.5 },
  { key: 'cubierta', name: 'Cubierta', z: 3.5, height: 3.0 },
];

/** Planta de 40 × 24 m; coordenadas en metros dentro de cada piso. */
const ZONES: readonly Zone[] = [
  { zone: 'Sótano Torre 1', storey: 'sotano', x: 0, y: 0, w: 12, d: 12 },
  { zone: 'Sótano Torre 2', storey: 'sotano', x: 28, y: 0, w: 12, d: 12 },
  { zone: 'Cuarto de bombas', storey: 'sotano', x: 14, y: 0, w: 10, d: 8 },
  { zone: 'Subestación', storey: 'sotano', x: 14, y: 10, w: 10, d: 8 },
  { zone: 'Parqueadero sótano', storey: 'sotano', x: 0, y: 14, w: 12, d: 10 },
  { zone: 'Lobby Torre 1', storey: 'piso1', x: 0, y: 0, w: 12, d: 12 },
  { zone: 'Lobby Torre 2', storey: 'piso1', x: 28, y: 0, w: 12, d: 12 },
  { zone: 'Gimnasio', storey: 'piso1', x: 14, y: 0, w: 10, d: 10 },
  { zone: 'Salón social', storey: 'piso1', x: 14, y: 12, w: 14, d: 10 },
  { zone: 'Cubierta Torre 1', storey: 'cubierta', x: 0, y: 0, w: 12, d: 12 },
  { zone: 'Cubierta Torre 2', storey: 'cubierta', x: 28, y: 0, w: 12, d: 12 },
  { zone: 'Cuarto de máquinas Torre 1', storey: 'cubierta', x: 0, y: 14, w: 10, d: 8 },
  { zone: 'Cuarto de máquinas Torre 2', storey: 'cubierta', x: 30, y: 14, w: 10, d: 8 },
];

/** Los mismos 22 sensores y zonas que el seed de mocks (un test vigila que no se desincronicen). */
export const SAMPLE_SENSORS: readonly SampleSensor[] = [
  ...['t1', 't2'].flatMap((tower) =>
    ['sotano', 'cubierta'].flatMap((level) => {
      const zone = `${level === 'sotano' ? 'Sótano' : 'Cubierta'} Torre ${tower.slice(1)}`;
      return ['acc', 'incl', 'crack'].map((kind) => ({ id: `${kind}-${tower}-${level}`, zone }));
    }),
  ),
  { id: 'water-main', zone: 'Cuarto de bombas' },
  { id: 'water-irrigation', zone: 'Cuarto de bombas' },
  { id: 'power-elev-t1', zone: 'Cuarto de máquinas Torre 1' },
  { id: 'power-elev-t2', zone: 'Cuarto de máquinas Torre 2' },
  { id: 'power-common', zone: 'Subestación' },
  { id: 'co2-gym', zone: 'Gimnasio' },
  { id: 'co2-salon', zone: 'Salón social' },
  { id: 'co2-lobby-t1', zone: 'Lobby Torre 1' },
  { id: 'co2-lobby-t2', zone: 'Lobby Torre 2' },
  { id: 'co2-parking', zone: 'Parqueadero sótano' },
];

const str = (text: string): string => `'${text.replace(/'/g, "''")}'`;
const num = (n: number): string => (Number.isInteger(n) ? `${n}.` : String(n));
const ref = (id: number): string => `#${id}`;

class Step {
  readonly lines: string[] = [];
  add(body: string): number {
    const id = this.lines.length + 1;
    this.lines.push(`#${id}=${body};`);
    return id;
  }
}

export function buildSample(): { ifc: string; twinMapping: TwinMappingFile } {
  const s = new Step();
  const origin = s.add('IFCCARTESIANPOINT((0.,0.,0.))');
  const axis = s.add(`IFCAXIS2PLACEMENT3D(${ref(origin)},$,$)`);
  const context = s.add(`IFCGEOMETRICREPRESENTATIONCONTEXT($,'Model',3,1.E-05,${ref(axis)},$)`);
  const body = s.add(`IFCGEOMETRICREPRESENTATIONSUBCONTEXT('Body','Model',*,*,*,*,${ref(context)},$,.MODEL_VIEW.,$)`);
  const lengthUnit = s.add('IFCSIUNIT(*,.LENGTHUNIT.,$,.METRE.)');
  const units = s.add(`IFCUNITASSIGNMENT((${ref(lengthUnit)}))`);
  const project = s.add(
    `IFCPROJECT('${ifcGuid('project')}',$,${str('Conjunto Demo')},$,$,$,$,(${ref(context)}),${ref(units)})`,
  );

  const placement = (parent: number | null, x: number, y: number, z: number): number => {
    const point = s.add(`IFCCARTESIANPOINT((${num(x)},${num(y)},${num(z)}))`);
    const axis3 = s.add(`IFCAXIS2PLACEMENT3D(${ref(point)},$,$)`);
    return s.add(`IFCLOCALPLACEMENT(${parent === null ? '$' : ref(parent)},${ref(axis3)})`);
  };
  const box = (w: number, d: number, h: number): number => {
    const center = s.add(`IFCCARTESIANPOINT((${num(w / 2)},${num(d / 2)}))`);
    const axis2 = s.add(`IFCAXIS2PLACEMENT2D(${ref(center)},$)`);
    const profile = s.add(`IFCRECTANGLEPROFILEDEF(.AREA.,$,${ref(axis2)},${num(w)},${num(d)})`);
    const direction = s.add('IFCDIRECTION((0.,0.,1.))');
    const solid = s.add(`IFCEXTRUDEDAREASOLID(${ref(profile)},${ref(axis)},${ref(direction)},${num(h)})`);
    const rep = s.add(`IFCSHAPEREPRESENTATION(${ref(body)},'Body','SweptSolid',(${ref(solid)}))`);
    return s.add(`IFCPRODUCTDEFINITIONSHAPE($,$,(${ref(rep)}))`);
  };

  const sitePlacement = placement(null, 0, 0, 0);
  const site = s.add(
    `IFCSITE('${ifcGuid('site')}',$,${str('Conjunto Demo')},$,$,${ref(sitePlacement)},$,$,.ELEMENT.,$,$,$,$,$)`,
  );
  const buildingPlacement = placement(sitePlacement, 0, 0, 0);
  const building = s.add(
    `IFCBUILDING('${ifcGuid('building')}',$,${str('Torres 1 y 2')},$,$,${ref(buildingPlacement)},$,$,.ELEMENT.,$,$,$)`,
  );
  s.add(`IFCRELAGGREGATES('${ifcGuid('rel-project-site')}',$,$,$,${ref(project)},(${ref(site)}))`);
  s.add(`IFCRELAGGREGATES('${ifcGuid('rel-site-building')}',$,$,$,${ref(site)},(${ref(building)}))`);

  const storeyIds = new Map<string, number>();
  const storeyPlacements = new Map<string, number>();
  for (const storey of STOREYS) {
    const pl = placement(buildingPlacement, 0, 0, storey.z);
    storeyPlacements.set(storey.key, pl);
    storeyIds.set(
      storey.key,
      s.add(
        `IFCBUILDINGSTOREY('${ifcGuid(`storey:${storey.key}`)}',$,${str(storey.name)},$,$,${ref(pl)},$,$,.ELEMENT.,${num(storey.z)})`,
      ),
    );
  }
  s.add(
    `IFCRELAGGREGATES('${ifcGuid('rel-building-storeys')}',$,$,$,${ref(building)},(${[...storeyIds.values()].map(ref).join(',')}))`,
  );

  const contained = new Map<string, number[]>(STOREYS.map((st) => [st.key, []]));
  const spaces = new Map<string, number[]>(STOREYS.map((st) => [st.key, []]));
  for (const zone of ZONES) {
    const storey = STOREYS.find((st) => st.key === zone.storey);
    const storeyPlacement = storeyPlacements.get(zone.storey);
    if (!storey || storeyPlacement === undefined) throw new Error(`Piso desconocido: ${zone.storey}`);
    const space = s.add(
      `IFCSPACE('${ifcGuid(`space:${zone.zone}`)}',$,${str(zone.zone)},$,$,${ref(placement(storeyPlacement, zone.x, zone.y, 0))},${ref(box(zone.w, zone.d, storey.height - 0.2))},$,.ELEMENT.,.INTERNAL.,$)`,
    );
    spaces.get(zone.storey)?.push(space);
    const slab = s.add(
      `IFCSLAB('${ifcGuid(`slab:${zone.zone}`)}',$,${str(`Losa ${zone.zone}`)},$,$,${ref(placement(storeyPlacement, zone.x, zone.y, -0.2))},${ref(box(zone.w, zone.d, 0.2))},$,.FLOOR.)`,
    );
    contained.get(zone.storey)?.push(slab);
  }
  for (const storey of STOREYS) {
    const storeyId = storeyIds.get(storey.key);
    if (storeyId === undefined) continue;
    s.add(
      `IFCRELAGGREGATES('${ifcGuid(`rel-spaces:${storey.key}`)}',$,$,$,${ref(storeyId)},(${(spaces.get(storey.key) ?? []).map(ref).join(',')}))`,
    );
  }

  // Un elemento ("nodo") por sensor, dentro de su zona.
  const perZone = new Map<string, number>();
  const mappings: TwinMappingEntry[] = [];
  for (const sensor of SAMPLE_SENSORS) {
    const zone = ZONES.find((z) => z.zone === sensor.zone);
    const storey = STOREYS.find((st) => st.key === zone?.storey);
    const storeyPlacement = zone ? storeyPlacements.get(zone.storey) : undefined;
    if (!zone || !storey || storeyPlacement === undefined) throw new Error(`Zona desconocida: ${sensor.zone}`);
    const index = perZone.get(zone.zone) ?? 0;
    perZone.set(zone.zone, index + 1);
    const x = zone.x + 1.5 + (index % 3) * 2.5;
    const y = zone.y + 1.5 + Math.floor(index / 3) * 2.5;
    const guid = ifcGuid(`sensor:${sensor.id}`);
    const element = s.add(
      `IFCBUILDINGELEMENTPROXY('${guid}',$,${str(`Nodo ${sensor.id}`)},$,$,${ref(placement(storeyPlacement, x, y, 0))},${ref(box(1, 1, Math.min(2.2, storey.height - 0.6)))},$,$)`,
    );
    contained.get(zone.storey)?.push(element);
    mappings.push({ sensor_id: sensor.id, ifc_global_id: guid, ifc_space: null, zone: sensor.zone });
  }
  for (const storey of STOREYS) {
    const storeyId = storeyIds.get(storey.key);
    if (storeyId === undefined) continue;
    s.add(
      `IFCRELCONTAINEDINSPATIALSTRUCTURE('${ifcGuid(`rel-contained:${storey.key}`)}',$,$,$,(${(contained.get(storey.key) ?? []).map(ref).join(',')}),${ref(storeyId)})`,
    );
  }

  const header = [
    'ISO-10303-21;',
    'HEADER;',
    "FILE_DESCRIPTION(('ViewDefinition [ReferenceView_V1.2]'),'2;1');",
    `FILE_NAME('${MODEL_VERSION}.ifc','2026-10-02T00:00:00',('Gemelo Digital'),('Gemelo Digital'),'generate-sample-ifc','generate-sample-ifc','');`,
    "FILE_SCHEMA(('IFC4'));",
    'ENDSEC;',
    'DATA;',
  ];
  const ifc = [...header, ...s.lines, 'ENDSEC;', 'END-ISO-10303-21;', ''].join('\n');
  return { ifc, twinMapping: { model_version: MODEL_VERSION, mappings } };
}
```

`apps/web/scripts/generate-sample-ifc.mjs`:
```js
// Regenera public/models/sample-1.ifc y twin-mapping.json. Uso: pnpm --filter @gd/web model:generate
import { mkdirSync, writeFileSync } from 'node:fs';
import { dirname, join, resolve } from 'node:path';
import { fileURLToPath } from 'node:url';
import { buildSample } from './sample-ifc.ts';

const target = join(resolve(dirname(fileURLToPath(import.meta.url)), '..'), 'public', 'models');
mkdirSync(target, { recursive: true });
const { ifc, twinMapping } = buildSample();
writeFileSync(join(target, 'sample-1.ifc'), ifc);
writeFileSync(join(target, 'twin-mapping.json'), `${JSON.stringify(twinMapping, null, 2)}\n`);
console.log(`Modelo generado: ${twinMapping.mappings.length} sensores`);
```
(Node 24 ejecuta `.ts` borrando tipos; `apps/web/package.json` tiene `"type": "module"`.)

- [ ] **Step 4: Generar los archivos versionados**

Run: `pnpm --filter @gd/web model:generate`
Expected: "Modelo generado: 22 sensores"; aparecen `public/models/sample-1.ifc` (~26 kB) y `twin-mapping.json`. Si Vitest/Windows convierte saltos de línea, el test de coincidencia compara el contenido exacto: asegurar que el archivo se escribió con `\n` y que `git` no lo reescribe (agregar `apps/web/public/models/* -text` a `.gitattributes` si `core.autocrlf` interfiere).

- [ ] **Step 5: Correr y verificar que pasan**

Run: `pnpm --filter @gd/web test -- sampleModel; pnpm --filter @gd/web typecheck; pnpm lint`
Expected: PASS (5 tests). `tsc` incluye `scripts/sample-ifc.ts` por el import del test; no debe quejarse.

- [ ] **Step 6: Commit**

```
git add apps/web/scripts apps/web/public/models apps/web/src/features/twin3d/model/sampleModel.test.ts
git commit -m "feat(web): IFC de ejemplo determinista y mapa sensor→elemento con guardia de sincronía"
```

---

### Task 3: Módulos puros del gemelo (mapa, estilos, visibilidad, URL, fuentes)

**Files:**
- Create en `apps/web/src/features/twin3d/model/`: `twinMapping.ts`, `statusStyle.ts`, `visibility.ts`, `storeyId.ts`, `twinView.ts`, `twinErrors.ts`, `twinSources.ts` y un `*.test.ts` por cada uno
- Modify: `apps/web/package.json` (`zod`)

**Interfaces:**
- Consumes: `StatusLevel`, `SensorStatus` (`@gd/domain`).
- Produces:
  - `twinMappingSchema`, `parseTwinMapping(raw: unknown): TwinMapping` (rechaza GlobalId que no tenga 22 caracteres IFC y `sensor_id` repetidos); `interface SensorRef { sensor_id; name; zone; category: 'structural'|'consumption'|'comfort' }`; `interface LocatedSensor { sensorId; guid }`; `type UnlocatedReason = 'sin-mapa' | 'sin-elemento' | 'version'`; `interface UnlocatedSensor { sensorId; name; zone; reason }`; `locateSensors(input: { mapping: TwinMapping | null; modelVersion: string; sensors: readonly SensorRef[]; foundGuids?: ReadonlySet<string> }): { located: LocatedSensor[]; unlocated: UnlocatedSensor[]; versionMismatch: boolean }`
  - `type TwinStyleKey = StatusLevel | 'UNKNOWN'`; `TWIN_STYLE: Record<TwinStyleKey, { color: string; opacity: number; transparent: boolean }>`; `styleKeyFor(status: SensorStatus | undefined): TwinStyleKey`; `UNKNOWN_LABEL = 'Estado no disponible'`
  - `computeVisibleIds({ allIds, hiddenNodeIds, storeyIds }): number[]`
  - `slugify(name: string): string`
  - `interface TwinView { sensorId?: string; storeyId?: string; category?: SensorCategory }`; `readTwinView(params)`; `withTwinView(params, patch: { sensorId?: string | null; storeyId?: string | null; category?: SensorCategory | null })`
  - `class TwinLoadError extends Error { kind: 'descarga' | 'mapa' | 'modelo' | 'webgl' }`
  - `interface ModelSource { version: string; load(opts?: { signal?: AbortSignal; onProgress?: (fraction: number | null) => void }): Promise<Uint8Array> }`; `interface MappingSource { load(signal?: AbortSignal): Promise<TwinMapping> }`; `createStaticModelSource({ url, version, fetchFn? })`; `createStaticMappingSource({ url, fetchFn? })`

- [ ] **Step 1: Instalar `zod`**

Run: `pnpm --filter @gd/web add zod@<mismo rango que packages/api/package.json>` (leer el rango allí).

- [ ] **Step 2: Escribir los tests que fallan**

`model/twinMapping.test.ts`:
```ts
import { describe, expect, it } from 'vitest';
import { locateSensors, parseTwinMapping, type SensorRef } from './twinMapping';

const GUID_A = '0BWBFhgTRGPaWlSyhVgOes';
const GUID_B = '1MvKyLbp8EYnrFhnIas_2N';
const sensors: SensorRef[] = [
  { sensor_id: 'a', name: 'Sensor A', zone: 'Lobby', category: 'comfort' },
  { sensor_id: 'b', name: 'Sensor B', zone: 'Sótano', category: 'structural' },
  { sensor_id: 'c', name: 'Sensor C', zone: 'Cubierta', category: 'structural' },
];
const mapping = parseTwinMapping({
  model_version: 'sample-1',
  mappings: [
    { sensor_id: 'a', ifc_global_id: GUID_A, ifc_space: null, zone: 'Lobby' },
    { sensor_id: 'b', ifc_global_id: GUID_B, ifc_space: null, zone: 'Sótano' },
  ],
});

describe('parseTwinMapping', () => {
  it('rechaza un GlobalId con largo o caracteres inválidos', () => {
    const bad = (id: string) =>
      parseTwinMapping({ model_version: 'v', mappings: [{ sensor_id: 'a', ifc_global_id: id, ifc_space: null, zone: 'z' }] });
    expect(() => bad('corto')).toThrow();
    expect(() => bad(`${GUID_A}x`)).toThrow();
    expect(() => bad('0BWBFhgTRGPaWlSyhVge*s')).toThrow();
  });
  it('rechaza sensor_id repetidos y campos faltantes', () => {
    const entry = { sensor_id: 'a', ifc_global_id: GUID_A, ifc_space: null, zone: 'z' };
    expect(() => parseTwinMapping({ model_version: 'v', mappings: [entry, entry] })).toThrow();
    expect(() => parseTwinMapping({ mappings: [] })).toThrow();
  });
  it('acepta ifc_global_id nulo', () => {
    expect(
      parseTwinMapping({ model_version: 'v', mappings: [{ sensor_id: 'a', ifc_global_id: null, ifc_space: 'Lobby', zone: 'z' }] })
        .mappings,
    ).toHaveLength(1);
  });
});

describe('locateSensors', () => {
  it('ubica los mapeados y deja los demás "sin-mapa"', () => {
    const result = locateSensors({ mapping, modelVersion: 'sample-1', sensors });
    expect(result.located).toEqual([
      { sensorId: 'a', guid: GUID_A },
      { sensorId: 'b', guid: GUID_B },
    ]);
    expect(result.unlocated).toEqual([{ sensorId: 'c', name: 'Sensor C', zone: 'Cubierta', reason: 'sin-mapa' }]);
    expect(result.versionMismatch).toBe(false);
  });
  it('si la versión del mapa no es la del modelo, ninguno se ubica y se dice por qué', () => {
    const result = locateSensors({ mapping, modelVersion: 'sample-2', sensors });
    expect(result.located).toEqual([]);
    expect(result.unlocated.map((u) => u.reason)).toEqual(['version', 'version', 'version']);
    expect(result.versionMismatch).toBe(true);
  });
  it('sin mapa (falló la carga) todos quedan "sin-mapa"', () => {
    const result = locateSensors({ mapping: null, modelVersion: 'sample-1', sensors });
    expect(result.located).toEqual([]);
    expect(result.unlocated.every((u) => u.reason === 'sin-mapa')).toBe(true);
  });
  it('un GlobalId que no existe en el modelo queda "sin-elemento"', () => {
    const result = locateSensors({ mapping, modelVersion: 'sample-1', sensors, foundGuids: new Set([GUID_A]) });
    expect(result.located.map((l) => l.sensorId)).toEqual(['a']);
    expect(result.unlocated.find((u) => u.sensorId === 'b')?.reason).toBe('sin-elemento');
  });
  it('ordena los no ubicados por nombre y ignora entradas del mapa sin sensor', () => {
    const extra = parseTwinMapping({
      model_version: 'sample-1',
      mappings: [{ sensor_id: 'fantasma', ifc_global_id: GUID_A, ifc_space: null, zone: 'z' }],
    });
    const result = locateSensors({ mapping: extra, modelVersion: 'sample-1', sensors: [...sensors].reverse() });
    expect(result.located).toEqual([]);
    expect(result.unlocated.map((u) => u.name)).toEqual(['Sensor A', 'Sensor B', 'Sensor C']);
  });
});
```

`model/statusStyle.test.ts`:
```ts
import type { SensorStatus } from '@gd/domain';
import { describe, expect, it } from 'vitest';
import { TWIN_STYLE, styleKeyFor } from './statusStyle';

const status = (level: SensorStatus['level']): SensorStatus => ({
  sensorId: 's', level, lastSeenAt: null, zone: 'z', category: 'structural',
});

describe('estilos del gemelo', () => {
  it('hay un estilo para cada estado y para el desconocido, con colores distintos', () => {
    expect(Object.keys(TWIN_STYLE).sort()).toEqual(['CRITICAL', 'INFO', 'OFFLINE', 'OK', 'UNKNOWN', 'WARNING']);
    const colors = Object.values(TWIN_STYLE).map((s) => s.color);
    expect(new Set(colors).size).toBe(colors.length);
    for (const style of Object.values(TWIN_STYLE)) expect(style.color).toMatch(/^#[0-9a-f]{6}$/);
  });
  it('OFFLINE es gris semitransparente y el resto es opaco', () => {
    expect(TWIN_STYLE.OFFLINE.transparent).toBe(true);
    expect(TWIN_STYLE.OFFLINE.opacity).toBeLessThan(1);
    for (const key of ['CRITICAL', 'WARNING', 'INFO', 'OK', 'UNKNOWN'] as const) {
      expect(TWIN_STYLE[key]).toMatchObject({ opacity: 1, transparent: false });
    }
  });
  it('sin estado fiable el estilo es UNKNOWN, nunca OK', () => {
    expect(styleKeyFor(undefined)).toBe('UNKNOWN');
    expect(styleKeyFor(status('OK'))).toBe('OK');
    expect(styleKeyFor(status('OFFLINE'))).toBe('OFFLINE');
  });
});
```

`model/visibility.test.ts`:
```ts
import { describe, expect, it } from 'vitest';
import { computeVisibleIds } from './visibility';

describe('computeVisibleIds', () => {
  const allIds = [1, 2, 3, 4, 5];
  it('sin filtros se ve todo', () => {
    expect(computeVisibleIds({ allIds, hiddenNodeIds: new Set(), storeyIds: null })).toEqual(allIds);
  });
  it('aislar un piso deja solo sus elementos', () => {
    expect(computeVisibleIds({ allIds, hiddenNodeIds: new Set(), storeyIds: new Set([2, 3, 99]) })).toEqual([2, 3]);
  });
  it('los nodos ocultos por categoría se quitan, con o sin piso aislado', () => {
    expect(computeVisibleIds({ allIds, hiddenNodeIds: new Set([4, 5]), storeyIds: null })).toEqual([1, 2, 3]);
    expect(computeVisibleIds({ allIds, hiddenNodeIds: new Set([3]), storeyIds: new Set([2, 3]) })).toEqual([2]);
  });
  it('sin elementos no hay nada', () => {
    expect(computeVisibleIds({ allIds: [], hiddenNodeIds: new Set(), storeyIds: null })).toEqual([]);
  });
});
```

`model/storeyId.test.ts`:
```ts
import { describe, expect, it } from 'vitest';
import { slugify } from './storeyId';

describe('slugify', () => {
  it('quita tildes, minúsculas y separa con guiones', () => {
    expect(slugify('Sótano')).toBe('sotano');
    expect(slugify('Piso 1')).toBe('piso-1');
    expect(slugify('  Cubierta  Torre 2 ')).toBe('cubierta-torre-2');
    expect(slugify('Ñandú!!')).toBe('nandu');
  });
  it('un nombre sin caracteres útiles da cadena vacía', () => {
    expect(slugify('---')).toBe('');
  });
});
```

`model/twinView.test.ts`:
```ts
import { describe, expect, it } from 'vitest';
import { readTwinView, withTwinView } from './twinView';

describe('twinView', () => {
  it('lee sensor, piso y categoría válidos', () => {
    expect(readTwinView(new URLSearchParams('sensor=acc-t1-sotano&piso=piso-1&categoria=comfort'))).toEqual({
      sensorId: 'acc-t1-sotano', storeyId: 'piso-1', category: 'comfort',
    });
  });
  it('ignora valores inválidos o maliciosos', () => {
    expect(readTwinView(new URLSearchParams('sensor=%3Cx%3E&piso=Piso%201&categoria=hack'))).toEqual({});
    expect(readTwinView(new URLSearchParams(`sensor=${'a'.repeat(65)}&piso=${'a'.repeat(33)}`))).toEqual({});
  });
  it('escribe conservando los demás parámetros y quita los nulos', () => {
    const base = new URLSearchParams('rango=7d&sensor=a');
    const next = withTwinView(base, { storeyId: 'piso-1', category: 'comfort' });
    expect(next.toString()).toBe('rango=7d&sensor=a&piso=piso-1&categoria=comfort');
    expect(withTwinView(next, { storeyId: null, category: null, sensorId: null }).toString()).toBe('rango=7d');
  });
});
```
(`withTwinView` con `sensorId: null` borra `sensor`; ese test espera además que `rango` se conserve porque aquí no se aplica la regla de `withSensorView` de borrar `rango` sin sensor — documentar en el código: la selección de sensor se hace con `useSensorSelection`, no con `withTwinView`; `withTwinView` solo toca `piso`/`categoria`/`sensor` si se le pide.)

`model/twinSources.test.ts`:
```ts
import { describe, expect, it, vi } from 'vitest';
import { TwinLoadError } from './twinErrors';
import { createStaticMappingSource, createStaticModelSource } from './twinSources';

function streamOf(chunks: number[][], headers: Record<string, string> = {}) {
  return new Response(
    new ReadableStream<Uint8Array>({
      start(controller) {
        for (const chunk of chunks) controller.enqueue(new Uint8Array(chunk));
        controller.close();
      },
    }),
    { headers },
  );
}

describe('fuente estática del modelo', () => {
  it('descarga por partes, concatena y avisa el progreso', async () => {
    const fetchFn = vi.fn(async () => streamOf([[1, 2], [3, 4]], { 'content-length': '4' }));
    const source = createStaticModelSource({ url: '/m.ifc', version: 'sample-1', fetchFn });
    const progress: Array<number | null> = [];
    const bytes = await source.load({ onProgress: (f) => progress.push(f) });
    expect([...bytes]).toEqual([1, 2, 3, 4]);
    expect(progress).toEqual([0.5, 1, 1]);
    expect(source.version).toBe('sample-1');
  });
  it('sin content-length el progreso es nulo hasta terminar', async () => {
    const source = createStaticModelSource({ url: '/m.ifc', version: 'v', fetchFn: async () => streamOf([[1], [2]]) });
    const progress: Array<number | null> = [];
    await source.load({ onProgress: (f) => progress.push(f) });
    expect(progress).toEqual([null, null, 1]);
  });
  it('un HTTP de error es un TwinLoadError de descarga', async () => {
    const source = createStaticModelSource({ url: '/m.ifc', version: 'v', fetchFn: async () => new Response('x', { status: 404 }) });
    await expect(source.load()).rejects.toMatchObject({ name: 'TwinLoadError', kind: 'descarga' });
  });
  it('un fallo de red es un TwinLoadError de descarga, pero un abort se propaga tal cual', async () => {
    const network = createStaticModelSource({ url: '/m.ifc', version: 'v', fetchFn: async () => { throw new TypeError('red'); } });
    await expect(network.load()).rejects.toBeInstanceOf(TwinLoadError);
    const controller = new AbortController();
    controller.abort();
    const aborted = createStaticModelSource({
      url: '/m.ifc', version: 'v',
      fetchFn: async () => { throw new DOMException('abortado', 'AbortError'); },
    });
    await expect(aborted.load({ signal: controller.signal })).rejects.toMatchObject({ name: 'AbortError' });
  });
});

describe('fuente estática del mapa', () => {
  const GUID = '0BWBFhgTRGPaWlSyhVgOes';
  it('valida y devuelve el mapa', async () => {
    const body = { model_version: 'sample-1', mappings: [{ sensor_id: 'a', ifc_global_id: GUID, ifc_space: null, zone: 'z' }] };
    const source = createStaticMappingSource({ url: '/m.json', fetchFn: async () => Response.json(body) });
    expect((await source.load()).mappings[0]?.sensor_id).toBe('a');
  });
  it('JSON roto o inválido es un TwinLoadError de mapa', async () => {
    const broken = createStaticMappingSource({ url: '/m.json', fetchFn: async () => new Response('<html>') });
    await expect(broken.load()).rejects.toMatchObject({ kind: 'mapa' });
    const invalid = createStaticMappingSource({ url: '/m.json', fetchFn: async () => Response.json({ nada: 1 }) });
    await expect(invalid.load()).rejects.toMatchObject({ kind: 'mapa' });
  });
});
```

- [ ] **Step 3: Correr y verificar que fallan**

Run: `pnpm --filter @gd/web test -- twin3d/model`
Expected: FAIL — módulos no encontrados.

- [ ] **Step 4: Implementar**

`model/twinErrors.ts`:
```ts
export type TwinErrorKind = 'descarga' | 'mapa' | 'modelo' | 'webgl';

export class TwinLoadError extends Error {
  readonly kind: TwinErrorKind;
  constructor(kind: TwinErrorKind, message: string, options?: { cause?: unknown }) {
    super(message, options);
    this.name = 'TwinLoadError';
    this.kind = kind;
  }
}
```

`model/twinMapping.ts`:
```ts
import { z } from 'zod';

/** GlobalId comprimido de IFC: 22 caracteres. */
const GLOBAL_ID = /^[0-9A-Za-z_$]{22}$/;

const entrySchema = z.object({
  sensor_id: z.string().min(1).max(64),
  ifc_global_id: z.string().regex(GLOBAL_ID).nullable(),
  ifc_space: z.string().nullable(),
  zone: z.string(),
});

export const twinMappingSchema = z
  .object({ model_version: z.string().min(1), mappings: z.array(entrySchema) })
  .refine((value) => new Set(value.mappings.map((m) => m.sensor_id)).size === value.mappings.length, {
    message: 'sensor_id repetido en el mapa',
  });

export type TwinMapping = z.infer<typeof twinMappingSchema>;

export function parseTwinMapping(raw: unknown): TwinMapping {
  return twinMappingSchema.parse(raw);
}

export interface SensorRef {
  sensor_id: string;
  name: string;
  zone: string;
  category: 'structural' | 'consumption' | 'comfort';
}
export interface LocatedSensor {
  sensorId: string;
  guid: string;
}
export type UnlocatedReason = 'sin-mapa' | 'sin-elemento' | 'version';
export interface UnlocatedSensor {
  sensorId: string;
  name: string;
  zone: string;
  reason: UnlocatedReason;
}

/** Cruza los sensores con el mapa. `ifc_space` aún no se usa: los espacios IFC no tienen geometría visible. */
export function locateSensors(input: {
  mapping: TwinMapping | null;
  modelVersion: string;
  sensors: readonly SensorRef[];
  foundGuids?: ReadonlySet<string>;
}): { located: LocatedSensor[]; unlocated: UnlocatedSensor[]; versionMismatch: boolean } {
  const { mapping, modelVersion, sensors, foundGuids } = input;
  const versionMismatch = mapping !== null && mapping.model_version !== modelVersion;
  const guidBySensor = new Map<string, string | null>(
    mapping && !versionMismatch ? mapping.mappings.map((m) => [m.sensor_id, m.ifc_global_id]) : [],
  );
  const located: LocatedSensor[] = [];
  const unlocated: UnlocatedSensor[] = [];
  for (const sensor of sensors) {
    const base = { sensorId: sensor.sensor_id, name: sensor.name, zone: sensor.zone };
    const guid = guidBySensor.get(sensor.sensor_id) ?? null;
    if (versionMismatch) unlocated.push({ ...base, reason: 'version' });
    else if (guid === null) unlocated.push({ ...base, reason: 'sin-mapa' });
    else if (foundGuids && !foundGuids.has(guid)) unlocated.push({ ...base, reason: 'sin-elemento' });
    else located.push({ sensorId: sensor.sensor_id, guid });
  }
  unlocated.sort((a, b) => a.name.localeCompare(b.name, 'es'));
  return { located, unlocated, versionMismatch };
}
```
(`located` conserva el orden de `sensors`; el test de "ubica los mapeados" lo pasa en orden a, b.)

`model/statusStyle.ts`:
```ts
import type { SensorStatus, StatusLevel } from '@gd/domain';

export type TwinStyleKey = StatusLevel | 'UNKNOWN';
export const UNKNOWN_LABEL = 'Estado no disponible';

export interface TwinStyle {
  color: string;
  opacity: number;
  transparent: boolean;
}

/** Colores del 3D (hex fijos: WebGL no lee variables CSS). OFFLINE = gris semitransparente (spec §10.4). */
export const TWIN_STYLE: Record<TwinStyleKey, TwinStyle> = {
  CRITICAL: { color: '#d92d20', opacity: 1, transparent: false },
  WARNING: { color: '#f79009', opacity: 1, transparent: false },
  INFO: { color: '#2e90fa', opacity: 1, transparent: false },
  OK: { color: '#12b76a', opacity: 1, transparent: false },
  OFFLINE: { color: '#667085', opacity: 0.35, transparent: true },
  UNKNOWN: { color: '#98a2b3', opacity: 1, transparent: false },
};

/** Sin estado fiable (alertas sin cargar) el sensor nunca se pinta como Normal. */
export function styleKeyFor(status: SensorStatus | undefined): TwinStyleKey {
  return status ? status.level : 'UNKNOWN';
}
```

`model/visibility.ts`:
```ts
/** Ids visibles: el piso aislado (o todo) menos los nodos de sensor ocultos por el filtro de categoría. */
export function computeVisibleIds(input: {
  allIds: readonly number[];
  hiddenNodeIds: ReadonlySet<number>;
  storeyIds: ReadonlySet<number> | null;
}): number[] {
  const { allIds, hiddenNodeIds, storeyIds } = input;
  return allIds.filter((id) => (storeyIds === null || storeyIds.has(id)) && !hiddenNodeIds.has(id));
}
```

`model/storeyId.ts`:
```ts
export function slugify(name: string): string {
  return name
    .normalize('NFD')
    .replace(/[̀-ͯ]/g, '')
    .toLowerCase()
    .replace(/[^a-z0-9]+/g, '-')
    .replace(/^-+|-+$/g, '');
}
```

`model/twinView.ts`:
```ts
export type TwinCategory = 'structural' | 'consumption' | 'comfort';
const CATEGORIES: readonly string[] = ['structural', 'consumption', 'comfort'];
const SENSOR_ID = /^[A-Za-z0-9_-]{1,64}$/;
const STOREY_ID = /^[a-z0-9-]{1,32}$/;

export interface TwinView {
  sensorId?: string;
  storeyId?: string;
  category?: TwinCategory;
}

export function readTwinView(params: URLSearchParams): TwinView {
  const view: TwinView = {};
  const sensorId = params.get('sensor');
  if (sensorId !== null && SENSOR_ID.test(sensorId)) view.sensorId = sensorId;
  const storeyId = params.get('piso');
  if (storeyId !== null && STOREY_ID.test(storeyId)) view.storeyId = storeyId;
  const category = params.get('categoria');
  if (category !== null && CATEGORIES.includes(category)) view.category = category as TwinCategory;
  return view;
}

/** Cambia `piso`, `categoria` o `sensor` conservando el resto (p. ej. `rango` del panel). `null` borra. */
export function withTwinView(
  params: URLSearchParams,
  patch: { sensorId?: string | null; storeyId?: string | null; category?: TwinCategory | null },
): URLSearchParams {
  const next = new URLSearchParams(params);
  const apply = (key: string, value: string | null | undefined) => {
    if (value === null) next.delete(key);
    else if (value !== undefined) next.set(key, value);
  };
  apply('sensor', patch.sensorId);
  apply('piso', patch.storeyId);
  apply('categoria', patch.category);
  return next;
}
```

`model/twinSources.ts`:
```ts
import { TwinLoadError } from './twinErrors';
import { parseTwinMapping, type TwinMapping } from './twinMapping';

type FetchFn = (input: string, init?: { signal?: AbortSignal }) => Promise<Response>;
const defaultFetch: FetchFn = (input, init) => fetch(input, init);

/** Origen del modelo: hoy un activo estático; mañana un endpoint (spec §10.4). */
export interface ModelSource {
  version: string;
  load(options?: { signal?: AbortSignal; onProgress?: (fraction: number | null) => void }): Promise<Uint8Array>;
}
/** Origen del mapa sensor → elemento: hoy `twin-mapping.json`; mañana la API. */
export interface MappingSource {
  load(signal?: AbortSignal): Promise<TwinMapping>;
}

async function request(fetchFn: FetchFn, url: string, signal: AbortSignal | undefined, kind: 'descarga' | 'mapa', what: string) {
  let response: Response;
  try {
    response = await fetchFn(url, { signal });
  } catch (error) {
    if (signal?.aborted || (error instanceof DOMException && error.name === 'AbortError')) throw error;
    throw new TwinLoadError(kind, `No se pudo descargar ${what}.`, { cause: error });
  }
  if (!response.ok) throw new TwinLoadError(kind, `No se pudo descargar ${what} (HTTP ${response.status}).`);
  return response;
}

export function createStaticModelSource(config: { url: string; version: string; fetchFn?: FetchFn }): ModelSource {
  const fetchFn = config.fetchFn ?? defaultFetch;
  return {
    version: config.version,
    async load({ signal, onProgress } = {}) {
      const response = await request(fetchFn, config.url, signal, 'descarga', 'el modelo 3D');
      const total = Number(response.headers.get('content-length')) || 0;
      const reader = response.body?.getReader();
      if (!reader) {
        const bytes = new Uint8Array(await response.arrayBuffer());
        onProgress?.(1);
        return bytes;
      }
      const chunks: Uint8Array[] = [];
      let received = 0;
      for (;;) {
        const { done, value } = await reader.read();
        if (done) break;
        chunks.push(value);
        received += value.byteLength;
        onProgress?.(total > 0 ? Math.min(1, received / total) : null);
      }
      const bytes = new Uint8Array(received);
      let offset = 0;
      for (const chunk of chunks) {
        bytes.set(chunk, offset);
        offset += chunk.byteLength;
      }
      onProgress?.(1);
      return bytes;
    },
  };
}

export function createStaticMappingSource(config: { url: string; fetchFn?: FetchFn }): MappingSource {
  const fetchFn = config.fetchFn ?? defaultFetch;
  return {
    async load(signal) {
      const response = await request(fetchFn, config.url, signal, 'mapa', 'el mapa de sensores');
      try {
        return parseTwinMapping(await response.json());
      } catch (error) {
        throw new TwinLoadError('mapa', 'El mapa de sensores no es válido.', { cause: error });
      }
    },
  };
}
```

- [ ] **Step 5: Correr y verificar que pasan**

Run: `pnpm --filter @gd/web test -- twin3d; pnpm --filter @gd/web typecheck; pnpm lint`
Expected: PASS. Si `Response.json` o `ReadableStream` no existen en el entorno jsdom de Vitest, usar los de Node vía `import { Response } from 'undici'` solo en el test; anotarlo.

- [ ] **Step 6: Commit**

```
git add apps/web/package.json apps/web/src/features/twin3d/model pnpm-lock.yaml
git commit -m "feat(web): mapa sensor-elemento, estilos de estado, visibilidad, URL y fuentes del gemelo 3D"
```

---

### Task 4: Motor 3D, ruta diferida y carga con estados de error

**Files:**
- Create: `apps/web/src/features/twin3d/engine/twinEngine.ts`, `engine/createTwinEngine.ts`, `twinEnvironment.tsx`, `useWebGLSupport.ts`, `useMediaQuery.ts`, `useTwinScene.ts`, `Twin3DPage.tsx`, `TwinViewport.tsx`, `TwinFallback.tsx`, `Twin3D.module.css`, `test/fakeTwinEngine.ts`, `Twin3DPage.test.tsx`, `useWebGLSupport.test.ts`
- Create: `apps/web/e2e/twin3d.spec.ts`
- Modify: `apps/web/src/app/routes.tsx`, `apps/web/src/app/routes.test.tsx` (si asumía el marcador)

**Interfaces:**
- Consumes: Task 3 (`ModelSource`, `MappingSource`, `TwinLoadError`, `TwinStyleKey`, `TWIN_STYLE`, `computeVisibleIds`, `slugify`); `useSession`; `RequireRole`.
- Produces:
  - `interface TwinEngine { load(bytes, onProgress?): Promise<TwinModelInfo>; resolveElements(guids): Promise<ReadonlySet<string>>; setStatuses(entries: ReadonlyMap<string, TwinStyleKey>): Promise<void>; setVisibility(v: TwinVisibility): Promise<void>; focus(guid: string | null, options: { pulse: boolean; animate: boolean }): Promise<void>; pick(clientX, clientY): Promise<string | null>; onContextLost(listener: () => void): void; dispose(): void }`; `TwinModelInfo { storeys: { id: string; name: string }[] }`; `TwinVisibility { storeyId: string | null; hiddenGuids: ReadonlySet<string> }`; `TwinEngineOptions { workerUrl; wasmPath; background }`; `type TwinEngineFactory = (container: HTMLElement, options: TwinEngineOptions) => Promise<TwinEngine>`
  - `createTwinEngine: TwinEngineFactory` (único archivo que importa `three`/`@thatopen`)
  - `TwinEnvironment { engineFactory; engineOptions(): TwinEngineOptions; modelSource; mappingSource; webglSupported(): boolean }`, `TwinEnvironmentProvider`, `useTwinEnvironment()`, `defaultTwinEnvironment`
  - `useWebGLSupport`/`detectWebGL(): boolean`; `useMediaQuery(query): boolean` (verdadero si no hay `matchMedia`)
  - `useTwinScene(containerRef, enabled)` → `{ scene: TwinSceneState; retry(): void }` con `TwinSceneState = { phase: 'loading'; step: 'descarga' | 'procesamiento'; progress: number | null } | { phase: 'ready'; engine; info; mapping: TwinMapping | null; mappingFailed: boolean; foundGuids: ReadonlySet<string> } | { phase: 'error'; kind: TwinErrorKind; message: string }`
  - `Twin3DPage` (`export default`); atributos de prueba en el contenedor: `data-twin-state` (`loading|ready|error`), `data-located-sensors`.
  - `createFakeTwinEngine(options?)`: motor falso que registra `calls: Array<{ method: string; args: unknown[] }>`, con `foundGuids`, `storeys`, `pickResult`, `failLoad` configurables.

- [ ] **Step 1: Escribir los tests que fallan**

`src/features/twin3d/useWebGLSupport.test.ts`:
```ts
import { afterEach, describe, expect, it, vi } from 'vitest';
import { detectWebGL } from './useWebGLSupport';

afterEach(() => vi.unstubAllGlobals());

describe('detectWebGL', () => {
  it('en jsdom (sin WebGL) es falso y no escribe ruido en consola', () => {
    const error = vi.spyOn(console, 'error');
    expect(detectWebGL()).toBe(false);
    expect(error).not.toHaveBeenCalled();
  });
  it('es verdadero si el navegador crea un contexto', () => {
    vi.stubGlobal('WebGL2RenderingContext', class {});
    vi.spyOn(HTMLCanvasElement.prototype, 'getContext').mockReturnValue({} as RenderingContext);
    expect(detectWebGL()).toBe(true);
  });
  it('es falso si crear el contexto falla o devuelve null', () => {
    vi.stubGlobal('WebGL2RenderingContext', class {});
    vi.spyOn(HTMLCanvasElement.prototype, 'getContext').mockReturnValue(null);
    expect(detectWebGL()).toBe(false);
    vi.spyOn(HTMLCanvasElement.prototype, 'getContext').mockImplementation(() => {
      throw new Error('boom');
    });
    expect(detectWebGL()).toBe(false);
  });
});
```

`src/features/twin3d/test/fakeTwinEngine.ts`:
```ts
import type { TwinStyleKey } from '../model/statusStyle';
import type { TwinEngine, TwinModelInfo, TwinVisibility } from '../engine/twinEngine';

export interface FakeEngineOptions {
  storeys?: TwinModelInfo['storeys'];
  /** Si se define, solo estos GlobalId "existen" en el modelo. */
  foundGuids?: ReadonlySet<string>;
  pickResult?: string | null;
  failLoad?: boolean;
}
export interface FakeTwinEngine extends TwinEngine {
  calls: Array<{ method: string; args: unknown[] }>;
  disposed: boolean;
  loseContext(): void;
  last<T>(method: string): T | undefined;
}

export function createFakeTwinEngine(options: FakeEngineOptions = {}): FakeTwinEngine {
  const calls: FakeTwinEngine['calls'] = [];
  let contextLost: (() => void) | null = null;
  const record = (method: string, ...args: unknown[]) => calls.push({ method, args });
  const engine: FakeTwinEngine = {
    calls,
    disposed: false,
    loseContext: () => contextLost?.(),
    last: <T,>(method: string) => calls.filter((c) => c.method === method).at(-1)?.args[0] as T | undefined,
    async load(bytes, onProgress) {
      record('load', bytes.byteLength);
      onProgress?.(1);
      if (options.failLoad) throw new Error('IFC inválido');
      return { storeys: options.storeys ?? [{ id: 'sotano', name: 'Sótano' }, { id: 'piso-1', name: 'Piso 1' }, { id: 'cubierta', name: 'Cubierta' }] };
    },
    async resolveElements(guids) {
      record('resolveElements', guids);
      return options.foundGuids ?? new Set(guids);
    },
    async setStatuses(entries: ReadonlyMap<string, TwinStyleKey>) {
      record('setStatuses', new Map(entries));
    },
    async setVisibility(visibility: TwinVisibility) {
      record('setVisibility', visibility);
    },
    async focus(guid, focusOptions) {
      record('focus', guid, focusOptions);
    },
    async pick(x, y) {
      record('pick', x, y);
      return options.pickResult ?? null;
    },
    onContextLost(listener) {
      contextLost = listener;
    },
    dispose() {
      engine.disposed = true;
      record('dispose');
    },
  };
  return engine;
}
```

`src/features/twin3d/Twin3DPage.test.tsx` (casos de esta tarea; las Tasks 5–7 añaden más):
```tsx
import { screen, waitFor } from '@testing-library/react';
import userEvent from '@testing-library/user-event';
import { StrictMode } from 'react';
import { describe, expect, it, vi } from 'vitest';
import { createTestServices, loginAs, renderInApp } from '../../test/renderApp';
import { TwinLoadError } from './model/twinErrors';
import { createStaticMappingSource } from './model/twinSources';
import Twin3DPage from './Twin3DPage';
import { TwinEnvironmentProvider, defaultTwinEnvironment, type TwinEnvironment } from './twinEnvironment';
import { createFakeTwinEngine, type FakeEngineOptions, type FakeTwinEngine } from './test/fakeTwinEngine';

const GUID_ACC = '0BWBFhgTRGPaWlSyhVgOes';
const mappingBody = {
  model_version: 'sample-1',
  mappings: [{ sensor_id: 'acc-t1-sotano', ifc_global_id: GUID_ACC, ifc_space: null, zone: 'Sótano Torre 1' }],
};

function twinEnv(overrides: Partial<TwinEnvironment> = {}, engineOptions: FakeEngineOptions = {}) {
  const engines: FakeTwinEngine[] = [];
  const env: TwinEnvironment = {
    ...defaultTwinEnvironment,
    webglSupported: () => true,
    engineFactory: async () => {
      const engine = createFakeTwinEngine(engineOptions);
      engines.push(engine);
      return engine;
    },
    modelSource: { version: 'sample-1', load: async () => new Uint8Array([1, 2, 3]) },
    mappingSource: createStaticMappingSource({ url: '/m.json', fetchFn: async () => Response.json(mappingBody) }),
    ...overrides,
  };
  return { env, engines };
}

async function renderTwin(env: TwinEnvironment, route = '/gemelo', who: 'admin' | 'residente' = 'admin') {
  const services = createTestServices();
  await loginAs(services, who);
  renderInApp(
    services,
    <TwinEnvironmentProvider value={env}>
      <Twin3DPage />
    </TwinEnvironmentProvider>,
    route,
  );
  return services;
}

describe('Gemelo 3D — carga y fallbacks', () => {
  it('carga el modelo, ubica los sensores y queda listo', async () => {
    const { env, engines } = twinEnv();
    await renderTwin(env);
    expect(screen.getByRole('heading', { name: 'Gemelo 3D', level: 1 })).toBeInTheDocument();
    const viewport = await screen.findByRole('img', { name: /Modelo 3D de las zonas comunes/ });
    await waitFor(() => expect(viewport).toHaveAttribute('data-twin-state', 'ready'));
    expect(engines).toHaveLength(1);
    expect(engines[0]?.calls.map((c) => c.method)).toEqual(expect.arrayContaining(['load', 'resolveElements']));
    expect(engines[0]?.last<string[]>('resolveElements')).toEqual([GUID_ACC]);
  });

  it('sin WebGL muestra el plan B con enlace a la tabla y no descarga nada', async () => {
    const modelLoad = vi.fn(async () => new Uint8Array());
    const { env, engines } = twinEnv({ webglSupported: () => false, modelSource: { version: 'sample-1', load: modelLoad } });
    await renderTwin(env);
    expect(await screen.findByText('El visor 3D no está disponible en este dispositivo')).toBeInTheDocument();
    expect(screen.getByRole('link', { name: 'Ver la tabla de sensores' })).toHaveAttribute('href', '/sensores');
    expect(modelLoad).not.toHaveBeenCalled();
    expect(engines).toHaveLength(0);
  });

  it('en pantalla angosta dice "Disponible en tablet o escritorio" y no descarga nada', async () => {
    vi.stubGlobal('matchMedia', (query: string) => ({ matches: false, media: query, addEventListener() {}, removeEventListener() {} }));
    const modelLoad = vi.fn(async () => new Uint8Array());
    const { env } = twinEnv({ modelSource: { version: 'sample-1', load: modelLoad } });
    await renderTwin(env);
    expect(await screen.findByText('Disponible en tablet o escritorio')).toBeInTheDocument();
    expect(modelLoad).not.toHaveBeenCalled();
    vi.unstubAllGlobals();
  });

  it('si falla la descarga muestra el error y "Reintentar" vuelve a cargar', async () => {
    let attempts = 0;
    const { env } = twinEnv({
      modelSource: {
        version: 'sample-1',
        load: async () => {
          attempts += 1;
          if (attempts === 1) throw new TwinLoadError('descarga', 'No se pudo descargar el modelo 3D.');
          return new Uint8Array([1]);
        },
      },
    });
    await renderTwin(env);
    expect(await screen.findByRole('alert')).toHaveTextContent('No se pudo descargar el modelo 3D.');
    expect(screen.getByRole('link', { name: 'Ver la tabla de sensores' })).toBeInTheDocument();
    await userEvent.click(screen.getByRole('button', { name: 'Reintentar' }));
    await waitFor(() => expect(screen.getByRole('img', { name: /Modelo 3D/ })).toHaveAttribute('data-twin-state', 'ready'));
    expect(attempts).toBe(2);
  });

  it('un IFC que el motor no puede procesar es un error de modelo, no una pantalla en blanco', async () => {
    const { env, engines } = twinEnv({}, { failLoad: true });
    await renderTwin(env);
    expect(await screen.findByRole('alert')).toHaveTextContent('El archivo del modelo 3D no se pudo procesar.');
    expect(engines[0]?.disposed).toBe(true);
  });

  it('si el mapa falla, el modelo se muestra igual y se avisa', async () => {
    const { env } = twinEnv({ mappingSource: { load: async () => { throw new TwinLoadError('mapa', 'x'); } } });
    await renderTwin(env);
    await waitFor(() => expect(screen.getByRole('img', { name: /Modelo 3D/ })).toHaveAttribute('data-twin-state', 'ready'));
    expect(screen.getByText(/No se pudo cargar el mapa de sensores/)).toBeInTheDocument();
  });

  it('desmontar libera el motor (también con StrictMode)', async () => {
    const { env, engines } = twinEnv();
    const services = createTestServices();
    await loginAs(services, 'admin');
    const { unmount } = renderInApp(
      services,
      <StrictMode>
        <TwinEnvironmentProvider value={env}>
          <Twin3DPage />
        </TwinEnvironmentProvider>
      </StrictMode>,
      '/gemelo',
    );
    await waitFor(() => expect(screen.getByRole('img', { name: /Modelo 3D/ })).toHaveAttribute('data-twin-state', 'ready'));
    unmount();
    await waitFor(() => expect(engines.every((e) => e.disposed)).toBe(true));
  });
});
```
(`renderInApp` devuelve el resultado de `render`; si hoy no lo hace, ajustar el helper para devolverlo. Los helpers `twinEnv` y `renderTwin` viven en este archivo y los reutilizan los `describe` que añaden las Tasks 5–7: **al agregarlos, ampliar el bloque de imports** del archivo con lo que cada bloque cite (`http`/`HttpResponse` de `msw`, `resetDb`, `emitMockAlert`, `server`, `fireEvent`, `within`, `parseTwinMapping`, el JSON de `public/models/twin-mapping.json`, etc.); un import sin uso rompe el lint.)

- [ ] **Step 2: Correr y verificar que fallan**

Run: `pnpm --filter @gd/web test -- twin3d`
Expected: FAIL — módulos no encontrados.

- [ ] **Step 3: Interfaz del motor y entorno**

`engine/twinEngine.ts`:
```ts
import type { TwinStyleKey } from '../model/statusStyle';

export interface TwinStoreyInfo {
  id: string;
  name: string;
}
export interface TwinModelInfo {
  storeys: TwinStoreyInfo[];
}
export interface TwinVisibility {
  /** Piso aislado, o null para todos. Un id desconocido se trata como null. */
  storeyId: string | null;
  /** Sensores (por GlobalId) que se ocultan, p. ej. por el filtro de categoría. */
  hiddenGuids: ReadonlySet<string>;
}
export interface TwinEngineOptions {
  workerUrl: string;
  wasmPath: string;
  background: string;
}

/** Lo único que la UI conoce del visor: ni Three.js ni @thatopen salen de `createTwinEngine.ts`. */
export interface TwinEngine {
  load(bytes: Uint8Array, onProgress?: (fraction: number) => void): Promise<TwinModelInfo>;
  /** GlobalId que realmente existen como elemento en el modelo cargado. */
  resolveElements(guids: readonly string[]): Promise<ReadonlySet<string>>;
  setStatuses(entries: ReadonlyMap<string, TwinStyleKey>): Promise<void>;
  setVisibility(visibility: TwinVisibility): Promise<void>;
  focus(guid: string | null, options: { pulse: boolean; animate: boolean }): Promise<void>;
  /** Coordenadas de cliente (viewport). Devuelve el GlobalId del sensor bajo el cursor o null. */
  pick(clientX: number, clientY: number): Promise<string | null>;
  onContextLost(listener: () => void): void;
  dispose(): void;
}

export type TwinEngineFactory = (container: HTMLElement, options: TwinEngineOptions) => Promise<TwinEngine>;
```

`useWebGLSupport.ts`:
```ts
/** Comprueba WebGL sin crear un canvas en jsdom (que escribiría un error en consola). */
export function detectWebGL(): boolean {
  if (typeof WebGL2RenderingContext === 'undefined' && typeof WebGLRenderingContext === 'undefined') return false;
  try {
    const canvas = document.createElement('canvas');
    return Boolean(canvas.getContext('webgl2') ?? canvas.getContext('webgl'));
  } catch {
    return false;
  }
}
```

`useMediaQuery.ts`:
```ts
import { useEffect, useState } from 'react';

/** Verdadero si el navegador no soporta `matchMedia` (se asume pantalla amplia y sin preferencias). */
export function useMediaQuery(query: string, fallback = true): boolean {
  const get = () => (typeof window.matchMedia === 'function' ? window.matchMedia(query).matches : fallback);
  const [matches, setMatches] = useState(get);
  useEffect(() => {
    if (typeof window.matchMedia !== 'function') return;
    const list = window.matchMedia(query);
    const onChange = () => setMatches(list.matches);
    onChange();
    list.addEventListener('change', onChange);
    return () => list.removeEventListener('change', onChange);
  }, [query]);
  return matches;
}
```

`twinEnvironment.tsx`:
```tsx
import { createContext, useContext, type ReactNode } from 'react';
import type { TwinEngineFactory, TwinEngineOptions } from './engine/twinEngine';
import { createStaticMappingSource, createStaticModelSource, type MappingSource, type ModelSource } from './model/twinSources';
import { detectWebGL } from './useWebGLSupport';

export interface TwinEnvironment {
  engineFactory: TwinEngineFactory;
  engineOptions(): TwinEngineOptions;
  modelSource: ModelSource;
  mappingSource: MappingSource;
  webglSupported(): boolean;
}

function readBackground(): string {
  const value = getComputedStyle(document.documentElement).getPropertyValue('--bg').trim();
  return value || '#f6f7f9';
}

/** El motor real se importa de forma diferida: Three.js y web-ifc nunca entran al arranque. */
export const defaultTwinEnvironment: TwinEnvironment = {
  engineFactory: async (container, options) => (await import('./engine/createTwinEngine')).createTwinEngine(container, options),
  engineOptions: () => ({ workerUrl: '/3d/fragments-worker.mjs', wasmPath: '/3d/', background: readBackground() }),
  modelSource: createStaticModelSource({ url: '/models/sample-1.ifc', version: 'sample-1' }),
  mappingSource: createStaticMappingSource({ url: '/models/twin-mapping.json' }),
  webglSupported: detectWebGL,
};

const TwinEnvironmentContext = createContext<TwinEnvironment>(defaultTwinEnvironment);
export const TwinEnvironmentProvider = TwinEnvironmentContext.Provider;
export function useTwinEnvironment(): TwinEnvironment {
  return useContext(TwinEnvironmentContext);
}
```
(El import de `ReactNode` de la primera línea sobra: quitarlo, solo se usa `createContext` y `useContext`.)

- [ ] **Step 4: El motor real**

`engine/createTwinEngine.ts` (único archivo que importa `three` y `@thatopen/*`; API verificada en Chromium):
```ts
import * as OBC from '@thatopen/components';
import * as FRAGS from '@thatopen/fragments';
import * as THREE from 'three';
import { TWIN_STYLE, type TwinStyleKey } from '../model/statusStyle';
import { slugify } from '../model/storeyId';
import { computeVisibleIds } from '../model/visibility';
import type { TwinEngine, TwinEngineFactory, TwinModelInfo, TwinVisibility } from './twinEngine';

const PULSE_COLOR = '#ffffff';
const PULSE_STEPS = 6;
const PULSE_INTERVAL_MS = 380;

function material(style: { color: string; opacity: number; transparent: boolean }): FRAGS.MaterialDefinition {
  return {
    color: new THREE.Color(style.color),
    renderedFaces: FRAGS.RenderedFaces.TWO,
    opacity: style.opacity,
    transparent: style.transparent,
  };
}

function attributeText(item: FRAGS.ItemData | undefined, key: string): string | null {
  const attribute: unknown = item?.[key];
  if (typeof attribute === 'object' && attribute !== null && 'value' in attribute && typeof attribute.value === 'string') {
    return attribute.value;
  }
  return null;
}

const sleep = (ms: number) => new Promise<void>((resolve) => setTimeout(resolve, ms));

export const createTwinEngine: TwinEngineFactory = async (container, options) => {
  const components = new OBC.Components();
  const worlds = components.get(OBC.Worlds);
  const world = worlds.create<OBC.SimpleScene, OBC.SimpleCamera, OBC.SimpleRenderer>();
  world.scene = new OBC.SimpleScene(components);
  world.renderer = new OBC.SimpleRenderer(components, container);
  world.camera = new OBC.SimpleCamera(components);
  components.init();
  world.scene.setup();
  world.scene.three.background = new THREE.Color(options.background);

  const fragments = components.get(OBC.FragmentsManager);
  fragments.init(options.workerUrl); // worker local: nunca unpkg
  world.camera.controls.addEventListener('update', () => fragments.core.update());
  fragments.list.onItemSet.add(({ value: model }) => {
    model.useCamera(world.camera.three);
    world.scene.three.add(model.object);
    fragments.core.update(true);
  });

  const canvas = world.renderer.three.domElement;
  let contextLostListener: (() => void) | null = null;
  const onContextLost = (event: Event) => {
    event.preventDefault();
    contextLostListener?.();
  };
  canvas.addEventListener('webglcontextlost', onContextLost);

  let model: FRAGS.FragmentsModel | null = null;
  let allIds: number[] = [];
  const localByGuid = new Map<string, number>();
  const guidByLocal = new Map<number, string>();
  const storeyChildren = new Map<string, Set<number>>();
  const applied = new Map<number, TwinStyleKey>();
  let pulseToken = 0;
  let disposed = false;
  let queue: Promise<unknown> = Promise.resolve();

  /** Las operaciones sobre el modelo se serializan: cambiar de piso o filtro en ráfaga no se pisa. */
  const enqueue = <T,>(task: () => Promise<T>): Promise<T> => {
    const next = queue.then(() => (disposed ? (undefined as T) : task()));
    queue = next.catch(() => undefined);
    return next;
  };

  const highlight = (key: TwinStyleKey | 'PULSE', ids: Set<number>) => {
    if (!model || ids.size === 0) return Promise.resolve();
    const style = key === 'PULSE' ? { color: PULSE_COLOR, opacity: 1, transparent: false } : TWIN_STYLE[key];
    return fragments.highlight(material(style), { [model.modelId]: ids });
  };

  const paintAll = async () => {
    if (!model) return;
    await fragments.resetHighlight();
    const groups = new Map<TwinStyleKey, Set<number>>();
    for (const [id, key] of applied) {
      const group = groups.get(key) ?? new Set<number>();
      group.add(id);
      groups.set(key, group);
    }
    for (const [key, ids] of groups) await highlight(key, ids);
    await fragments.core.update(true);
  };

  const frame = async (box: THREE.Box3, animate: boolean) => {
    const center = box.getCenter(new THREE.Vector3());
    const distance = Math.max(8, box.getSize(new THREE.Vector3()).length() * 0.9);
    await world.camera.controls.setLookAt(
      center.x + distance, center.y + distance * 0.7, center.z + distance, center.x, center.y, center.z, animate,
    );
  };

  const engine: TwinEngine = {
    async load(bytes, onProgress) {
      const loader = components.get(OBC.IfcLoader);
      // autoSetWasm descargaría web-ifc.wasm desde unpkg: se apunta al WASM local.
      await loader.setup({ autoSetWasm: false, wasm: { path: options.wasmPath, absolute: true } });
      const loaded = await loader.load(bytes, true, 'gemelo', {
        processData: { progressCallback: (progress) => onProgress?.(Math.min(1, Math.max(0, progress))) },
      });
      model = loaded;
      allIds = await loaded.getItemsIdsWithGeometry();

      const categories = await loaded.getItemsOfCategories([/IFCBUILDINGSTOREY/]);
      const storeyIds = categories['IFCBUILDINGSTOREY'] ?? [];
      const data = await loaded.getItemsData(storeyIds, { attributesDefault: true });
      const storeys: TwinModelInfo['storeys'] = [];
      for (const [index, localId] of storeyIds.entries()) {
        const name = attributeText(data[index], 'Name') ?? `Piso ${index + 1}`;
        const id = slugify(name) || `piso-${index + 1}`;
        storeys.push({ id, name });
        storeyChildren.set(id, new Set(await loaded.getItemsChildren([localId])));
      }

      const boxes = await loaded.getBoxes(allIds);
      const all = new THREE.Box3();
      for (const box of boxes) all.union(box);
      if (!all.isEmpty()) await frame(all, false);
      await fragments.core.update(true);
      return { storeys };
    },

    async resolveElements(guids) {
      if (!model) return new Set();
      const ids = await model.getLocalIdsByGuids([...guids]);
      const found = new Set<string>();
      guids.forEach((guid, index) => {
        const id = ids[index];
        if (id === null || id === undefined) return;
        localByGuid.set(guid, id);
        guidByLocal.set(id, guid);
        found.add(guid);
      });
      return found;
    },

    setStatuses(entries) {
      return enqueue(async () => {
        applied.clear();
        for (const [guid, key] of entries) {
          const id = localByGuid.get(guid);
          if (id !== undefined) applied.set(id, key);
        }
        await paintAll();
      });
    },

    setVisibility(visibility) {
      return enqueue(async () => {
        if (!model) return;
        const hiddenNodeIds = new Set<number>();
        for (const guid of visibility.hiddenGuids) {
          const id = localByGuid.get(guid);
          if (id !== undefined) hiddenNodeIds.add(id);
        }
        const storeyIds = visibility.storeyId ? (storeyChildren.get(visibility.storeyId) ?? null) : null;
        const visible = computeVisibleIds({ allIds, hiddenNodeIds, storeyIds });
        await model.setVisible(undefined, false);
        await model.setVisible(visible, true);
        await paintAll(); // por si ocultar/mostrar limpia los colores
      });
    },

    async focus(guid, { pulse, animate }) {
      pulseToken += 1;
      const token = pulseToken;
      if (guid === null || !model) return;
      const id = localByGuid.get(guid);
      if (id === undefined) return;
      const [box] = await model.getBoxes([id]);
      if (box) await frame(box, animate);
      if (!pulse) return;
      const key = applied.get(id) ?? 'UNKNOWN';
      for (let step = 0; step < PULSE_STEPS && token === pulseToken && !disposed; step += 1) {
        await enqueue(() => highlight(step % 2 === 0 ? 'PULSE' : key, new Set([id])).then(() => fragments.core.update(true)));
        await sleep(PULSE_INTERVAL_MS);
      }
      await enqueue(() => highlight(key, new Set([id])).then(() => fragments.core.update(true)));
    },

    async pick(clientX, clientY) {
      if (!model) return null;
      const hit = await fragments.raycast({
        camera: world.camera.three,
        mouse: new THREE.Vector2(clientX, clientY), // coordenadas de cliente (viewport)
        dom: canvas,
      });
      return hit ? (guidByLocal.get(hit.localId) ?? null) : null;
    },

    onContextLost(listener) {
      contextLostListener = listener;
    },

    dispose() {
      if (disposed) return;
      disposed = true;
      pulseToken += 1;
      canvas.removeEventListener('webglcontextlost', onContextLost);
      try {
        world.renderer.three.forceContextLoss(); // libera el contexto WebGL ya (el navegador limita ~16)
      } catch {
        // el contexto ya estaba perdido
      }
      components.dispose();
      container.replaceChildren();
    },
  };
  return engine;
};
```
Notas para quien implemente: (1) si `tsc` objeta algún tipo de `@thatopen` (p. ej. `onItemSet` o `ItemData`), ajustar el tipo **sin** `any`; (2) si `world.renderer.three.forceContextLoss` no existe en la versión de tipos, usar `world.renderer.three.getContext().getExtension('WEBGL_lose_context')?.loseContext()`; (3) el import de tipo `TwinVisibility` solo se usa si se anota algún parámetro con él: quitarlo si queda sin uso.

- [ ] **Step 5: Hook de carga, página, fallbacks y ruta**

`useTwinScene.ts`:
```ts
import { useEffect, useState, type RefObject } from 'react';
import type { TwinEngine, TwinModelInfo } from './engine/twinEngine';
import { TwinLoadError, type TwinErrorKind } from './model/twinErrors';
import type { TwinMapping } from './model/twinMapping';
import { useTwinEnvironment } from './twinEnvironment';

export type TwinSceneState =
  | { phase: 'loading'; step: 'descarga' | 'procesamiento'; progress: number | null }
  | {
      phase: 'ready';
      engine: TwinEngine;
      info: TwinModelInfo;
      mapping: TwinMapping | null;
      mappingFailed: boolean;
      foundGuids: ReadonlySet<string>;
    }
  | { phase: 'error'; kind: TwinErrorKind; message: string };

const LOADING: TwinSceneState = { phase: 'loading', step: 'descarga', progress: null };

export function useTwinScene(containerRef: RefObject<HTMLDivElement | null>, enabled: boolean) {
  const env = useTwinEnvironment();
  const [attempt, setAttempt] = useState(0);
  const [scene, setScene] = useState<TwinSceneState>(LOADING);

  useEffect(() => {
    const container = containerRef.current;
    if (!enabled || !container) return;
    let disposed = false;
    let engine: TwinEngine | null = null;
    const controller = new AbortController();
    setScene(LOADING);

    const run = async () => {
      try {
        const [bytes, mappingResult] = await Promise.all([
          env.modelSource.load({
            signal: controller.signal,
            onProgress: (progress) => {
              if (!disposed) setScene({ phase: 'loading', step: 'descarga', progress });
            },
          }),
          env.mappingSource.load(controller.signal).then(
            (mapping) => ({ mapping, failed: false }),
            (error: unknown) => {
              if (controller.signal.aborted) throw error;
              return { mapping: null, failed: true };
            },
          ),
        ]);
        if (disposed) return;

        let created: TwinEngine;
        try {
          created = await env.engineFactory(container, env.engineOptions());
        } catch (error) {
          throw new TwinLoadError('webgl', 'No se pudo iniciar el visor 3D.', { cause: error });
        }
        if (disposed) {
          created.dispose();
          return;
        }
        engine = created;
        created.onContextLost(() => {
          if (!disposed) setScene({ phase: 'error', kind: 'webgl', message: 'Se perdió el contexto gráfico del visor 3D.' });
        });

        setScene({ phase: 'loading', step: 'procesamiento', progress: 0 });
        let info: TwinModelInfo;
        try {
          info = await created.load(bytes, (progress) => {
            if (!disposed) setScene({ phase: 'loading', step: 'procesamiento', progress });
          });
        } catch (error) {
          throw new TwinLoadError('modelo', 'El archivo del modelo 3D no se pudo procesar.', { cause: error });
        }
        if (disposed) return;

        const guids = (mappingResult.mapping?.mappings ?? []).flatMap((m) => (m.ifc_global_id ? [m.ifc_global_id] : []));
        const foundGuids = await created.resolveElements(guids);
        if (disposed) return;
        setScene({
          phase: 'ready',
          engine: created,
          info,
          mapping: mappingResult.mapping,
          mappingFailed: mappingResult.failed,
          foundGuids,
        });
      } catch (error) {
        if (disposed || controller.signal.aborted) return;
        engine?.dispose();
        engine = null;
        setScene({
          phase: 'error',
          kind: error instanceof TwinLoadError ? error.kind : 'modelo',
          message: error instanceof TwinLoadError ? error.message : 'No se pudo cargar el modelo 3D.',
        });
      }
    };
    void run();

    return () => {
      disposed = true;
      controller.abort();
      engine?.dispose();
      engine = null;
    };
  }, [attempt, enabled, env, containerRef]);

  return { scene, retry: () => setAttempt((n) => n + 1) };
}
```

`TwinFallback.tsx`:
```tsx
import { Link } from 'react-router';
import { Button } from '../../ui/Button';
import styles from './Twin3D.module.css';

export function TwinFallback({ title, detail, onRetry }: { title: string; detail?: string; onRetry?: () => void }) {
  return (
    <div className={styles.fallback} role={onRetry ? 'alert' : undefined}>
      <p className={styles.fallbackTitle}>{title}</p>
      {detail && <p>{detail}</p>}
      <div className={styles.fallbackActions}>
        {onRetry && (
          <Button variant="secondary" onClick={onRetry}>
            Reintentar
          </Button>
        )}
        <Link to="/sensores">Ver la tabla de sensores</Link>
      </div>
    </div>
  );
}
```
(El test de "descarga fallida" espera `role="alert"` con el texto del error y el enlace; el de "plan B" espera el título exacto y el enlace sin `alert`.)

`TwinViewport.tsx`. El contenedor del motor (`canvasHost`) es un `div` sin hijos de React: el motor añade su `<canvas>` ahí y `dispose()` hace `replaceChildren()`, así que el overlay de carga (que sí maneja React) va como **hermano** dentro del `viewport`, nunca dentro del contenedor del motor. Los atributos `role`, `aria-*` y `data-*` van en el `viewport` exterior.
```tsx
import type { PointerEvent, RefObject } from 'react';
import type { TwinSceneState } from './useTwinScene';
import styles from './Twin3D.module.css';

const STEP_LABEL = { descarga: 'Descargando el modelo 3D', procesamiento: 'Preparando el modelo 3D' } as const;

export function TwinViewport({
  containerRef,
  scene,
  hidden = false,
  extraData,
  onPointerDown,
  onPointerUp,
}: {
  containerRef: RefObject<HTMLDivElement | null>;
  scene: TwinSceneState;
  /** Oculto (no desmontado) cuando hay un error: el contenedor debe seguir en el DOM para poder reintentar. */
  hidden?: boolean;
  extraData?: Record<string, string | number | undefined>;
  onPointerDown?: (event: PointerEvent<HTMLDivElement>) => void;
  onPointerUp?: (event: PointerEvent<HTMLDivElement>) => void;
}) {
  const dataAttributes = Object.fromEntries(Object.entries(extraData ?? {}).map(([key, value]) => [`data-${key}`, value]));
  return (
    <div
      className={styles.viewport}
      hidden={hidden}
      role="img"
      aria-label="Modelo 3D de las zonas comunes. Arrastra para girar y usa la rueda para acercar; la lista de sensores es el equivalente por teclado."
      aria-busy={scene.phase === 'loading'}
      data-twin-state={scene.phase}
      onPointerDown={onPointerDown}
      onPointerUp={onPointerUp}
      {...dataAttributes}
    >
      <div ref={containerRef} className={styles.canvasHost} />
      {scene.phase === 'loading' && (
        <div className={styles.overlay} role="status">
          <p>{STEP_LABEL[scene.step]}…</p>
          {scene.progress === null ? (
            <progress className={styles.progress} aria-label={STEP_LABEL[scene.step]} />
          ) : (
            <progress className={styles.progress} max={1} value={scene.progress} aria-label={STEP_LABEL[scene.step]} />
          )}
        </div>
      )}
    </div>
  );
}
```
(`hidden` en un elemento con `display: block` de CSS no oculta: añadir `.viewport[hidden] { display: none; }` al CSS.)

`Twin3DPage.tsx` (versión de esta tarea):
```tsx
import { useMemo, useRef } from 'react';
import { TwinFallback } from './TwinFallback';
import { TwinViewport } from './TwinViewport';
import { useMediaQuery } from './useMediaQuery';
import { useTwinScene } from './useTwinScene';
import { useTwinEnvironment } from './twinEnvironment';
import styles from './Twin3D.module.css';

export default function Twin3DPage() {
  const env = useTwinEnvironment();
  const supported = useMemo(() => env.webglSupported(), [env]);
  const wide = useMediaQuery('(min-width: 768px)');
  const containerRef = useRef<HTMLDivElement>(null);
  const { scene, retry } = useTwinScene(containerRef, supported && wide);

  return (
    <div className={styles.page}>
      <header>
        <h1>Gemelo 3D</h1>
        <p className={styles.intro}>Estado de los sensores sobre el modelo del conjunto.</p>
      </header>
      {!wide ? (
        <TwinFallback title="Disponible en tablet o escritorio" detail="Abre esta sección desde una pantalla más grande." />
      ) : !supported ? (
        <TwinFallback title="El visor 3D no está disponible en este dispositivo" />
      ) : (
        <>
          {scene.phase === 'error' && <TwinFallback title={scene.message} onRetry={retry} />}
          {scene.phase === 'ready' && scene.mappingFailed && (
            <p role="status" className={styles.notice}>
              No se pudo cargar el mapa de sensores; los sensores aparecen sin ubicación en el modelo.
            </p>
          )}
          <TwinViewport containerRef={containerRef} scene={scene} hidden={scene.phase === 'error'} />
        </>
      )}
    </div>
  );
}
```

`Twin3D.module.css` (mínimo de esta tarea; las siguientes lo amplían):
```css
.page { display: grid; gap: var(--space-4); }
.page h1 { margin: 0; }
.intro { margin: var(--space-1) 0 0; color: var(--text-muted); }
.notice { margin: 0; padding: var(--space-3); border-radius: var(--radius); background: var(--status-warning-bg); color: var(--status-warning-fg); }
.viewport {
  position: relative;
  width: 100%;
  height: min(70vh, 640px);
  min-height: 360px;
  overflow: hidden;
  border: 1px solid var(--border);
  border-radius: var(--radius);
  background: var(--surface);
}
.viewport[hidden] { display: none; }
.canvasHost { position: absolute; inset: 0; }
.overlay { position: absolute; inset: 0; display: grid; place-content: center; gap: var(--space-3); text-align: center; background: color-mix(in srgb, var(--surface) 85%, transparent); z-index: 1; }
.progress { width: min(320px, 70vw); height: 12px; }
.fallback { display: grid; gap: var(--space-3); padding: var(--space-6); border: 1px solid var(--border); border-radius: var(--radius); background: var(--surface); }
.fallbackTitle { margin: 0; font-weight: 700; }
.fallbackActions { display: flex; flex-wrap: wrap; gap: var(--space-4); align-items: center; }
.fallbackActions a { display: inline-flex; align-items: center; min-height: 44px; color: var(--accent); font-weight: 600; }
```

Ruta en `src/app/routes.tsx`:
```tsx
import { Suspense, lazy } from 'react';
const Twin3DPage = lazy(() => import('../features/twin3d/Twin3DPage'));
// …
<Route
  path="gemelo"
  element={
    <Suspense fallback={<p role="status">Cargando el gemelo 3D…</p>}>
      <Twin3DPage />
    </Suspense>
  }
/>
```
(dentro del grupo `RequireRole ADMIN`, reemplazando el `PendingSection`). Si `routes.test.tsx` buscaba el marcador, el h1 "Gemelo 3D" sigue existiendo.

- [ ] **Step 6: E2E de humo del motor real**

`apps/web/e2e/twin3d.spec.ts`:
```ts
import { expect, test } from '@playwright/test';
import { ADMIN, PASSWORD, expectHome, login, waitForAppData } from './helpers';

test('el visor 3D carga el modelo de ejemplo y ubica los 22 sensores', async ({ page }) => {
  await login(page, ADMIN, PASSWORD, '/login?escenario=critico');
  await expectHome(page);
  await waitForAppData(page);
  await page.goto('/gemelo');
  const viewport = page.locator('[data-twin-state]');
  await expect(viewport).toHaveAttribute('data-twin-state', 'ready', { timeout: 60_000 });
  await expect(page.getByRole('heading', { name: 'Gemelo 3D', level: 1 })).toBeVisible();
  await expect(viewport.locator('canvas')).toHaveCount(1);
});
```
(`data-located-sensors` se añade en la Task 5, cuando exista el cruce con los sensores.)

- [ ] **Step 7: Correr y verificar**

Run:
```
pnpm --filter @gd/web test -- twin3d
pnpm --filter @gd/web typecheck; pnpm lint
pnpm --filter @gd/web build
pnpm e2e -- twin3d
```
Expected: PASS. En la salida del build comprobar y citar: (a) chunks separados para `Twin3DPage` y el motor (Three/@thatopen/web-ifc) y el worker; (b) el chunk `index` **no** crece más de 5 kB respecto a 531,20 kB; (c) `dist/3d/fragments-worker.mjs` y `dist/3d/web-ifc.wasm` presentes. El e2e debe pasar en `tablet` y `escritorio`; si el contexto WebGL de Playwright falla, anotar el motivo y NO debilitar el test.

- [ ] **Step 8: Commit**

```
git add apps/web
git commit -m "feat(web): motor del visor 3D, ruta /gemelo diferida y estados de error"
```

---

### Task 5: Coloreado por estado, leyenda y actualización en vivo

**Files:**
- Create: `apps/web/src/features/twin3d/TwinLegend.tsx`, `TwinLegend.test.tsx`
- Modify: `Twin3DPage.tsx`, `Twin3D.module.css`, `Twin3DPage.test.tsx`, `apps/web/e2e/twin3d.spec.ts`

**Interfaces:**
- Consumes: `useSensorStatuses`, `AlertsNotice`, `locateSensors`, `styleKeyFor`, `TWIN_STYLE`, `UNKNOWN_LABEL`, `STATUS_META`, `TwinEngine.setStatuses`.
- Produces:
  - `TwinLegend({ showUnknown })`: lista "Leyenda" con una fila por estado (muestra de color + icono + texto; OFFLINE dice "Sin datos (gris semitransparente)") y, solo si `showUnknown`, "Estado no disponible".
  - La página arma `entries: ReadonlyMap<guid, TwinStyleKey>` desde `useSensorStatuses().statuses` y la aplica con `engine.setStatuses` **solo cuando cambia su contenido** (no en cada tick de `now`), y expone `data-status-counts` (JSON `{ CRITICAL, WARNING, INFO, OK, OFFLINE, UNKNOWN }`), `data-located-sensors`.

- [ ] **Step 1: Escribir los tests que fallan**

Añadir a `Twin3DPage.test.tsx` (con helpers `twinEnv`/`renderTwin` y el mapa completo del seed; para estos casos el `mappingSource` devuelve el `twin-mapping.json` real: `import mapping from '../../../public/models/twin-mapping.json'`):
```tsx
import { http, HttpResponse } from 'msw';
import { resetDb } from '../../mocks/db';
import { emitMockAlert } from '../../mocks/emit';
import { server } from '../../mocks/server';
import mapping from '../../../public/models/twin-mapping.json';

const fullEnv = (engineOptions: FakeEngineOptions = {}) =>
  twinEnv({ mappingSource: { load: async () => parseTwinMapping(mapping) } }, engineOptions);
const guidOf = (sensorId: string) => mapping.mappings.find((m) => m.sensor_id === sensorId)?.ifc_global_id ?? '';

describe('Gemelo 3D — estados en el modelo', () => {
  it('colorea cada sensor según su estado (escenario crítico)', async () => {
    resetDb('critico');
    const { env, engines } = fullEnv();
    await renderTwin(env);
    await waitFor(() => expect(engines[0]?.last<Map<string, string>>('setStatuses')?.size).toBe(22));
    const entries = engines[0]!.last<Map<string, string>>('setStatuses')!;
    expect(entries.get(guidOf('acc-t1-sotano'))).toBe('CRITICAL');
    expect(entries.get(guidOf('crack-t2-cubierta'))).toBe('WARNING');
    expect(entries.get(guidOf('incl-t2-sotano'))).toBe('OFFLINE');
    expect(entries.get(guidOf('co2-gym'))).toBe('INFO');
    expect(entries.get(guidOf('water-main'))).toBe('OK');
    const viewport = screen.getByRole('img', { name: /Modelo 3D/ });
    await waitFor(() =>
      expect(JSON.parse(viewport.getAttribute('data-status-counts') ?? '{}')).toEqual({
        CRITICAL: 1, WARNING: 1, INFO: 2, OK: 17, OFFLINE: 1, UNKNOWN: 0,
      }),
    );
    expect(viewport).toHaveAttribute('data-located-sensors', '22');
  });

  it('con las alertas caídas nada se pinta como Normal: UNKNOWN y OFFLINE, con aviso', async () => {
    resetDb('critico');
    server.use(http.get('*/api/v1/alerts', () => HttpResponse.json({ error: 'x' }, { status: 500 })));
    const { env, engines } = fullEnv();
    await renderTwin(env);
    await waitFor(() => expect(engines[0]?.last<Map<string, string>>('setStatuses')).toBeDefined());
    const entries = engines[0]!.last<Map<string, string>>('setStatuses')!;
    expect([...entries.values()].filter((k) => k === 'OK')).toHaveLength(0);
    expect(entries.get(guidOf('incl-t2-sotano'))).toBe('OFFLINE');
    expect(entries.get(guidOf('acc-t1-sotano'))).toBe('UNKNOWN');
    expect(await screen.findByRole('alert')).toHaveTextContent('No pudimos cargar las alertas');
    expect(screen.getByRole('list', { name: 'Leyenda' })).toHaveTextContent('Estado no disponible');
  });

  it('se recolorea al llegar una alerta, sin recargar el modelo', async () => {
    resetDb('sano');
    const { env, engines } = fullEnv();
    await renderTwin(env);
    await waitFor(() => expect(engines[0]?.calls.filter((c) => c.method === 'setStatuses')).toHaveLength(1));
    const loads = engines[0]!.calls.filter((c) => c.method === 'load').length;
    emitMockAlert({ level: 'CRITICAL' });
    await waitFor(() => {
      const last = engines[0]!.last<Map<string, string>>('setStatuses')!;
      expect([...last.values()]).toContain('CRITICAL');
    });
    expect(engines[0]!.calls.filter((c) => c.method === 'load')).toHaveLength(loads);
  });

  it('no vuelve a pintar si el estado no cambió (el tick de 30 s no reaplica colores)', async () => {
    vi.useFakeTimers({ toFake: ['setInterval', 'clearInterval', 'Date'] });
    try {
      resetDb('sano');
      const { env, engines } = fullEnv();
      await renderTwin(env);
      await vi.waitFor(() => expect(engines[0]?.calls.filter((c) => c.method === 'setStatuses')).toHaveLength(1));
      await vi.advanceTimersByTimeAsync(65_000);
      expect(engines[0]!.calls.filter((c) => c.method === 'setStatuses')).toHaveLength(1);
    } finally {
      vi.useRealTimers();
    }
  });
});
```
`TwinLegend.test.tsx`:
```tsx
import { render, screen, within } from '@testing-library/react';
import { describe, expect, it } from 'vitest';
import { TwinLegend } from './TwinLegend';

describe('TwinLegend', () => {
  it('lista los cinco estados con texto y aclara el gris semitransparente', () => {
    render(<TwinLegend showUnknown={false} />);
    const list = screen.getByRole('list', { name: 'Leyenda' });
    for (const label of ['Crítico', 'Advertencia', 'Informativo', 'Normal']) expect(within(list).getByText(label)).toBeInTheDocument();
    expect(within(list).getByText('Sin datos (gris semitransparente)')).toBeInTheDocument();
    expect(within(list).queryByText('Estado no disponible')).not.toBeInTheDocument();
  });
  it('muestra "Estado no disponible" cuando hay sensores sin estado fiable', () => {
    render(<TwinLegend showUnknown />);
    expect(screen.getByText('Estado no disponible')).toBeInTheDocument();
  });
});
```
(Los `data-status-counts` y `data-located-sensors` salen de la página; `emitMockAlert({ level })` debe afectar a un sensor distinto de los ya críticos; si el mock elige uno aleatorio o fijo, el test solo exige que aparezca al menos un CRITICAL.)

- [ ] **Step 2: Correr y verificar que fallan**

Run: `pnpm --filter @gd/web test -- twin3d`
Expected: FAIL — la página aún no aplica estados; no existe `TwinLegend`.

- [ ] **Step 3: Implementar**

`TwinLegend.tsx`:
```tsx
import type { StatusLevel } from '@gd/domain';
import { STATUS_META } from '../../ui/statusMeta';
import { TWIN_STYLE, UNKNOWN_LABEL, type TwinStyleKey } from './model/statusStyle';
import styles from './Twin3D.module.css';

const LEVELS: readonly StatusLevel[] = ['CRITICAL', 'WARNING', 'INFO', 'OK', 'OFFLINE'];

export function TwinLegend({ showUnknown }: { showUnknown: boolean }) {
  const rows: Array<{ key: TwinStyleKey; label: string; Icon?: (typeof STATUS_META)[StatusLevel]['Icon'] }> = [
    ...LEVELS.map((level) => ({
      key: level as TwinStyleKey,
      label: level === 'OFFLINE' ? 'Sin datos (gris semitransparente)' : STATUS_META[level].label,
      Icon: STATUS_META[level].Icon,
    })),
    ...(showUnknown ? [{ key: 'UNKNOWN' as TwinStyleKey, label: UNKNOWN_LABEL }] : []),
  ];
  return (
    <ul className={styles.legend} aria-label="Leyenda">
      {rows.map(({ key, label, Icon }) => (
        <li key={key}>
          <span
            className={styles.swatch}
            style={{ backgroundColor: TWIN_STYLE[key].color, opacity: TWIN_STYLE[key].opacity }}
            aria-hidden="true"
          />
          {Icon && <Icon aria-hidden="true" size={16} />}
          {label}
        </li>
      ))}
    </ul>
  );
}
```
(El `style` inline es solo el color dinámico de la muestra, que viene de una constante; es la excepción permitida a "sin estilos inline".)

En `Twin3DPage.tsx`, cuando `scene.phase === 'ready'`:
```tsx
const { sensors, alertsState, statuses, retryAlerts } = useSensorStatuses();
const sensorRefs = useMemo<SensorRef[]>(
  () => (sensors.data?.data ?? []).map((s) => ({ sensor_id: s.sensor_id, name: s.name, zone: s.zone, category: s.category })),
  [sensors.data],
);
const location = useMemo(
  () =>
    scene.phase === 'ready'
      ? locateSensors({ mapping: scene.mapping, modelVersion: env.modelSource.version, sensors: sensorRefs, foundGuids: scene.foundGuids })
      : null,
  [scene, env, sensorRefs],
);
const entries = useMemo(
  () => new Map((location?.located ?? []).map((l) => [l.guid, styleKeyFor(statuses.get(l.sensorId))] as const)),
  [location, statuses],
);
const entriesKey = useMemo(() => JSON.stringify([...entries].sort(([a], [b]) => a.localeCompare(b))), [entries]);
const [counts, setCounts] = useState<Record<TwinStyleKey, number> | null>(null);
useEffect(() => {
  if (scene.phase !== 'ready') return;
  let cancelled = false;
  void scene.engine.setStatuses(entries).then(() => {
    if (cancelled) return;
    const next: Record<TwinStyleKey, number> = { CRITICAL: 0, WARNING: 0, INFO: 0, OK: 0, OFFLINE: 0, UNKNOWN: 0 };
    for (const key of entries.values()) next[key] += 1;
    setCounts(next);
  });
  return () => { cancelled = true; };
  // eslint-disable-next-line react-hooks/exhaustive-deps -- `entries` cambia de identidad en cada tick; `entriesKey` es su contenido
}, [scene, entriesKey]);
```
Renderizar bajo el visor: `<TwinLegend showUnknown={alertsState !== 'ready'} />` y `<AlertsNotice state={alertsState} onRetry={retryAlerts} />`; pasar a `TwinViewport` `extraData={{ 'status-counts': counts ? JSON.stringify(counts) : undefined, 'located-sensors': location?.located.length }}`. Cuando `sensors.data` aún no llegó, `entries` queda vacío: no llamar a `setStatuses` con mapa vacío (guardar `if (entries.size === 0) return`), para no "limpiar" lo ya pintado.

CSS: añadir
```css
.legend { display: flex; flex-wrap: wrap; gap: var(--space-4); margin: 0; padding: 0; list-style: none; }
.legend li { display: inline-flex; align-items: center; gap: var(--space-2); }
.swatch { width: 16px; height: 16px; border-radius: 4px; border: 1px solid var(--border); }
```
Actualizar el e2e de la Task 4: tras `ready`, `data-located-sensors="22"`.

- [ ] **Step 4: Correr y verificar que pasan**

Run: `pnpm --filter @gd/web test -- twin3d; pnpm --filter @gd/web typecheck; pnpm lint; pnpm e2e -- twin3d`
Expected: PASS. Si `emitMockAlert` no produce `CRITICAL` en un sensor que antes estaba sano, ajustar el test (no el comportamiento). Si la prueba del tick de 30 s resulta inestable con temporizadores falsos (React Query, MSW), conservar la intención —"un cambio de `now` sin cambio de estado no reaplica los colores"— verificándola con un `entriesKey` estable en un test unitario del hook/selector en lugar del reloj.

- [ ] **Step 5: Commit**

```
git add apps/web
git commit -m "feat(web): sensores coloreados por estado en el gemelo 3D con leyenda y actualización en vivo"
```

---

### Task 6: Interacciones — piso, categoría, clic, enfoque y deep-link

**Files:**
- Create: `apps/web/src/features/twin3d/TwinToolbar.tsx`
- Modify: `Twin3DPage.tsx`, `TwinViewport.tsx`, `Twin3D.module.css`, `Twin3DPage.test.tsx`, `apps/web/e2e/twin3d.spec.ts`

**Interfaces:**
- Consumes: `readTwinView`/`withTwinView` (Task 3), `useSensorSelection`, `SensorDetailPanel`, `CATEGORY_OPTIONS`, `useMediaQuery`, `TwinEngine.{setVisibility,focus,pick}`.
- Produces:
  - `TwinToolbar({ storeys, storeyId, onStorey, category, onCategory })`: grupo "Piso" (`role="group"`, botones con `aria-pressed`: "Todos los pisos" + uno por piso del modelo) y selector "Categoría" (Todas/Estructural/Consumos/Aire) — objetivos ≥44 px.
  - URL: `piso` (slug del piso; si no existe en el modelo se ignora) y `categoria`; ambos con `replace`, el sensor con `select` (historial) como en el resto de la app.
  - Clic en el visor: `onPointerDown/Up` con umbral de 5 px (arrastre = órbita, no selección) → `engine.pick(clientX, clientY)` → GlobalId → `sensorId` → `select(sensorId)`; sin sensor bajo el cursor no hace nada.
  - Enfoque: cuando `?sensor=` apunta a un sensor **ubicado** y el visor está listo, `engine.focus(guid, { pulse: !reducedMotion, animate: !reducedMotion })` (una vez por cambio de sensor); al cerrar el panel `engine.focus(null, …)`.
  - Sensor de la URL **sin ubicación**: aviso `role="status"` "Este sensor no tiene ubicación en el modelo 3D." y el panel abre igual; sensor inexistente: el panel dice "No encontramos este sensor." (comportamiento del Plan 3).
  - Atributos de prueba: `data-storey`, `data-hidden-sensors`, `data-focused-sensor`.

- [ ] **Step 1: Escribir los tests que fallan**

Añadir a `Twin3DPage.test.tsx`:
```tsx
import userEvent from '@testing-library/user-event';
import { fireEvent, within } from '@testing-library/react';

describe('Gemelo 3D — interacciones', () => {
  it('aislar un piso lo pasa al motor y lo refleja en la URL', async () => {
    const { env, engines } = fullEnv();
    await renderTwin(env);
    await waitFor(() => expect(engines[0]?.last('setVisibility')).toBeDefined());
    const toolbar = screen.getByRole('group', { name: 'Piso' });
    expect(within(toolbar).getByRole('button', { name: 'Todos los pisos' })).toHaveAttribute('aria-pressed', 'true');
    await userEvent.click(within(toolbar).getByRole('button', { name: 'Piso 1' }));
    await waitFor(() => expect(engines[0]?.last<{ storeyId: string | null }>('setVisibility')?.storeyId).toBe('piso-1'));
    expect(within(toolbar).getByRole('button', { name: 'Piso 1' })).toHaveAttribute('aria-pressed', 'true');
    await userEvent.click(within(toolbar).getByRole('button', { name: 'Todos los pisos' }));
    await waitFor(() => expect(engines[0]?.last<{ storeyId: string | null }>('setVisibility')?.storeyId).toBeNull());
  });

  it('un ?piso= que no existe en el modelo se ignora', async () => {
    const { env, engines } = fullEnv();
    await renderTwin(env, '/gemelo?piso=torre-9');
    await waitFor(() => expect(engines[0]?.last('setVisibility')).toBeDefined());
    expect(engines[0]?.last<{ storeyId: string | null }>('setVisibility')?.storeyId).toBeNull();
  });

  it('filtrar por categoría oculta los sensores de las demás', async () => {
    const { env, engines } = fullEnv();
    await renderTwin(env);
    await waitFor(() => expect(engines[0]?.last('setVisibility')).toBeDefined());
    await userEvent.selectOptions(screen.getByRole('combobox', { name: 'Categoría' }), 'comfort');
    await waitFor(() => {
      const visibility = engines[0]!.last<{ hiddenGuids: Set<string> }>('setVisibility')!;
      expect(visibility.hiddenGuids.size).toBe(17); // 12 estructurales + 5 de consumo
      expect(visibility.hiddenGuids.has(guidOf('co2-gym'))).toBe(false);
      expect(visibility.hiddenGuids.has(guidOf('water-main'))).toBe(true);
    });
  });

  it('?sensor= enfoca la cámara en el sensor, con pulso, y abre su panel', async () => {
    const { env, engines } = fullEnv();
    await renderTwin(env, '/gemelo?sensor=acc-t1-sotano');
    const panel = await screen.findByRole('complementary', { name: 'Detalle del sensor' });
    expect(await within(panel).findByRole('heading', { name: 'Acelerómetro Sótano Torre 1' })).toBeInTheDocument();
    await waitFor(() => expect(engines[0]?.calls.find((c) => c.method === 'focus')?.args).toEqual([guidOf('acc-t1-sotano'), { pulse: true, animate: true }]));
  });

  it('con prefers-reduced-motion no hay pulso ni animación de cámara', async () => {
    vi.stubGlobal('matchMedia', (query: string) => ({ matches: query.includes('prefers-reduced-motion'), media: query, addEventListener() {}, removeEventListener() {} }));
    const { env, engines } = fullEnv();
    await renderTwin(env, '/gemelo?sensor=acc-t1-sotano');
    await waitFor(() => expect(engines[0]?.calls.find((c) => c.method === 'focus')?.args[1]).toEqual({ pulse: false, animate: false }));
    vi.unstubAllGlobals();
  });

  it('un sensor real sin ubicación en el modelo avisa y abre el panel igual', async () => {
    const partial = parseTwinMapping({ model_version: 'sample-1', mappings: mapping.mappings.filter((m) => m.sensor_id !== 'water-main') });
    const { env, engines } = twinEnv({ mappingSource: { load: async () => partial } });
    await renderTwin(env, '/gemelo?sensor=water-main');
    expect(await screen.findByText('Este sensor no tiene ubicación en el modelo 3D.')).toBeInTheDocument();
    expect(await screen.findByRole('complementary', { name: 'Detalle del sensor' })).toBeInTheDocument();
    expect(engines[0]?.calls.some((c) => c.method === 'focus' && c.args[0] !== null)).toBe(false);
  });

  it('un ?sensor= inexistente o malicioso no rompe el visor', async () => {
    const { env } = fullEnv();
    await renderTwin(env, '/gemelo?sensor=%3Cscript%3E');
    await waitFor(() => expect(screen.getByRole('img', { name: /Modelo 3D/ })).toHaveAttribute('data-twin-state', 'ready'));
    expect(screen.queryByRole('complementary', { name: 'Detalle del sensor' })).not.toBeInTheDocument();
    const { env: env2 } = fullEnv();
    await renderTwin(env2, '/gemelo?sensor=no-existe');
    expect(await screen.findByText('No encontramos este sensor.')).toBeInTheDocument();
  });

  it('un clic sobre un sensor en el 3D abre su panel; un arrastre no selecciona', async () => {
    const { env, engines } = fullEnv({ pickResult: guidOf('co2-gym') });
    await renderTwin(env);
    const viewport = await screen.findByRole('img', { name: /Modelo 3D/ });
    await waitFor(() => expect(viewport).toHaveAttribute('data-twin-state', 'ready'));
    // arrastre (> 5 px): órbita, no selección
    fireEvent.pointerDown(viewport, { clientX: 10, clientY: 10, button: 0 });
    fireEvent.pointerUp(viewport, { clientX: 80, clientY: 10, button: 0 });
    expect(engines[0]?.calls.some((c) => c.method === 'pick')).toBe(false);
    // clic
    fireEvent.pointerDown(viewport, { clientX: 100, clientY: 120, button: 0 });
    fireEvent.pointerUp(viewport, { clientX: 101, clientY: 121, button: 0 });
    await waitFor(() => expect(engines[0]?.calls.find((c) => c.method === 'pick')?.args).toEqual([101, 121]));
    const panel = await screen.findByRole('complementary', { name: 'Detalle del sensor' });
    expect(await within(panel).findByRole('heading', { name: 'CO₂ Gimnasio' })).toBeInTheDocument();
  });

  it('cambiar de piso en ráfaga deja el último pedido (sin carreras)', async () => {
    const { env, engines } = fullEnv();
    await renderTwin(env);
    await waitFor(() => expect(engines[0]?.last('setVisibility')).toBeDefined());
    const toolbar = screen.getByRole('group', { name: 'Piso' });
    await userEvent.click(within(toolbar).getByRole('button', { name: 'Sótano' }));
    await userEvent.click(within(toolbar).getByRole('button', { name: 'Cubierta' }));
    await userEvent.click(within(toolbar).getByRole('button', { name: 'Piso 1' }));
    await waitFor(() => expect(engines[0]?.last<{ storeyId: string | null }>('setVisibility')?.storeyId).toBe('piso-1'));
  });
});
```

- [ ] **Step 2: Correr y verificar que fallan**

Run: `pnpm --filter @gd/web test -- twin3d`
Expected: FAIL — no existe la barra de herramientas ni el cableado.

- [ ] **Step 3: Implementar**

`TwinToolbar.tsx`:
```tsx
import { CATEGORY_OPTIONS } from '../alerts/alertCopy';
import type { TwinStoreyInfo } from './engine/twinEngine';
import type { TwinCategory } from './model/twinView';
import styles from './Twin3D.module.css';

interface TwinToolbarProps {
  storeys: TwinStoreyInfo[];
  storeyId: string | null;
  onStorey: (id: string | null) => void;
  category: TwinCategory | null;
  onCategory: (category: TwinCategory | null) => void;
}

export function TwinToolbar({ storeys, storeyId, onStorey, category, onCategory }: TwinToolbarProps) {
  return (
    <div className={styles.toolbar}>
      <div role="group" aria-label="Piso" className={styles.storeys}>
        <button type="button" className={styles.toggle} aria-pressed={storeyId === null} onClick={() => onStorey(null)}>
          Todos los pisos
        </button>
        {storeys.map((storey) => (
          <button
            key={storey.id}
            type="button"
            className={styles.toggle}
            aria-pressed={storeyId === storey.id}
            onClick={() => onStorey(storey.id)}
          >
            {storey.name}
          </button>
        ))}
      </div>
      <label className={styles.field}>
        Categoría
        <select value={category ?? ''} onChange={(event) => onCategory((event.target.value || null) as TwinCategory | null)}>
          {CATEGORY_OPTIONS.map((option) => (
            <option key={option.value} value={option.value}>
              {option.label}
            </option>
          ))}
        </select>
      </label>
    </div>
  );
}
```
(Verificar la forma real de `CATEGORY_OPTIONS`: debe traer la opción vacía "Todas las categorías" con valor `''`; si no, añadirla aquí.)

En `Twin3DPage.tsx` (rama `ready`):
- `const [params, setParams] = useSearchParams(); const twinView = readTwinView(params); const selection = useSensorSelection();`
- `storeyId = scene.info.storeys.some(s => s.id === twinView.storeyId) ? twinView.storeyId : null` y `category = twinView.category ?? null`.
- `hiddenGuids = useMemo(() => new Set(category ? location.located.filter(l => sensorCategoryById.get(l.sensorId) !== category).map(l => l.guid) : []), …)` con `sensorCategoryById` desde `sensorRefs`.
- Efecto `engine.setVisibility({ storeyId, hiddenGuids })` con dependencia `[scene, storeyId, hiddenKey]` (`hiddenKey` = `[...hiddenGuids].sort().join()`).
- Cambiar piso/categoría: `setParams(withTwinView(params, { storeyId: id }), { replace: true })` (no tocar `sensor`/`rango`).
- Enfoque: `useEffect` con `[scene, selection.view.sensorId, reducedMotion]`: si hay sensor ubicado → `engine.focus(guid, { pulse: !reducedMotion, animate: !reducedMotion })`; si no hay sensor seleccionado → `engine.focus(null, …)`. `reducedMotion = useMediaQuery('(prefers-reduced-motion: reduce)', false)`.
- Clic: en `TwinViewport` aceptar `onPick(clientX, clientY)`; guardar `pointerdown` en un `ref` y en `pointerup` llamar `onPick` solo si el botón es el principal y el desplazamiento ≤ 5 px. En la página: `const guid = await engine.pick(x, y); const hit = location.located.find(l => l.guid === guid); if (hit) selection.select(hit.sensorId)`.
- Panel: renderizar `<SensorDetailPanel key=… sensorId range onRangeChange onClose />` cuando `selection.view.sensorId` (mismo patrón y layout `data-detail="open"` que Sensores).
- Aviso de no ubicado: si `sensorId` está en `location.unlocated` (y los sensores ya cargaron) → `<p role="status">Este sensor no tiene ubicación en el modelo 3D.</p>`.
- Atributos: `data-storey={storeyId ?? 'todos'}`, `data-hidden-sensors={hiddenGuids.size}`, `data-focused-sensor={selection.view.sensorId && guid ? selection.view.sensorId : undefined}`.

CSS: `.toolbar { display: flex; flex-wrap: wrap; gap: var(--space-4); align-items: end; }`, `.storeys { display: flex; flex-wrap: wrap; gap: var(--space-2); }`, `.toggle` igual que `.range` de `Chart.module.css` (≥44 px, `aria-pressed` con `--accent`), `.field` como los filtros de Sensores, `.layout` de dos columnas con panel (copiar las reglas de `Sensors.module.css`).

- [ ] **Step 4: E2E de interacciones**

Añadir a `e2e/twin3d.spec.ts`:
```ts
test('aislar piso, filtrar por categoría y enfocar un sensor desde la URL', async ({ page }) => {
  await login(page, ADMIN, PASSWORD, '/login?escenario=critico');
  await expectHome(page);
  await page.goto('/gemelo');
  const viewport = page.locator('[data-twin-state]');
  await expect(viewport).toHaveAttribute('data-twin-state', 'ready', { timeout: 60_000 });

  await page.getByRole('group', { name: 'Piso' }).getByRole('button', { name: 'Piso 1' }).click();
  await expect(page).toHaveURL(/piso=piso-1/);
  await expect(viewport).toHaveAttribute('data-storey', 'piso-1');

  await page.getByLabel('Categoría').selectOption('comfort');
  await expect(viewport).toHaveAttribute('data-hidden-sensors', '17');

  await page.goto('/gemelo?sensor=acc-t1-sotano');
  await expect(page.locator('[data-twin-state]')).toHaveAttribute('data-twin-state', 'ready', { timeout: 60_000 });
  await expect(page.locator('[data-twin-state]')).toHaveAttribute('data-focused-sensor', 'acc-t1-sotano');
  await expect(page.getByRole('complementary', { name: 'Detalle del sensor' })).toContainText('Acelerómetro Sótano Torre 1');
});
```

- [ ] **Step 5: Correr y verificar que pasan**

Run: `pnpm --filter @gd/web test -- twin3d; pnpm --filter @gd/web typecheck; pnpm lint; pnpm e2e -- twin3d`
Expected: PASS en `tablet` y `escritorio`.

- [ ] **Step 6: Commit**

```
git add apps/web
git commit -m "feat(web): gemelo 3D con piso aislado, filtro por categoría, clic en sensor y enfoque por URL"
```

---

### Task 7: Equivalente accesible, sensores sin ubicación y robustez

**Files:**
- Create: `apps/web/src/features/twin3d/TwinSensorList.tsx`, `UnlocatedSensors.tsx`, `TwinSensorList.test.tsx`
- Modify: `Twin3DPage.tsx`, `Twin3D.module.css`, `Twin3DPage.test.tsx`

**Interfaces:**
- Consumes: `useSensorStatuses`, `SensorStatusBadge`, `locateSensors` (resultado `located`/`unlocated`), `UnlocatedReason`, `categoryLabel`, `useSensorSelection`.
- Produces:
  - `TwinSensorList({ items, selectedId, onSelect })`: sección "Sensores en el modelo" con una lista de botones (nombre · zona · estado en texto con `SensorStatusBadge`); `aria-current="true"` en el seleccionado. Es el equivalente por teclado del 3D (spec §11); respeta el filtro de categoría.
  - `UnlocatedSensors({ items, versionMismatch, onSelect })`: `<details>` "Sin ubicación en el modelo (N)" con nombre, zona y motivo en español ("Sin entrada en el mapa", "El elemento no existe en el modelo", "El mapa es de otra versión del modelo") y un botón para abrir su detalle; si `versionMismatch`, aviso `role="status"` "El mapa de sensores no corresponde a esta versión del modelo 3D."
  - Pérdida de contexto WebGL → estado `error` (ya en `useTwinScene`) con "Reintentar".

- [ ] **Step 1: Escribir los tests que fallan**

`TwinSensorList.test.tsx`:
```tsx
import { render, screen, within } from '@testing-library/react';
import userEvent from '@testing-library/user-event';
import { describe, expect, it, vi } from 'vitest';
import { TwinSensorList } from './TwinSensorList';

const items = [
  { sensorId: 'a', name: 'Sensor A', zone: 'Lobby', lastSeenAt: null, status: { sensorId: 'a', level: 'CRITICAL' as const, lastSeenAt: new Date(), zone: 'Lobby', category: 'comfort' as const } },
  { sensorId: 'b', name: 'Sensor B', zone: 'Sótano', lastSeenAt: null, status: undefined },
];

describe('TwinSensorList', () => {
  it('lista cada sensor con su estado en texto y "Estado no disponible" si no es fiable', () => {
    render(<TwinSensorList items={items} selectedId={null} now={new Date()} onSelect={() => {}} />);
    const list = screen.getByRole('list', { name: 'Sensores en el modelo' });
    expect(within(list).getAllByRole('listitem')).toHaveLength(2);
    expect(list).toHaveTextContent('Crítico');
    expect(list).toHaveTextContent('Estado no disponible');
    expect(list).not.toHaveTextContent('Normal');
  });
  it('seleccionar por teclado avisa y marca el actual', async () => {
    const onSelect = vi.fn();
    render(<TwinSensorList items={items} selectedId="a" now={new Date()} onSelect={onSelect} />);
    expect(screen.getByRole('button', { name: /Sensor A/ })).toHaveAttribute('aria-current', 'true');
    screen.getByRole('button', { name: /Sensor B/ }).focus();
    await userEvent.keyboard('{Enter}');
    expect(onSelect).toHaveBeenCalledWith('b');
  });
});
```
Añadir a `Twin3DPage.test.tsx`:
```tsx
it('la lista de sensores es el equivalente por teclado: abre el detalle y respeta la categoría', async () => {
  resetDb('critico');
  const { env } = fullEnv();
  await renderTwin(env);
  const list = await screen.findByRole('list', { name: 'Sensores en el modelo' });
  await waitFor(() => expect(within(list).getAllByRole('listitem')).toHaveLength(22));
  await userEvent.click(within(list).getByRole('button', { name: /Acelerómetro Sótano Torre 1/ }));
  expect(await screen.findByRole('complementary', { name: 'Detalle del sensor' })).toBeInTheDocument();
  await userEvent.selectOptions(screen.getByRole('combobox', { name: 'Categoría' }), 'comfort');
  await waitFor(() => expect(within(list).getAllByRole('listitem')).toHaveLength(5));
});

it('lista los sensores sin ubicación con su motivo', async () => {
  const partial = parseTwinMapping({
    model_version: 'sample-1',
    mappings: mapping.mappings.filter((m) => m.sensor_id !== 'water-main'),
  });
  const { env } = twinEnv({ mappingSource: { load: async () => partial } });
  await renderTwin(env);
  await userEvent.click(await screen.findByText('Sin ubicación en el modelo (1)'));
  expect(screen.getByRole('button', { name: /Medidor acueducto principal/ })).toBeInTheDocument();
  expect(screen.getByText('Sin entrada en el mapa')).toBeInTheDocument();
});

it('un GlobalId que no existe en el modelo cae en "Sin ubicación" con el motivo correcto', async () => {
  const { env } = fullEnv({ foundGuids: new Set([guidOf('co2-gym')]) });
  await renderTwin(env);
  const summary = await screen.findByText('Sin ubicación en el modelo (21)');
  await userEvent.click(summary);
  expect(screen.getAllByText('El elemento no existe en el modelo').length).toBeGreaterThan(0);
});

it('un mapa de otra versión del modelo avisa y no ubica ninguno', async () => {
  const other = parseTwinMapping({ ...mapping, model_version: 'sample-9' });
  const { env, engines } = twinEnv({ mappingSource: { load: async () => other } });
  await renderTwin(env);
  expect(await screen.findByText('El mapa de sensores no corresponde a esta versión del modelo 3D.')).toBeInTheDocument();
  await waitFor(() => expect(engines[0]?.calls.some((c) => c.method === 'load')).toBe(true));
  expect(screen.getByRole('img', { name: /Modelo 3D/ })).toHaveAttribute('data-located-sensors', '0');
});

it('si se pierde el contexto WebGL aparece el error con "Reintentar" y el visor se reconstruye', async () => {
  const { env, engines } = fullEnv();
  await renderTwin(env);
  await waitFor(() => expect(screen.getByRole('img', { name: /Modelo 3D/ })).toHaveAttribute('data-twin-state', 'ready'));
  act(() => engines[0]?.loseContext());
  expect(await screen.findByRole('alert')).toHaveTextContent('Se perdió el contexto gráfico del visor 3D.');
  await userEvent.click(screen.getByRole('button', { name: 'Reintentar' }));
  await waitFor(() => expect(engines).toHaveLength(2));
  expect(engines[0]?.disposed).toBe(true);
});
```
(Añadir `act` al import de `@testing-library/react` de `Twin3DPage.test.tsx`; el resto de imports ya existe desde las Tasks 4–6.)

- [ ] **Step 2: Correr y verificar que fallan**

Run: `pnpm --filter @gd/web test -- twin3d`
Expected: FAIL — no existen los componentes.

- [ ] **Step 3: Implementar**

`TwinSensorList.tsx`:
```tsx
import type { SensorStatus } from '@gd/domain';
import { SensorStatusBadge } from '../sensors/StatusParts';
import styles from './Twin3D.module.css';

export interface TwinSensorItem {
  sensorId: string;
  name: string;
  zone: string;
  lastSeenAt: string | null;
  status: SensorStatus | undefined;
}

export function TwinSensorList({
  items,
  selectedId,
  now,
  onSelect,
}: {
  items: TwinSensorItem[];
  selectedId: string | null;
  now: Date;
  onSelect: (sensorId: string) => void;
}) {
  return (
    <section aria-labelledby="twin-sensors-title" className={styles.card}>
      <h2 id="twin-sensors-title">Sensores en el modelo</h2>
      <p className={styles.help}>Equivalente por teclado del modelo 3D: elige un sensor para ver su detalle.</p>
      <ul className={styles.sensorList} aria-label="Sensores en el modelo">
        {items.map((item) => (
          <li key={item.sensorId}>
            <button
              type="button"
              className={styles.sensorButton}
              aria-current={selectedId === item.sensorId ? 'true' : undefined}
              onClick={() => onSelect(item.sensorId)}
            >
              <span>
                {item.name} · {item.zone}
              </span>
              <SensorStatusBadge status={item.status} lastSeenAt={item.lastSeenAt} now={now} />
            </button>
          </li>
        ))}
      </ul>
    </section>
  );
}
```
(El `<section aria-labelledby>` y la `<ul aria-label>` repiten el nombre; el test busca `role=list` con ese nombre: dejar el `aria-label` en la lista y quitar `aria-labelledby` de la sección si axe se queja de nombres duplicados.)

`UnlocatedSensors.tsx`:
```tsx
import type { UnlocatedReason, UnlocatedSensor } from './model/twinMapping';
import styles from './Twin3D.module.css';

const REASON_TEXT: Record<UnlocatedReason, string> = {
  'sin-mapa': 'Sin entrada en el mapa',
  'sin-elemento': 'El elemento no existe en el modelo',
  version: 'El mapa es de otra versión del modelo',
};

export function UnlocatedSensors({
  items,
  versionMismatch,
  onSelect,
}: {
  items: UnlocatedSensor[];
  versionMismatch: boolean;
  onSelect: (sensorId: string) => void;
}) {
  return (
    <>
      {versionMismatch && (
        <p role="status" className={styles.notice}>
          El mapa de sensores no corresponde a esta versión del modelo 3D.
        </p>
      )}
      {items.length > 0 && (
        <details className={styles.card}>
          <summary>Sin ubicación en el modelo ({items.length})</summary>
          <ul className={styles.unlocated}>
            {items.map((item) => (
              <li key={item.sensorId}>
                <button type="button" className={styles.sensorButton} onClick={() => onSelect(item.sensorId)}>
                  {item.name} · {item.zone}
                </button>
                <span className={styles.reason}>{REASON_TEXT[item.reason]}</span>
              </li>
            ))}
          </ul>
        </details>
      )}
    </>
  );
}
```
En `Twin3DPage.tsx`: construir `listItems` desde `location.located` (filtrados por categoría activa) con `status: statuses.get(sensorId)` y `lastSeenAt` del sensor; renderizar `TwinSensorList` y `UnlocatedSensors` bajo el visor (y junto al panel si está abierto), pasando `selection.select`. CSS: `.card` (como en Dashboards), `.sensorList` (lista sin viñetas), `.sensorButton` (ancho completo, `min-height: 44px`, flex con `justify-content: space-between`, borde `--border`, foco visible), `.help`, `.reason` (color `--text-muted`), `.unlocated`.

- [ ] **Step 4: Correr y verificar que pasan**

Run: `pnpm --filter @gd/web test -- twin3d; pnpm --filter @gd/web typecheck; pnpm lint`
Expected: PASS (la prueba de StrictMode de la Task 4 sigue verde).

- [ ] **Step 5: Commit**

```
git add apps/web
git commit -m "feat(web): lista accesible de sensores, sensores sin ubicación y robustez del visor 3D"
```

---

### Task 8: E2E, accesibilidad, 390 px y presupuesto del bundle

**Files:**
- Modify: `apps/web/e2e/twin3d.spec.ts`
- Create: `apps/web/e2e/mobile-twin.spec.ts` (o añadir a `mobile-pages.spec.ts`)

**Interfaces:**
- Consumes: la app en modo mock; helpers `login`, `expectHome`, `waitForAppData`, `ADMIN`, `RESIDENTE`, `PASSWORD`; `AxeBuilder`.
- Produces: escenarios E2E en `tablet` y `escritorio` (y 390 px en `mobile-twin.spec.ts`), más la comprobación del presupuesto del bundle.

- [ ] **Step 1: Escribir los specs**

Completar `e2e/twin3d.spec.ts` (los dos tests de las Tasks 4 y 6 se conservan):
```ts
import AxeBuilder from '@axe-core/playwright';
import { expect, test, type Page } from '@playwright/test';
import { ADMIN, PASSWORD, RESIDENTE, expectHome, login, waitForAppData } from './helpers';

const WCAG = ['wcag2a', 'wcag2aa', 'wcag21a', 'wcag21aa'];

async function openTwin(page: Page, path = '/gemelo') {
  await login(page, ADMIN, PASSWORD, '/login?escenario=critico');
  await expectHome(page);
  await waitForAppData(page);
  await page.goto(path);
  const viewport = page.locator('[data-twin-state]');
  await expect(viewport).toHaveAttribute('data-twin-state', 'ready', { timeout: 60_000 });
  return viewport;
}

test('los sensores se colorean según su estado (escenario crítico)', async ({ page }) => {
  const viewport = await openTwin(page);
  await expect
    .poll(async () => JSON.parse((await viewport.getAttribute('data-status-counts')) ?? '{}'))
    .toEqual({ CRITICAL: 1, WARNING: 1, INFO: 2, OK: 17, OFFLINE: 1, UNKNOWN: 0 });
  await expect(page.getByRole('list', { name: 'Leyenda' })).toContainText('Crítico');
});

test('la lista de sensores es el equivalente por teclado del 3D', async ({ page }) => {
  await openTwin(page);
  const list = page.getByRole('list', { name: 'Sensores en el modelo' });
  await expect(list.getByRole('listitem')).toHaveCount(22);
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
  await expect(page).toHaveURL(/\/gemelo\?sensor=/);
  await expect(page.locator('[data-twin-state]')).toHaveAttribute('data-twin-state', 'ready', { timeout: 60_000 });
  await expect(page.getByRole('complementary', { name: 'Detalle del sensor' })).toBeVisible();
});

test('accesibilidad del visor y su lista', async ({ page }) => {
  await openTwin(page, '/gemelo?sensor=acc-t1-sotano');
  await expect(page.getByRole('complementary', { name: 'Detalle del sensor' })).toBeVisible();
  const results = await new AxeBuilder({ page }).withTags(WCAG).analyze();
  expect(results.violations).toEqual([]);
});

test('sin WebGL: plan B con enlace a la tabla y sin descargar el modelo', async ({ page }) => {
  const requests: string[] = [];
  page.on('request', (r) => requests.push(new URL(r.url()).pathname));
  await page.addInitScript(() => {
    HTMLCanvasElement.prototype.getContext = () => null;
  });
  await login(page, ADMIN, PASSWORD, '/login?escenario=critico');
  await expectHome(page);
  await page.goto('/gemelo');
  await expect(page.getByText('El visor 3D no está disponible en este dispositivo')).toBeVisible();
  await page.getByRole('link', { name: 'Ver la tabla de sensores' }).click();
  await expect(page).toHaveURL(/\/sensores/);
  expect(requests.filter((p) => p.startsWith('/models/') || p.startsWith('/3d/'))).toEqual([]);
});

test('si falla la descarga del modelo se puede reintentar', async ({ page }) => {
  await login(page, ADMIN, PASSWORD, '/login?escenario=critico');
  await expectHome(page);
  await page.route('**/models/sample-1.ifc', (route) => route.abort());
  await page.goto('/gemelo');
  await expect(page.getByRole('alert')).toContainText('No se pudo descargar el modelo 3D.');
  await page.unroute('**/models/sample-1.ifc');
  await page.getByRole('button', { name: 'Reintentar' }).click();
  await expect(page.locator('[data-twin-state]')).toHaveAttribute('data-twin-state', 'ready', { timeout: 60_000 });
});

test('el residente no ve el 3D ni descarga el modelo', async ({ page }) => {
  const requests: string[] = [];
  page.on('request', (r) => requests.push(new URL(r.url()).pathname));
  await login(page, RESIDENTE);
  await expectHome(page);
  await page.goto('/gemelo');
  await expect(page.getByRole('heading', { name: 'Sin permiso' })).toBeVisible();
  expect(requests.filter((p) => p.startsWith('/models/') || p.startsWith('/3d/'))).toEqual([]);
});
```
`e2e/mobile-twin.spec.ts`:
```ts
import { expect, test } from '@playwright/test';
import { ADMIN, PASSWORD, expectHome, login } from './helpers';

test.use({ viewport: { width: 390, height: 844 } });

test('a 390 px el 3D dice que está disponible en tablet o escritorio, sin descargar nada ni desbordar', async ({ page }) => {
  const requests: string[] = [];
  page.on('request', (r) => requests.push(new URL(r.url()).pathname));
  await login(page, ADMIN, PASSWORD, '/login?escenario=critico');
  await expectHome(page);
  await page.goto('/gemelo');
  await expect(page.getByText('Disponible en tablet o escritorio')).toBeVisible();
  const overflow = await page.evaluate(() => document.documentElement.scrollWidth - document.documentElement.clientWidth);
  expect(overflow).toBeLessThanOrEqual(0);
  expect(requests.filter((p) => p.startsWith('/models/') || p.startsWith('/3d/'))).toEqual([]);
});
```

- [ ] **Step 2: Correr la suite completa**

Run: `pnpm lint; pnpm typecheck; pnpm test; pnpm e2e`
Expected: todo en verde en `tablet` y `escritorio` (incluidos los specs de los Planes 1–3). Esperas por condición, nunca `waitForTimeout`. Si axe reporta un problema real (p. ej. contraste de la leyenda, `role="img"` con contenido interactivo, nombres duplicados), corregirlo en la app (CSS/ARIA) y listarlo en el reporte; no debilitar el test. Ningún servidor queda corriendo al terminar.

- [ ] **Step 3: Presupuesto del bundle y activos**

Run: `pnpm --filter @gd/web build`
Expected y a citar en el reporte:
- El chunk `index-*.js` ≤ 536 kB (baseline 531,20 kB; presupuesto +5 kB). Si se pasa, buscar el import estático de `three`/`@thatopen` que se coló.
- Chunks separados: `Twin3DPage-*.js` y el motor (Three.js, `@thatopen`, web-ifc) y un worker; el WASM y el worker de fragments están en `dist/3d/`.
- `grep -rE "unpkg\.com" dist` solo aparece, si aparece, dentro del código de la librería que **no** se ejecuta (se pasa `workerUrl` local y `autoSetWasm: false`); la prueba de red del e2e ("sin descargas de CDN") lo confirma: añadir al test de humo `page.on('request', …)` y verificar que ninguna petición sale a un host distinto de `localhost`.

- [ ] **Step 4: Commit**

```
git add apps/web/e2e
git commit -m "test(web): E2E del gemelo 3D, plan B, accesibilidad, 390 px y presupuesto del bundle"
```

---

## Cobertura del spec en este plan

| Spec | Cubierto en | Pendiente para |
|---|---|---|
| §10.4 Carga: ruta lazy, IFC de ejemplo con progreso, web-ifc WASM, fragments, `dispose()` al salir | Tasks 1, 2, 4 | Worker propio para convertir el IFC fuera del hilo principal (hoy `web-ifc` corre en el hilo del navegador, ver Notas) |
| §10.4 Abstracciones `ModelSource`, `SensorElementMapping`, `Twin3DViewer` | Tasks 3, 4 | Endpoint real del modelo y del mapa (pedido al backend) |
| §10.4 Formato del mapa `model_version` + `mappings[]`; no mapeados en "Sin ubicación en el modelo" | Tasks 2, 3, 7 | `ifc_space` (espacios sin geometría en web-ifc) |
| §10.4 Interacción: órbita/zoom, aislar piso, filtro por categoría, leyenda, clic → panel, `?sensor=` enfoca y resalta | Tasks 4, 5, 6 | Teclas para orbitar la cámara (la lista cubre el acceso por teclado) |
| §10.4 Recolorear al cambiar el mapa de estados sin recargar el modelo | Task 5 | — |
| §10.4 Plan B (sin WebGL / error de carga) | Tasks 4, 7, 8 | — |
| §8.1 `alert:new` invalida el estado de sensores (incluye 3D) | Task 5 (usa la invalidación del Plan 2) | — |
| §11 Móvil: "Disponible en tablet o escritorio"; teclado, contraste, `prefers-reduced-motion`, equivalente accesible | Tasks 4, 6, 7, 8 | — |
| §12 / riesgos: `model_version`, lista de sin mapear; rendimiento de web-ifc con modelo ligero | Tasks 2, 3, 7, 8 | Medición de rendimiento con un IFC real del conjunto |

## Notas de ejecución

- **Decisiones de diseño para revisar con el usuario** (por si alguna se quiere distinta): (1) cada sensor tiene su propio nodo en el IFC de ejemplo, porque web-ifc no dibuja `IfcSpace`; (2) se deja visible el logo de That Open Company que la librería muestra por defecto (se oculta con `world.renderer.showLogo = false`; la librería lo pide como reconocimiento, por eso no se toca sin preguntar); (3) `ifc_space` del mapa se valida pero no tiene efecto visual.
- **Rendimiento:** el chunk del 3D pesa ~6 MB (1,09 MB gzip) más un worker de ~3,3 MB y el WASM; el IFC de ejemplo carga en ~0,4 s. La conversión IFC→fragments corre en el hilo principal del navegador (el worker de fragments solo atiende el modelo ya convertido). Con un IFC real grande habría que preconvertir a `.frag` en el servidor o mover la conversión a un Worker propio.
- **Pedidos al backend (spec §13 #4):** exponer el modelo IFC y el mapa `sensor → ifc_global_id` por API con `model_version`; hasta entonces el front sirve ambos como activos estáticos.
- **Plan 5 (CSP):** el visor necesita `worker-src 'self' blob:` (los workers de fragments se crean con `blob:` internamente) y `script-src 'self' 'wasm-unsafe-eval'` (web-ifc). Sin CDN en ejecución: todo sale de `'self'`. Añadir al contrato de CSP del Plan 5 y a su prueba.
- **Plan 5 (rendimiento):** el chunk de la ruta 3D y los activos de `/3d/` deben cachearse (`Cache-Control: immutable` con hash o versión); la carga diferida del resto de páginas sigue pendiente de ese plan.
- Cada plan nuevo incluye una comprobación a 390 px (aquí: Task 8) y mantiene el límite del chunk inicial.
