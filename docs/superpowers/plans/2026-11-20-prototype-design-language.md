# Rediseño visual "Prototipo Gemelo Digital" — Implementation Plan

> **For agentic workers:** REQUIRED SUB-SKILL: Use superpowers:subagent-driven-development (recommended) or superpowers:executing-plans to implement this plan task-by-task. Steps use checkbox (`- [ ]`) syntax for tracking.

**Goal:** Traer el lenguaje visual del prototipo HTML "Gemelo Digital 3D" (anillo de score, banner de alerta crítica estilo "push", leyenda de niveles, barras semanales con resaltado de anomalías, timeline de mantenimiento) a los componentes reales de `apps/web`, y adoptar su acento de marca teal, sin tocar el visor 3D real, el modelo de edificio único, ni los datos/mocks existentes salvo donde el diseño lo exige explícitamente.

**Architecture:** Cambios aditivos y de bajo radio de impacto sobre componentes existentes: un cambio de tokens de color global, dos restilizados de componentes ya existentes (`HealthScoreCard`, `CriticalBanner`), un componente nuevo compartido (`AlertLevelLegend`), un módulo de dominio nuevo y puro (`consumptionWeekly`) más una función de gráfica (`buildWeeklyAverageOption`) que alimentan un componente nuevo (`WeeklyConsumptionChart`) inyectado en `SensorDetailPanel` solo desde `ConsumptionPage` vía una prop opcional (`renderExtra`), y un restilizado de `TaskList` a formato timeline reutilizando la lógica de orden/fecha ya existente sin tocarla.

**Tech Stack:** React + TypeScript, CSS Modules + variables en `apps/web/src/ui/tokens.css`, Apache ECharts vía `apps/web/src/ui/chart/EChart.tsx`, Vitest + Testing Library + MSW para pruebas, pnpm workspaces (`@gd/domain`, `@gd/api`, `@gd/query`).

**Spec:** [docs/superpowers/specs/2026-11-20-prototype-design-language-design.md](../specs/2026-11-20-prototype-design-language-design.md) (prototipo de referencia completo en [2026-11-20-prototype-reference.html](../specs/2026-11-20-prototype-reference.html))

## Global Constraints

- Solo CSS Modules + `apps/web/src/ui/tokens.css`; no Tailwind ni CSS-in-JS nuevo.
- Gráficas solo vía `apps/web/src/ui/chart/EChart.tsx` y las funciones `build*Option` existentes en `apps/web/src/ui/chart/barOptions.ts`/`timeSeriesOption.ts`.
- Modo oscuro automático vía `@media (prefers-color-scheme: dark)`; no se agrega ningún toggle manual de tema.
- Todo color nuevo o modificado debe cumplir WCAG AA (contraste ≥ 4.5:1) en ambos temas.
- No se modifica `features/twin3d/engine/createTwinEngine.ts`, no se introduce el concepto de "torres", no se toca `ReportsPage.tsx` ni su placeholder "Próximamente".
- No se cambian las fórmulas de `scoreBreakdown`/`healthBand` (pesos 25/10/2/5) ni la lógica de `sortTasks`/`isOverdue` en `@gd/domain`.
- Rango de datos semanales: `RangeKey = '7d'` ya definido en `@gd/domain` (`packages/domain/src/timeRange.ts`); no se agregan rangos nuevos.
- Acento de marca aprobado por el usuario: `#0e6b73` en modo claro, `#4fc3cc` en modo oscuro (valores del propio prototipo; contraste con `--accent-text` verificado ≥ 4.5:1 en ambos temas).
- Umbrales de anomalía semanal (aprobados): barra de un día es `WARNING` si su promedio supera 1.3× el valor base, `CRITICAL` si supera 2×; el valor base es el promedio de los primeros 4 días con datos de la ventana de 7 días.

## Review Focus

- Un acento teal nuevo (`--accent`/`--focus`/`--chart-1`/`--status-info-*`) que no mantenga AA en algún tema haría ilegible texto/botones en toda la app — cubierto extendiendo `alertContrast.test.ts` en la Tarea 1.
- Un medidor de consumo sin lecturas esta semana (sensor nuevo, offline, o rango vacío) no debe romper `WeeklyConsumptionChart` ni mostrar un número inventado — cubierto en la Tarea 7 con un caso de lecturas vacías.
- Abrir el detalle de un sensor que NO es de consumo desde `ConsumptionPage` (vía URL manipulada, p. ej. `?sensor=<id-no-consumo>`) no debe mostrar la sección de consumo semanal — cubierto en la Tarea 7.
- Una tarea de mantenimiento sin `due_date` ni `completed_at` no debe quedar en blanco ni romper el nuevo diseño de columna de fecha del timeline — cubierto en la Tarea 8 reutilizando el texto "Sin fecha de vencimiento" ya existente.
- Varias alertas críticas sin revisar a la vez deben seguir mostrando el banner con el título en plural y el color de severidad correcto tras el restilizado — cubierto en la Tarea 3.

---

## File Structure

**Nuevos:**
- `packages/domain/src/consumptionWeekly.ts` — bucketing diario, línea base y clasificación de anomalía (puro, sin UI).
- `packages/domain/src/consumptionWeekly.test.ts`
- `apps/web/src/ui/AlertLevelLegend.tsx` + `.module.css` + `.test.tsx` — leyenda de niveles de alerta reutilizable.
- `apps/web/src/features/consumption/WeeklyConsumptionChart.tsx` + `WeeklyConsumption.module.css` — gráfica semanal por medidor.

**Modificados:**
- `apps/web/src/ui/tokens.css` — acento teal.
- `apps/web/src/features/alerts/alertContrast.test.ts` — nuevos pares de contraste.
- `apps/web/src/features/home/HealthScoreCard.tsx` + `Home.module.css` — anillo de score.
- `apps/web/src/features/home/CriticalBanner.tsx` + `Home.module.css` — banner estilo "push".
- `apps/web/src/features/alerts/AlertsPage.tsx` — sección de leyenda.
- `apps/web/src/ui/chart/barOptions.ts` + `barOptions.test.ts` — nueva función de gráfica.
- `apps/web/src/features/sensors/SensorDetailPanel.tsx` — prop `renderExtra` opcional.
- `apps/web/src/features/consumption/ConsumptionPage.tsx` + `ConsumptionPage.test.tsx` — integra el panel semanal.
- `apps/web/src/features/maintenance/TaskList.tsx` + `Maintenance.module.css` — columna de fecha tipo timeline.
- `packages/domain/src/index.ts` — exporta `consumptionWeekly`.

