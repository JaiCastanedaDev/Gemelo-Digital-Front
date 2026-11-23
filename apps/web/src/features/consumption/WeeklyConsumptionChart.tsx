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
  const points = useMemo(() => (key ? raw[key] ?? [] : []), [key, raw]);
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
          <Button variant="secondary" onClick={data.refetch}>
            Reintentar
          </Button>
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
