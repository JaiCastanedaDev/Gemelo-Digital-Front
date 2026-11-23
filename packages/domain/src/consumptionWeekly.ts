import { addDays, bogotaToday } from './reports';
import type { SeriesPoint } from './series';
import { DAY_MS, bogotaDayStart, type TimeWindow } from './timeRange';

export interface DailyAverage {
  from: number;
  to: number;
  average: number | null;
}

export const WEEKLY_DAYS = 7;
export const WEEKLY_BASELINE_REFERENCE_DAYS = 4;
export const WEEKLY_WARN_FACTOR = 1.3;
export const WEEKLY_BAD_FACTOR = 2;

/** `days` ventanas de un día civil en Bogotá, de más antigua a más reciente, terminando hoy. */
export function weeklyDayWindows(now: Date, days: number = WEEKLY_DAYS): TimeWindow[] {
  const today = bogotaToday(now);
  const windows: TimeWindow[] = [];
  for (let i = days - 1; i >= 0; i--) {
    const day = addDays(today, -i);
    const from = day === null ? null : bogotaDayStart(day);
    if (from === null) continue;
    windows.push({ from, to: from + DAY_MS });
  }
  return windows;
}

export function dailyAverages(points: readonly SeriesPoint[], windows: readonly TimeWindow[]): DailyAverage[] {
  return windows.map((w) => {
    const values = points.filter(([t]) => t >= w.from && t < w.to).map(([, v]) => v);
    const average = values.length === 0 ? null : values.reduce((a, b) => a + b, 0) / values.length;
    return { from: w.from, to: w.to, average };
  });
}

export function weeklyBaseline(
  averages: readonly DailyAverage[],
  referenceDays: number = WEEKLY_BASELINE_REFERENCE_DAYS,
): number | null {
  const values = averages
    .slice(0, referenceDays)
    .map((d) => d.average)
    .filter((v): v is number => v !== null);
  if (values.length === 0) return null;
  const baseline = values.reduce((a, b) => a + b, 0) / values.length;
  // Una línea base de 0 (medidor idle en los días de referencia) no es comparable: dividir por ella
  // produce porcentajes sin sentido (Infinity/NaN) en vez de "sin datos para comparar".
  return baseline > 0 ? baseline : null;
}

export type WeeklyAnomalyLevel = 'OK' | 'WARNING' | 'CRITICAL';

export function weeklyAnomalyLevel(average: number, baseline: number): WeeklyAnomalyLevel {
  if (average > baseline * WEEKLY_BAD_FACTOR) return 'CRITICAL';
  if (average > baseline * WEEKLY_WARN_FACTOR) return 'WARNING';
  return 'OK';
}

const PRIMARY_METRIC_KEY: Record<string, string> = { water_flow: 'flow', power: 'power' };

export function primaryMetricKey(sensorType: string): string | null {
  return PRIMARY_METRIC_KEY[sensorType] ?? null;
}

export function weeklyVariationPct(average: number, baseline: number): number {
  return Math.round((average / baseline - 1) * 100);
}