---

### Task 1: Acento de marca teal en `tokens.css`

**Files:**
- Modify: `apps/web/src/ui/tokens.css:11,13,18-19,24` (bloque `:root` claro) y `:43,45,50-51,56` (bloque `@media (prefers-color-scheme: dark)`)
- Modify: `apps/web/src/features/alerts/alertContrast.test.ts:31-35` (añade pares)

**Interfaces:**
- Produces: nuevos valores de `--accent`, `--focus`, `--chart-1`, `--status-info-fg`, `--status-info-bg` que consumen todas las tareas siguientes (ninguna otra tarea toca `tokens.css`).

- [ ] **Step 1: Editar `alertContrast.test.ts` para añadir los pares que deben seguir en AA tras el cambio de color**

Añadir a la constante `PAIRS` (línea 31-35):
```ts
const PAIRS: ReadonlyArray<[string, string]> = [
  ['text', 'bg'],
  ['text-muted', 'bg'],
  ['status-offline-fg', 'status-offline-bg'],
  ['accent-text', 'accent'],
  ['status-info-fg', 'status-info-bg'],
];
```

- [ ] **Step 2: Ejecutar el test sobre los valores actuales para confirmar que corre sin errores**

Run: `pnpm --filter @gd/web test -- alertContrast`
Expected: PASS — el azul actual también cumple AA; este paso solo confirma que el test ya lee `accent`/`accent-text`/`status-info-*` correctamente antes de cambiar los colores (la prueba real del cambio es el Step 4, sobre los valores teal).

- [ ] **Step 3: Cambiar los valores en `tokens.css`**

Bloque claro (`:root`, líneas 11,13,18-19,24):
```css
  --accent: #0e6b73;
  --focus: #0e6b73;
  --status-info-fg: #0e6b73;
  --status-info-bg: #dcf3f1;
  --chart-1: #0e6b73;
```
Bloque oscuro (`@media (prefers-color-scheme: dark)`, líneas 43,45,50-51,56):
```css
    --accent: #4fc3cc;
    --focus: #4fc3cc;
    --status-info-fg: #4fc3cc;
    --status-info-bg: #0b2e31;
    --chart-1: #4fc3cc;
```
No se toca `--accent-text` (sigue `#ffffff` en claro, `#0c111d` en oscuro): ya da AA contra los nuevos valores de `--accent`.

- [ ] **Step 4: Ejecutar el test de contraste y confirmar que pasa en ambos temas**

Run: `pnpm --filter @gd/web test -- alertContrast`
Expected: PASS — los 5 pares cumplen `contrast >= 4.5` en `'claro'` y `'oscuro'`.

- [ ] **Step 5: Ejecutar toda la suite de `apps/web` para detectar roturas visuales accidentales de snapshot/texto**

Run: `pnpm --filter @gd/web test`
Expected: PASS (ningún test depende del valor hexadecimal exacto de `--accent`, solo de clases/`data-*`).

- [ ] **Step 6: Commit**

```bash
git add apps/web/src/ui/tokens.css apps/web/src/features/alerts/alertContrast.test.ts
git commit -m "feat(ui): adopta el acento teal del prototipo en los tokens de marca"
```

---

### Task 2: Anillo de score en `HealthScoreCard`

**Files:**
- Modify: `apps/web/src/features/home/HealthScoreCard.tsx` (archivo completo, 46 líneas)
- Modify: `apps/web/src/features/home/Home.module.css:11-13` (agrega `.ring`)
- Test: `apps/web/src/features/home/HomePage.test.tsx` (añade un caso)

**Interfaces:**
- Consumes: `clampScore`, `healthBand`, `scoreBreakdown`, `isStale` de `@gd/domain` (sin cambios); `STATUS_META` de `../../ui/statusMeta` (sin cambios).
- Produces: el mismo contrato visible por texto que ya usan los tests existentes (`{score}`, `BAND_LABEL[band]`, líneas de `deductionLine`); no cambia props ni exports de `HealthScoreCard`.

- [ ] **Step 1: Escribir el test que fija la proporción del anillo**

En `HomePage.test.tsx`, añadir dentro de `describe('HomePage', ...)`:
```ts
it('el anillo de salud refleja el puntaje en su stroke-dashoffset', async () => {
  const services = createTestServices();
  await loginAs(services, 'admin');
  renderApp(services, '/');
  const region = await scoreRegion();
  const ring = region.container.querySelector('circle[data-ring="value"]');
  expect(ring).not.toBeNull();
  // puntaje 96/100 sobre una circunferencia de 314: offset = 314 * (1 - 96/100) ≈ 12.56
  expect(Number(ring!.getAttribute('stroke-dashoffset'))).toBeCloseTo(314 * (1 - 96 / 100), 1);
});
```

- [ ] **Step 2: Ejecutar el test y confirmar que falla**

Run: `pnpm --filter @gd/web test -- HomePage`
Expected: FAIL — no existe `circle[data-ring="value"]`.

- [ ] **Step 3: Añadir el anillo SVG en `HealthScoreCard.tsx`**

Envolver el bloque actual de `scoreRow` con un `<svg>` decorativo (circunferencia `r=50` → perímetro `2πr ≈ 314.16`, mismo valor que usa el prototipo) delante del número, manteniendo intactos los `<span>` de puntaje y el `<span className={styles.band}>` ya existentes:
```tsx
<div className={styles.scoreRow}>
  <svg className={styles.ring} viewBox="0 0 120 120" aria-hidden="true">
    <circle cx="60" cy="60" r="50" fill="none" stroke="var(--border)" strokeWidth="12" />
    <circle
      data-ring="value"
      cx="60" cy="60" r="50" fill="none" strokeWidth="12" strokeLinecap="round"
      stroke={`var(--status-${tone === 'OK' ? 'ok' : tone === 'WARNING' ? 'warning' : 'critical'}-fg)`}
      strokeDasharray="314.16"
      strokeDashoffset={314.16 * (1 - score / 100)}
      transform="rotate(-90 60 60)"
    />
  </svg>
  <p className={styles.score}>…</p>
  <span className={styles.band} data-tone={tone}>…</span>
</div>
```
El resto del componente (deducciones, nota, `staleTag`) queda igual.

- [ ] **Step 4: Añadir `.ring` a `Home.module.css`**

