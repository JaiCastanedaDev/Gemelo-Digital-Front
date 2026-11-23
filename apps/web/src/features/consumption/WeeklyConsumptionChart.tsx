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
  const lastLevel = levels[levels.length - 1] ?? 'OK';
  const insight = describeWeeklyInsight(sensor.name, last?.average ?? null, baseline, lastLevel);

  return (
    <section className={styles.panel} aria-label={`Consumo semanal de ${sensor.name}`}>
      <h3>Consumo semanal</h3>
      <p className={styles.subtitle}>Últimos 7 días · {sensor.unit ?? ''} · línea punteada = promedio</p>
      <EChart option={option} label={`Promedio diario de ${sensor.name}, últimos 7 días`} height={200} />
      <p className={styles.insight}>{insight}</p>
    </section>
  );
}

/**
 * El nivel (`OK`/`WARNING`/`CRITICAL`) decide si el texto habla de "posible anomalía", nunca un umbral
 * propio del texto: así el mensaje nunca contradice el color de la barra de hoy en la gráfica.
 */
export function describeWeeklyInsight(
  name: string,
  todayAverage: number | null,
  baseline: number | null,
  level: WeeklyAnomalyLevel,
): string {
  if (baseline === null) return 'No hay suficientes lecturas esta semana para comparar el consumo.';
  if (todayAverage === null) return 'Aún no hay lecturas de hoy para comparar con su promedio habitual.';
  const pct = weeklyVariationPct(todayAverage, baseline);
  if (level !== 'OK') {
    return `El consumo de ${name} está ${pct}% sobre su tasa promedio de referencia. El sistema lo marca como posible anomalía.`;
  }
  return `El consumo de ${name} está dentro de lo esperado (${pct > 0 ? '+' : ''}${pct}% vs. su promedio de referencia).`;
}
