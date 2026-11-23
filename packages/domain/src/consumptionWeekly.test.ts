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
  it('una línea base de 0 (medidor idle) da null en vez de un valor no comparable', () => {
    expect(weeklyBaseline([{ from: 0, to: 1, average: 0 }])).toBeNull();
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