Junto a `.score`/`.scoreMax` (línea 11-13):
```css
.ring { width: 96px; height: 96px; flex: none; }
```

- [ ] **Step 5: Ejecutar el test y confirmar que pasa**

Run: `pnpm --filter @gd/web test -- HomePage`
Expected: PASS.

- [ ] **Step 6: Ejecutar toda la suite de `apps/web/src/features/home`**

Run: `pnpm --filter @gd/web test -- features/home`
Expected: PASS (todos los `HomePage.test.tsx` existentes siguen encontrando el texto por `findByText`, sin depender del nuevo SVG).

- [ ] **Step 7: Commit**

```bash
git add apps/web/src/features/home/HealthScoreCard.tsx apps/web/src/features/home/Home.module.css apps/web/src/features/home/HomePage.test.tsx
git commit -m "feat(home): anillo circular de puntaje en la tarjeta de salud"
```

---

### Task 3: `CriticalBanner` como banner "push" invertido

**Files:**
- Modify: `apps/web/src/features/home/CriticalBanner.tsx` (archivo completo, 30 líneas)
- Modify: `apps/web/src/features/home/Home.module.css:36-60` (`.banner`, `.bannerLink`)
- Test: `apps/web/src/features/home/HomePage.test.tsx`

**Interfaces:**
- Consumes: `useAlerts` de `@gd/query` (sin cambios).
- Produces: mismo `aria-label`/texto/`href` que ya verifican los tests existentes (`'Alertas críticas sin revisar'`, `'1 alerta crítica sin revisar'`, enlace `Ver alerta`/`Ver alertas`).

- [ ] **Step 1: Escribir el test del color de severidad tras el restilizado**

En `HomePage.test.tsx`, dentro del test `'escenario crítico: banner con enlace directo a la alerta'`, añadir:
```ts
const icon = banner.querySelector('[data-severity]');
expect(icon).toHaveAttribute('data-severity', 'CRITICAL');
```

- [ ] **Step 2: Ejecutar el test y confirmar que falla**

Run: `pnpm --filter @gd/web test -- HomePage`
Expected: FAIL — no existe `[data-severity]`.

- [ ] **Step 3: Restilizar `CriticalBanner.tsx`**

Envolver el icono en un `<span>` con `data-severity="CRITICAL"` (coloreado vía CSS, no vía prop de `lucide-react`); mantener el resto del marcado (`title`, `alerts[0]?.message`, el `<Link>`) igual:
```tsx
<h2>
  <span className={styles.severityIcon} data-severity="CRITICAL">
    <OctagonX aria-hidden="true" size={22} />
  </span>
  {title}
</h2>
```

- [ ] **Step 4: Invertir los colores del banner en `Home.module.css` (líneas 36-60)**

```css
.banner {
  display: flex;
  align-items: center;
  justify-content: space-between;
  gap: var(--space-4);
  flex-wrap: wrap;
  padding: var(--space-4) var(--space-6);
  border-radius: var(--radius);
  background: var(--text);
  color: var(--bg);
}
.banner h2 { margin: 0; font-size: 1.125rem; display: flex; align-items: center; gap: var(--space-2); }
.banner p { margin: var(--space-1) 0 0; }
.severityIcon[data-severity='CRITICAL'] { color: var(--status-critical-fg); display: inline-flex; }
.bannerLink {
  min-height: 44px;
  display: inline-flex;
  align-items: center;
  padding: 0 var(--space-4);
  border-radius: var(--radius);
  background: var(--status-critical-fg);
  color: var(--surface);
  font-weight: 700;
  text-decoration: none;
}
```
(Se elimina `border-left` y los `background`/`color` basados en `--status-critical-bg/-fg` del contenedor; el color crítico queda solo en el icono y en el enlace, como en el patrón `.push` del prototipo.)

- [ ] **Step 5: Ejecutar el test y confirmar que pasa**

Run: `pnpm --filter @gd/web test -- HomePage`
Expected: PASS.

- [ ] **Step 6: Commit**

```bash
git add apps/web/src/features/home/CriticalBanner.tsx apps/web/src/features/home/Home.module.css apps/web/src/features/home/HomePage.test.tsx
git commit -m "feat(home): CriticalBanner adopta el estilo de banner oscuro del prototipo"
```

---

### Task 4: `AlertLevelLegend` y su integración en `AlertsPage`

**Files:**
- Create: `apps/web/src/ui/AlertLevelLegend.tsx`
- Create: `apps/web/src/ui/AlertLevelLegend.module.css`
- Create: `apps/web/src/ui/AlertLevelLegend.test.tsx`
- Modify: `apps/web/src/features/alerts/AlertsPage.tsx:70-71` (inserta la sección)
- Test: `apps/web/src/features/alerts/AlertsPage.test.tsx` (un caso nuevo)

**Interfaces:**
- Consumes: `StatusBadge` de `../../ui/StatusBadge` (export ya existente, sin cambios) y `type { StatusLevel }` de `@gd/domain`.
- Produces: `export function AlertLevelLegend(): JSX.Element` sin props, reutilizable desde cualquier página.

- [ ] **Step 1: Escribir el test del componente**

`apps/web/src/ui/AlertLevelLegend.test.tsx`:
```tsx
import { render, screen } from '@testing-library/react';
import { describe, expect, it } from 'vitest';
import { AlertLevelLegend } from './AlertLevelLegend';

describe('AlertLevelLegend', () => {
  it('lista los 4 niveles con su descripción corta', () => {
    render(<AlertLevelLegend />);
    expect(screen.getByText('Crítico').closest('li')).toHaveTextContent('Intervención inmediata.');
    expect(screen.getByText('Advertencia').closest('li')).toHaveTextContent('Revisión técnica en 48–72 h.');
    expect(screen.getByText('Informativo').closest('li')).toHaveTextContent('Programar revisión.');
    expect(screen.getByText('Normal').closest('li')).toHaveTextContent('Todo en orden.');
  });
});
```

- [ ] **Step 2: Ejecutar el test y confirmar que falla**

Run: `pnpm --filter @gd/web test -- AlertLevelLegend`
Expected: FAIL — el módulo no existe.

- [ ] **Step 3: Implementar `AlertLevelLegend.tsx`**

