import {
  weeklyAnomalyLevel,
  weeklyBaseline,
  type DailyAverage,
  type WeeklyAnomalyLevel,
} from '@gd/domain';
import { POLL_INTERVALS_MS, useDashboardConsumptionDaily } from '@gd/query';
import { useMemo, useState } from 'react';
import { DataState } from '../../ui/DataState';
import { EChart } from '../../ui/chart/EChart';
import { buildWeeklyAverageOption } from '../../ui/chart/barOptions';
import { chartTheme, seriesPalette, statusPalette } from '../../ui/chart/palette';
import { COMMON_NAME, useSelectedTower } from '../towers/TowerProvider';
import styles from './WeeklyConsumption.module.css';
import { describeWeeklyInsight } from './WeeklyConsumptionChart';

type Metric = 'energy' | 'water';
const METRICS: Record<Metric, { label: string; unit: string; noun: string }> = {
  energy: { label: 'Energía', unit: 'kWh', noun: 'energía' },
  water: { label: 'Agua', unit: 'm³', noun: 'agua' },
};
const weekday = new Intl.DateTimeFormat('es-CO', { timeZone: 'UTC', weekday: 'short' });

/** Tarjeta "Consumo de zonas comunes" del prototipo: barras de los últimos 7 días con Energía/Agua y lectura en texto. */
export function ConsumptionWeekCard() {
  const { scope, tower } = useSelectedTower();
  const daily = useDashboardConsumptionDaily(scope);
  const [metric, setMetric] = useState<Metric>('energy');
  const place = scope === null ? 'Conjunto' : scope === 'common' ? COMMON_NAME : (tower?.name ?? 'Conjunto');
  const { label, unit, noun } = METRICS[metric];

  return (
    <section className={styles.panel} aria-label={`Consumo de zonas comunes · ${place}`}>
      <div className={styles.cardHeader}>
        <h2>Consumo de zonas comunes · {place}</h2>
        <div className={styles.metricToggle} role="group" aria-label="Magnitud">
          {(Object.keys(METRICS) as Metric[]).map((m) => (
            <button key={m} type="button" aria-pressed={metric === m} onClick={() => setMetric(m)}>
              {METRICS[m].label}
            </button>
          ))}
        </div>
      </div>
      <DataState
        label="consumo semanal"
        query={daily}
        staleAfterMs={POLL_INTERVALS_MS.dashboardConsumption * 2}
        isEmpty={(data) => data.by_unit.length === 0}
        emptyMessage="Aún no hay consumos registrados."
      >
        {(data) => <WeekBody series={data.by_unit.find((u) => u.unit === unit)?.daily} label={label} unit={unit} noun={noun} place={place} />}
      </DataState>
    </section>
  );
}

function WeekBody({
  series,
  label,
  unit,
  noun,
  place,
}: {
  series: Array<{ date: string; total: number }> | undefined;
  label: string;
  unit: string;
  noun: string;
  place: string;
}) {
  const averages = useMemo<DailyAverage[]>(
    () => (series ?? []).map((d, i) => ({ from: i, to: i + 1, average: d.total })),
    [series],
  );
  const baseline = useMemo(() => weeklyBaseline(averages), [averages]);
  if (!series || series.length === 0) return <p className={styles.subtitle}>No hay lecturas de {noun} para esta selección.</p>;

  const levels: WeeklyAnomalyLevel[] = averages.map((d) =>
    d.average === null || baseline === null ? 'OK' : weeklyAnomalyLevel(d.average, baseline),
  );
  const statusColors = statusPalette();
  const option = buildWeeklyAverageOption({
    unit,
    labels: series.map((d) => weekday.format(new Date(`${d.date}T12:00:00Z`))),
    averages: averages.map((d) => d.average),
    levels,
    baseline,
    colors: { ok: seriesPalette()[0] ?? statusColors.OK, warning: statusColors.WARNING, critical: statusColors.CRITICAL },
    theme: chartTheme(),
  });
  const last = averages[averages.length - 1];
  const insight = describeWeeklyInsight(`${noun} de ${place}`, last?.average ?? null, baseline, levels[levels.length - 1] ?? 'OK');
  return (
    <>
      <p className={styles.subtitle}>Últimos 7 días · {unit} · línea punteada = promedio</p>
      <EChart option={option} label={`${label} de ${place}, últimos 7 días`} height={200} />
      <p className={styles.insight}>{insight}</p>
    </>
  );
}