```tsx
import type { StatusLevel } from '@gd/domain';
import { StatusBadge } from './StatusBadge';
import styles from './AlertLevelLegend.module.css';

const LEGEND_LEVELS: StatusLevel[] = ['CRITICAL', 'WARNING', 'INFO', 'OK'];
const LEVEL_DESCRIPTION: Record<(typeof LEGEND_LEVELS)[number], string> = {
  CRITICAL: 'Intervención inmediata.',
  WARNING: 'Revisión técnica en 48–72 h.',
  INFO: 'Programar revisión.',
  OK: 'Todo en orden.',
};

export function AlertLevelLegend() {
  return (
    <ul className={styles.legend}>
      {LEGEND_LEVELS.map((level) => (
        <li key={level}>
          <StatusBadge level={level} />
          <span className={styles.description}>{LEVEL_DESCRIPTION[level]}</span>
        </li>
      ))}
    </ul>
  );
}
```

- [ ] **Step 4: Estilos en `AlertLevelLegend.module.css`**

```css
.legend { display: grid; grid-template-columns: repeat(auto-fit, minmax(220px, 1fr)); gap: var(--space-3); list-style: none; margin: 0; padding: 0; }
.legend li { display: flex; align-items: center; gap: var(--space-2); }
.description { color: var(--text-muted); font-size: 0.875rem; }
```

- [ ] **Step 5: Ejecutar el test del componente y confirmar que pasa**

Run: `pnpm --filter @gd/web test -- AlertLevelLegend`
Expected: PASS.

- [ ] **Step 6: Escribir el test de integración en `AlertsPage.test.tsx`**

```ts
it('muestra la leyenda de niveles de alerta', async () => {
  await openAlerts('admin');
  expect(screen.getByRole('heading', { name: 'Niveles de alerta' })).toBeInTheDocument();
  expect(screen.getByText('Todo en orden.')).toBeInTheDocument();
});
```

- [ ] **Step 7: Ejecutar el test y confirmar que falla**

Run: `pnpm --filter @gd/web test -- AlertsPage`
Expected: FAIL — no existe el heading "Niveles de alerta".

- [ ] **Step 8: Insertar la sección en `AlertsPage.tsx` (entre las líneas 70 y 71, justo después de cerrar `.layout` y antes de cerrar `.page`)**

```tsx
      <section aria-labelledby="legend-title">
        <h2 id="legend-title">Niveles de alerta</h2>
        <AlertLevelLegend />
      </section>
```
Añadir el import: `import { AlertLevelLegend } from '../../ui/AlertLevelLegend';`

- [ ] **Step 9: Ejecutar el test y confirmar que pasa**

Run: `pnpm --filter @gd/web test -- AlertsPage`
Expected: PASS.

- [ ] **Step 10: Commit**

```bash
git add apps/web/src/ui/AlertLevelLegend.tsx apps/web/src/ui/AlertLevelLegend.module.css apps/web/src/ui/AlertLevelLegend.test.tsx apps/web/src/features/alerts/AlertsPage.tsx apps/web/src/features/alerts/AlertsPage.test.tsx
git commit -m "feat(alerts): agrega la leyenda de niveles de alerta del prototipo"
```

---

### Task 5: Dominio puro `consumptionWeekly`

**Files:**
- Create: `packages/domain/src/consumptionWeekly.ts`
- Create: `packages/domain/src/consumptionWeekly.test.ts`
- Modify: `packages/domain/src/index.ts:15` (añade el export)

**Interfaces:**
- Consumes: `type { SeriesPoint }` de `./series`; `type { TimeWindow }`, `DAY_MS`, `bogotaDayStart` de `./timeRange`; `addDays`, `bogotaToday` de `./reports`.
- Produces (consumidos por la Tarea 6 y la Tarea 7):
  - `interface DailyAverage { from: number; to: number; average: number | null }`
  - `function weeklyDayWindows(now: Date, days?: number): TimeWindow[]`
  - `function dailyAverages(points: readonly SeriesPoint[], windows: readonly TimeWindow[]): DailyAverage[]`
  - `function weeklyBaseline(averages: readonly DailyAverage[], referenceDays?: number): number | null`
  - `type WeeklyAnomalyLevel = 'OK' | 'WARNING' | 'CRITICAL'`
  - `function weeklyAnomalyLevel(average: number, baseline: number): WeeklyAnomalyLevel`
  - `function primaryMetricKey(sensorType: string): string | null`
  - `function weeklyVariationPct(average: number, baseline: number): number`
  - `const WEEKLY_DAYS = 7`, `WEEKLY_BASELINE_REFERENCE_DAYS = 4`, `WEEKLY_WARN_FACTOR = 1.3`, `WEEKLY_BAD_FACTOR = 2`

- [ ] **Step 1: Escribir los tests en `consumptionWeekly.test.ts`**

```ts
import { describe, expect, it } from 'vitest';
import {
  dailyAverages,
  primaryMetricKey,
  weeklyAnomalyLevel,
  weeklyBaseline,
  weeklyDayWindows,
  weeklyVariationPct,
} from './consumptionWeekly';
import type { SeriesPoint } from './series';

describe('weeklyDayWindows', () => {
  it('da 7 ventanas de 24 h consecutivas que terminan hoy', () => {
    const windows = weeklyDayWindows(new Date('2026-10-02T15:00:00Z'));
    expect(windows).toHaveLength(7);
    for (const w of windows) expect(w.to - w.from).toBe(24 * 3_600_000);
    expect(windows[0]!.from).toBeLessThan(windows[6]!.from);
    expect(windows[6]!.to).toBeGreaterThan(Date.parse('2026-10-02T00:00:00Z'));
  });
});

describe('dailyAverages', () => {
  const windows = [{ from: 0, to: 100 }, { from: 100, to: 200 }];
  it('promedia los puntos que caen en cada ventana', () => {
    const points: SeriesPoint[] = [[10, 2], [50, 4], [150, 10]];
    expect(dailyAverages(points, windows)).toEqual([
      { from: 0, to: 100, average: 3 },
      { from: 100, to: 200, average: 10 },
    ]);
  });
  it('una ventana sin lecturas da average null, no NaN ni 0', () => {
    expect(dailyAverages([], windows)).toEqual([
      { from: 0, to: 100, average: null },
      { from: 100, to: 200, average: null },
    ]);
  });
});

describe('weeklyBaseline', () => {
  it('promedia los primeros 4 días con datos, ignorando los null y los días 5+', () => {
    const averages = [
      { from: 0, to: 1, average: 2 },
      { from: 1, to: 2, average: null },
      { from: 2, to: 3, average: 4 },
      { from: 3, to: 4, average: 6 },
      { from: 4, to: 5, average: 1000 },
    ];
    expect(weeklyBaseline(averages)).toBe(4); // (2+4+6)/3
  });
  it('sin ningún dato en los días de referencia da null', () => {
    expect(weeklyBaseline([{ from: 0, to: 1, average: null }])).toBeNull();
  });
});

describe('weeklyAnomalyLevel', () => {
  it('OK hasta 1.3x, WARNING hasta 2x, CRITICAL por encima', () => {
    expect(weeklyAnomalyLevel(12, 10)).toBe('OK');
    expect(weeklyAnomalyLevel(14, 10)).toBe('WARNING');
    expect(weeklyAnomalyLevel(21, 10)).toBe('CRITICAL');
  });
});

describe('primaryMetricKey', () => {
  it('mapea el sensor de consumo a su métrica principal; null si no aplica', () => {
    expect(primaryMetricKey('water_flow')).toBe('flow');
    expect(primaryMetricKey('power')).toBe('power');
    expect(primaryMetricKey('co2')).toBeNull();
  });
});

describe('weeklyVariationPct', () => {
  it('redondea el porcentaje con signo frente a la línea base', () => {
    expect(weeklyVariationPct(12.5, 10)).toBe(25);
    expect(weeklyVariationPct(5, 10)).toBe(-50);
  });
});
```

- [ ] **Step 2: Ejecutar los tests y confirmar que fallan**

Run: `pnpm --filter @gd/domain test -- consumptionWeekly`
Expected: FAIL — el módulo no existe.

- [ ] **Step 3: Implementar `consumptionWeekly.ts`**

Un día es `[from, to)`; `weeklyDayWindows` usa `bogotaToday`/`addDays`/`bogotaDayStart` (ya usados por `reports.ts` para el mismo tipo de cálculo de "día de Bogotá") para que la barra de "hoy" corresponda al día civil en Bogotá, no al día UTC usado internamente por el caché de lecturas. `dailyAverages` es un filtro + media simple por ventana. `weeklyBaseline` promedia los primeros `referenceDays` valores no nulos. `weeklyAnomalyLevel` compara contra `WEEKLY_BAD_FACTOR`/`WEEKLY_WARN_FACTOR`. `primaryMetricKey` es un mapa fijo `{ water_flow: 'flow', power: 'power' }` (son los dos únicos `sensor_type` con `category: 'consumption'` en todo el sistema, ver `apps/web/src/mocks/seed.ts`).

- [ ] **Step 4: Ejecutar los tests y confirmar que pasan**

Run: `pnpm --filter @gd/domain test -- consumptionWeekly`
Expected: PASS.

- [ ] **Step 5: Exportar el módulo desde `index.ts`**

Añadir después de la línea 15 (`export * from './reports';`):
```ts
export * from './consumptionWeekly';
```

- [ ] **Step 6: Ejecutar toda la suite de `@gd/domain`**

Run: `pnpm --filter @gd/domain test`
Expected: PASS.

- [ ] **Step 7: Commit**

```bash
git add packages/domain/src/consumptionWeekly.ts packages/domain/src/consumptionWeekly.test.ts packages/domain/src/index.ts
git commit -m "feat(domain): agrega el cálculo de promedios diarios y anomalías semanales de consumo"
```

---

### Task 6: `buildWeeklyAverageOption` en `barOptions.ts`

**Files:**
- Modify: `apps/web/src/ui/chart/barOptions.ts` (añade función al final, después de la línea 88)
- Modify: `apps/web/src/ui/chart/barOptions.test.ts` (añade `describe` al final, después de la línea 55)

**Interfaces:**
- Consumes: `type { WeeklyAnomalyLevel }` de `@gd/domain` (Tarea 5); `ChartTheme`, `DEFAULT_CHART_THEME` de `./palette`; `escapeHtml` de `./timeSeriesOption`; `formatNumber` de `@gd/domain` (ya importado en el archivo).
- Produces (consumido por la Tarea 7): `function buildWeeklyAverageOption(input: { unit: string; labels: string[]; averages: (number | null)[]; levels: WeeklyAnomalyLevel[]; baseline: number | null; colors: { ok: string; warning: string; critical: string }; theme?: ChartTheme }): EChartsCoreOption`

- [ ] **Step 1: Escribir los tests**

Añadir al final de `barOptions.test.ts`:
```ts
describe('buildWeeklyAverageOption', () => {
  const colors = { ok: '#ok', warning: '#w', critical: '#c' };
  it('colorea cada barra según su nivel de anomalía', () => {
    const option = buildWeeklyAverageOption({
      unit: 'm³/h',
      labels: ['L', 'M', 'X', 'J', 'V', 'S', 'D'],
      averages: [3, 3, 3, 3, 4, 6, 9],
      levels: ['OK', 'OK', 'OK', 'OK', 'OK', 'WARNING', 'CRITICAL'],
      baseline: 3,
      colors,
    }) as Record<string, any>;
    expect(option.series[0].data.map((d: any) => d.itemStyle.color)).toEqual([
      '#ok', '#ok', '#ok', '#ok', '#ok', '#w', '#c',
    ]);
  });
  it('dibuja una línea punteada en el valor base', () => {
    const option = buildWeeklyAverageOption({
      unit: 'kW', labels: ['L'], averages: [5], levels: ['OK'], baseline: 5, colors,
    }) as Record<string, any>;
    expect(option.series[0].markLine.data).toEqual([{ yAxis: 5 }]);
  });
  it('sin línea base no dibuja markLine', () => {
    const option = buildWeeklyAverageOption({
      unit: 'kW', labels: ['L'], averages: [null], levels: ['OK'], baseline: null, colors,
    }) as Record<string, any>;
    expect(option.series[0].markLine).toBeUndefined();
  });
  it('el tooltip dice "Sin datos" para un día sin lecturas', () => {
    const option = buildWeeklyAverageOption({
      unit: 'm³/h', labels: ['L'], averages: [null], levels: ['OK'], baseline: null, colors,
    }) as Record<string, any>;
    expect(option.tooltip.formatter([{ name: 'L', value: null }])).toBe('L: Sin datos');
  });
});
```

- [ ] **Step 2: Ejecutar los tests y confirmar que fallan**

Run: `pnpm --filter @gd/web test -- barOptions`
Expected: FAIL — `buildWeeklyAverageOption` no existe.

- [ ] **Step 3: Implementar `buildWeeklyAverageOption` al final de `barOptions.ts`**

Sigue el mismo patrón que `buildComparisonOption` (grid, ejes, tema): eje X categórico con `labels`, eje Y numérico con `name: unit`; una sola serie `bar` cuyo `data[i].itemStyle.color` sale de `colors[levels[i].toLowerCase()]` (mapear `OK→ok`, `WARNING→warning`, `CRITICAL→critical`); si `baseline !== null`, la serie lleva `markLine: { symbol: 'none', lineStyle: { type: 'dashed', color: theme.muted }, data: [{ yAxis: baseline }], label: { show: false } }`; el `tooltip.formatter` recibe el array de ECharts (`trigger: 'axis'`) y para cada punto imprime `'Sin datos'` si `value === null`, o `formatNumber(value) + ' ' + unit` si no, escapando con `escapeHtml` igual que `buildComparisonOption`.

- [ ] **Step 4: Ejecutar los tests y confirmar que pasan**

Run: `pnpm --filter @gd/web test -- barOptions`
Expected: PASS.

- [ ] **Step 5: Commit**

```bash
git add apps/web/src/ui/chart/barOptions.ts apps/web/src/ui/chart/barOptions.test.ts
git commit -m "feat(ui): agrega la opción de gráfica de barras semanales con anomalías"
```

---

### Task 7: `WeeklyConsumptionChart` integrado en `ConsumptionPage`

**Files:**
- Create: `apps/web/src/features/consumption/WeeklyConsumptionChart.tsx`
- Create: `apps/web/src/features/consumption/WeeklyConsumption.module.css`
- Modify: `apps/web/src/features/sensors/SensorDetailPanel.tsx:17-24,103` (prop `renderExtra`)
- Modify: `apps/web/src/features/consumption/ConsumptionPage.tsx:1-13,97-105` (usa `renderExtra`)
- Modify: `apps/web/src/features/consumption/ConsumptionPage.test.tsx` (casos nuevos)

**Interfaces:**
- Consumes: `dailyAverages`, `weeklyAnomalyLevel`, `weeklyBaseline`, `weeklyDayWindows`, `primaryMetricKey`, `weeklyVariationPct`, `type WeeklyAnomalyLevel`, `readingsToSeries` de `@gd/domain` (Tarea 5); `buildWeeklyAverageOption` de `../../ui/chart/barOptions` (Tarea 6); `useSensorReadings` de `@gd/query`; `chartTheme`, `seriesPalette`, `statusPalette` de `../../ui/chart/palette`; `EChart` de `../../ui/chart/EChart`; `errorMessage` de `../../app/errorMessage`; `Button` de `../../ui/Button`.
- Produces: `export function WeeklyConsumptionChart({ sensor }: { sensor: Sensor }): JSX.Element | null`; `SensorDetailPanel` gana la prop opcional `renderExtra?: (sensor: Sensor) => ReactNode` (sin romper los otros 4 llamadores, que no la pasan).

- [ ] **Step 1: Escribir el test de dominio-a-UI más simple: el panel no aparece para un sensor que no es de consumo**

En `ConsumptionPage.test.tsx`, añadir:
```ts
it('un sensor que no es de consumo abierto por URL no muestra el panel de consumo semanal', async () => {
  const services = createTestServices();
  await loginAs(services, 'admin');
  renderApp(services, '/consumos?sensor=acc-t1-sotano');
  await screen.findByRole('complementary', { name: 'Detalle del sensor' });
  expect(screen.queryByRole('heading', { name: 'Consumo semanal' })).not.toBeInTheDocument();
});
```

- [ ] **Step 2: Ejecutar y confirmar que falla por ausencia del heading esperado en el siguiente paso (o pasa trivialmente por no existir aún `renderExtra`)**

Run: `pnpm --filter @gd/web test -- ConsumptionPage`
Expected: PASS ya mismo (no hay `renderExtra` todavía, así que el heading nunca aparece) — este test queda como regresión preventiva; el siguiente test es el que primero debe fallar.

- [ ] **Step 3: Escribir el test positivo**

```ts
it('el detalle de un medidor muestra la sección de consumo semanal', async () => {
  const services = createTestServices();
  await loginAs(services, 'admin');
  renderApp(services, '/consumos');
  await userEvent.click(await screen.findByRole('link', { name: /Medidor acueducto principal/ }));
  const detail = within(await screen.findByRole('complementary', { name: 'Detalle del sensor' }));
  expect(await detail.findByRole('heading', { name: 'Consumo semanal' })).toBeInTheDocument();
  expect(detail.getByRole('img', { name: /Promedio diario de Medidor acueducto principal, últimos 7 días/ })).toBeInTheDocument();
  expect(detail.getByText(/El consumo de Medidor acueducto principal/)).toBeInTheDocument();
});

it('un medidor sin lecturas esta semana no rompe el panel y lo dice', async () => {
  server.use(http.get('*/api/v1/sensors/:id/data', () => HttpResponse.json([])));
  const services = createTestServices();
  await loginAs(services, 'admin');
  renderApp(services, '/consumos');
  await userEvent.click(await screen.findByRole('link', { name: /Medidor acueducto principal/ }));
  const detail = within(await screen.findByRole('complementary', { name: 'Detalle del sensor' }));
  expect(await detail.findByText('No hay suficientes lecturas esta semana para comparar el consumo.')).toBeInTheDocument();
});
```
(Importar al inicio del archivo lo que falte: `userEvent` de `@testing-library/user-event`, `http`/`HttpResponse` de `msw`, `server` de `../../mocks/server`.)

- [ ] **Step 4: Ejecutar y confirmar que ambos fallan**

Run: `pnpm --filter @gd/web test -- ConsumptionPage`
Expected: FAIL — no existe `WeeklyConsumptionChart` ni el heading "Consumo semanal".

- [ ] **Step 5: Añadir `renderExtra` a `SensorDetailPanelProps` y renderizarlo**

En `SensorDetailPanel.tsx`, interfaz (líneas 17-22):
```ts
interface SensorDetailPanelProps {
  sensorId: string;
  range: RangeKey;
  onRangeChange: (range: RangeKey) => void;
  onClose: () => void;
  renderExtra?: (sensor: Sensor) => ReactNode;
}
```
Importar `type { ReactNode } from 'react'` y `type { Sensor } from '@gd/api'`. Añadir `renderExtra` a la desestructuración de la función (línea 24). Insertar justo después de `<SensorSeriesPanel .../>` (línea 103):
```tsx
          {renderExtra?.(sensor)}
```

- [ ] **Step 6: Implementar `WeeklyConsumptionChart.tsx`**

```tsx
import type { Sensor } from '@gd/api';
import {
  dailyAverages,
  primaryMetricKey,
  readingsToSeries,
  weeklyAnomalyLevel,
  weeklyBaseline,
  weeklyDayWindows,
  weeklyVariationPct,
  type WeeklyAnomalyLevel,
} from '@gd/domain';
import { useSensorReadings } from '@gd/query';
import { useMemo } from 'react';
import { errorMessage } from '../../app/errorMessage';
import { Button } from '../../ui/Button';
import { EChart } from '../../ui/chart/EChart';
import { buildWeeklyAverageOption } from '../../ui/chart/barOptions';
import { chartTheme, seriesPalette, statusPalette } from '../../ui/chart/palette';
import styles from './WeeklyConsumption.module.css';

const weekdayFormat = new Intl.DateTimeFormat('es-CO', { timeZone: 'America/Bogota', weekday: 'short' });

export function WeeklyConsumptionChart({ sensor }: { sensor: Sensor }) {
  const key = primaryMetricKey(sensor.sensor_type);
  const data = useSensorReadings(key ? sensor.sensor_id : null, '7d');
  const raw = useMemo(() => readingsToSeries(data.readings, data.window), [data.readings, data.window]);
  const windows = useMemo(() => weeklyDayWindows(new Date()), []);
  const points = key ? raw[key] ?? [] : [];
  const averages = useMemo(() => dailyAverages(points, windows), [points, windows]);
  const baseline = useMemo(() => weeklyBaseline(averages), [averages]);

  if (!key) return null;
  if (data.isPending) {
    return <div className={styles.skeleton} role="status" aria-busy="true" aria-label="Cargando consumo semanal" />;
  }
  if (data.isError && !data.partialError) {
    return (
      <section className={styles.panel} aria-label={`Consumo semanal de ${sensor.name}`}>
        <h3>Consumo semanal</h3>
        <div className={styles.error} role="alert">
          <p>{errorMessage(data.error)}</p>
          <Button variant="secondary" onClick={data.refetch}>Reintentar</Button>
        </div>
      </section>
    );
  }

  const levels: WeeklyAnomalyLevel[] = averages.map((d) =>
    d.average === null || baseline === null ? 'OK' : weeklyAnomalyLevel(d.average, baseline),
  );
  const labels = windows.map((w) => weekdayFormat.format(new Date(w.from)));
  const statusColors = statusPalette();
  const option = buildWeeklyAverageOption({
    unit: sensor.unit ?? '',
    labels,
    averages: averages.map((d) => d.average),
    levels,
    baseline,
    colors: { ok: seriesPalette()[0] ?? statusColors.OK, warning: statusColors.WARNING, critical: statusColors.CRITICAL },
    theme: chartTheme(),
  });
  const last = averages[averages.length - 1];
  const insight =
    last?.average === null || last?.average === undefined || baseline === null
      ? 'No hay suficientes lecturas esta semana para comparar el consumo.'
      : buildInsight(sensor.name, weeklyVariationPct(last.average, baseline));

  return (
    <section className={styles.panel} aria-label={`Consumo semanal de ${sensor.name}`}>
      <h3>Consumo semanal</h3>
      <EChart option={option} label={`Promedio diario de ${sensor.name}, últimos 7 días`} height={200} />
      <p className={styles.insight}>{insight}</p>
    </section>
  );
}

function buildInsight(name: string, pct: number): string {
  if (pct > 25) return `El consumo de ${name} está ${pct}% sobre su tasa promedio habitual. El sistema lo marca como posible anomalía.`;
  return `El consumo de ${name} está dentro de lo esperado (${pct > 0 ? '+' : ''}${pct}% vs. promedio de la semana).`;
}
```

- [ ] **Step 7: Estilos en `WeeklyConsumption.module.css`**

```css
.panel { display: grid; gap: var(--space-2); margin-top: var(--space-4); }
.panel h3 { margin: 0; font-size: 1rem; }
.insight { margin: 0; padding: var(--space-3); background: var(--bg); border-radius: var(--radius); font-size: 0.875rem; }
.skeleton { height: 200px; border-radius: var(--radius); background: var(--border); }
.error { margin: 0; padding: var(--space-3); border-radius: var(--radius); background: var(--status-critical-bg); color: var(--status-critical-fg); }
```

- [ ] **Step 8: Conectar `ConsumptionPage.tsx`**

Añadir el import: `import { WeeklyConsumptionChart } from './WeeklyConsumptionChart';`. Cambiar el uso de `<SensorDetailPanel>` (líneas 97-105):
```tsx
        {selection.view.sensorId && (
          <SensorDetailPanel
            key={selection.view.sensorId}
            sensorId={selection.view.sensorId}
            range={selection.view.range}
            onRangeChange={selection.setRange}
            onClose={selection.close}
            renderExtra={(sensor) => (sensor.category === 'consumption' ? <WeeklyConsumptionChart sensor={sensor} /> : null)}
          />
        )}
```

- [ ] **Step 9: Ejecutar los tests de la Tarea y confirmar que todos pasan**

Run: `pnpm --filter @gd/web test -- ConsumptionPage SensorDetailPanel`
Expected: PASS — incluye el test negativo del Step 1 (sigue en verde), los dos nuevos del Step 3, y la suite completa existente de `SensorDetailPanel.test.tsx` (la prop es opcional, sin impacto en sus 5 llamadores actuales).

- [ ] **Step 10: Ejecutar toda la suite de `apps/web`**

Run: `pnpm --filter @gd/web test`
Expected: PASS.

- [ ] **Step 11: Commit**

```bash
git add apps/web/src/features/consumption/WeeklyConsumptionChart.tsx apps/web/src/features/consumption/WeeklyConsumption.module.css apps/web/src/features/sensors/SensorDetailPanel.tsx apps/web/src/features/consumption/ConsumptionPage.tsx apps/web/src/features/consumption/ConsumptionPage.test.tsx
git commit -m "feat(consumption): gráfica semanal con resaltado de anomalías por medidor"
```

---

### Task 8: `TaskList` con columna de fecha tipo timeline

**Files:**
- Modify: `apps/web/src/features/maintenance/TaskList.tsx` (archivo completo, 59 líneas)
- Modify: `apps/web/src/features/maintenance/Maintenance.module.css:20-31` (`.task`, nuevas `.taskWhen`/`.taskBody`)

**Interfaces:**
- Consumes: `formatDateTime`, `formatDue`, `isOverdue` de `@gd/domain` (sin cambios); `sortTasks` ya se aplica antes de llegar a `TaskList` desde `MaintenancePage.tsx` (sin cambios).
- Produces: mismo contrato de props (`TaskListProps` sin cambios) y mismos textos visibles que ya cubren `MaintenancePage.test.tsx` ('Vencida', 'Sin fecha de vencimiento', `/^Vence el /`, `/^Completada el /`), solo reubicados en un `<time>` a la izquierda.

- [ ] **Step 1: Confirmar con un test que el texto de fecha queda dentro de un elemento `<time>` dedicado (columna izquierda)**

En `MaintenancePage.test.tsx`, añadir dentro de `describe('página de mantenimiento', ...)`, usando el helper `openMaintenance()` ya definido en el archivo (línea 11) y el escenario por defecto (que ya tiene, en "Tareas pendientes", una vencida, una con fecha y una con `'Sin fecha de vencimiento'`, ver test de la línea 19):
```ts
it('la fecha de cada tarea queda en su propia columna de tipo <time>', async () => {
  await openMaintenance();
  const list = await screen.findByRole('list', { name: 'Tareas pendientes' });
  const times = within(list).getAllByRole('listitem').map((item) => item.querySelector('time'));
  expect(times.every((t) => t !== null)).toBe(true);
  expect(times.some((t) => t!.textContent === 'Sin fecha de vencimiento')).toBe(true);
});
```

- [ ] **Step 2: Ejecutar y confirmar que falla**

Run: `pnpm --filter @gd/web test -- MaintenancePage`
Expected: FAIL — hoy la fecha está en un `<span>` dentro de `.meta`, no en un `<time>`.

- [ ] **Step 3: Reescribir `TaskList.tsx`**

```tsx
import type { MaintenanceTask } from '@gd/api';
import { formatDateTime, formatDue, isOverdue } from '@gd/domain';
import { TriangleAlert } from 'lucide-react';
import { Button } from '../../ui/Button';
import styles from './Maintenance.module.css';

interface TaskListProps {
  tasks: MaintenanceTask[];
  now: Date;
  label: string;
  canAct: boolean;
  onComplete: (task: MaintenanceTask) => void;
  onViewEvidence: (task: MaintenanceTask) => void;
}

function whenText(task: MaintenanceTask): string {
  if (task.status === 'DONE') return `Completada el ${formatDateTime(task.completed_at)}`;
  return task.due_date ? `Vence el ${formatDue(task.due_date)}` : 'Sin fecha de vencimiento';
}

export function TaskList({ tasks, now, label, canAct, onComplete, onViewEvidence }: TaskListProps) {
  return (
    <ul className={styles.list} aria-label={label}>
      {tasks.map((task) => {
        const overdue = isOverdue(task, now);
        const open = task.status !== 'DONE';
        return (
          <li key={task.id} className={styles.task} data-overdue={overdue ? 'true' : undefined}>
            <time className={styles.taskWhen}>{whenText(task)}</time>
            <div className={styles.taskBody}>
              <p className={styles.description}>{task.description}</p>
              {overdue && (
                <p className={styles.meta}>
                  <span className={styles.badge}>
                    <TriangleAlert aria-hidden="true" size={16} />
                    Vencida
                  </span>
                </p>
              )}
              <div className={styles.actions}>
                {open &&
                  (canAct ? (
                    <Button aria-label={`Completar: ${task.description}`} onClick={() => onComplete(task)}>
                      Completar
                    </Button>
                  ) : (
                    <span className={styles.note}>Disponible en tablet o escritorio</span>
                  ))}
                {task.status === 'DONE' && task.evidence_url && (
                  <Button variant="secondary" aria-label={`Ver evidencia: ${task.description}`} onClick={() => onViewEvidence(task)}>
                    Ver evidencia
                  </Button>
                )}
              </div>
            </div>
          </li>
        );
      })}
    </ul>
  );
}
```

- [ ] **Step 4: Ajustar `Maintenance.module.css` (reemplazar el bloque de `.task` en líneas 20-31 y añadir las clases nuevas)**

```css
.task {
  display: grid;
  grid-template-columns: 72px 1fr;
  gap: var(--space-3);
  padding: var(--space-3) var(--space-4);
  border: 1px solid var(--border);
  border-radius: var(--radius);
  background: var(--surface);
  min-width: 0;
}
.task[data-overdue='true'] { border-color: var(--status-critical-fg); }
.taskWhen { color: var(--text-muted); font-size: 0.8125rem; }
.taskBody { display: grid; gap: var(--space-2); min-width: 0; }
.description { margin: 0; font-weight: 600; overflow-wrap: anywhere; }
.meta { margin: 0; display: flex; flex-wrap: wrap; gap: var(--space-2); align-items: center; color: var(--text-muted); font-size: 0.875rem; }
```
(El resto del archivo —`.badge`, `.actions`, `.note`, `.form`, etc.— queda igual.)

- [ ] **Step 5: Ejecutar el test nuevo y confirmar que pasa**

Run: `pnpm --filter @gd/web test -- MaintenancePage`
Expected: PASS.

- [ ] **Step 6: Ejecutar toda la suite de mantenimiento para confirmar que no se rompió nada existente**

Run: `pnpm --filter @gd/web test -- features/maintenance`
Expected: PASS (todos los textos `'Vencida'`, `'Sin fecha de vencimiento'`, `/^Vence el /`, `/^Completada el /` siguen presentes, solo movidos de contenedor).

- [ ] **Step 7: Commit**

```bash
git add apps/web/src/features/maintenance/TaskList.tsx apps/web/src/features/maintenance/Maintenance.module.css apps/web/src/features/maintenance/MaintenancePage.test.tsx
git commit -m "feat(maintenance): columna de fecha tipo timeline en la lista de tareas"
```

---

## Al terminar todas las tareas

- [ ] Ejecutar la suite completa del monorepo una vez más: `pnpm -r test`
- [ ] Revisar visualmente en el navegador (modo claro y oscuro) las páginas tocadas: `/`, `/alertas`, `/consumos` (con un medidor abierto), `/mantenimiento`.
