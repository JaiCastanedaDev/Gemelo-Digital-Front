import type { DashboardConsumption, Sensor } from '@gd/api';
import { formatNumber } from '@gd/domain';
import styles from './Home.module.css';

type Tone = 'ok' | 'warn' | 'bad';

interface Kpi {
  label: string;
  value: string;
  note: string;
  tone: Tone;
}

/** Variación del consumo: estable hasta +10 %; hasta +25 % "anómalo"; más, "fuga mayor" (kpis del prototipo). */
export function consumptionKpi(label: string, unit: string, data: DashboardConsumption | undefined): Kpi | null {
  const item = data?.by_unit.find((u) => u.unit === unit);
  if (!item) return null;
  const pct = item.variation_pct;
  if (pct === null || pct <= 10) return { label, value: `${formatNumber(item.current_period, 0)} ${unit}`, note: 'Estable', tone: 'ok' };
  const text = `+${formatNumber(pct, 0)}%`;
  return pct > 25
    ? { label, value: `${formatNumber(item.current_period, 0)} ${unit}`, note: `${text} · fuga mayor`, tone: 'bad' }
    : { label, value: `${formatNumber(item.current_period, 0)} ${unit}`, note: `${text} anómalo`, tone: 'warn' };
}

const reading = (sensors: readonly Sensor[], type: string, pick: (v: Record<string, number | null>) => number | null) =>
  sensors
    .filter((s) => s.sensor_type === type && s.last_values)
    .map((s) => pick(s.last_values as Record<string, number | null>))
    .filter((n): n is number => n !== null);

export function airKpi(sensors: readonly Sensor[]): Kpi | null {
  const basement = sensors.filter((s) => /sótano/i.test(s.zone));
  const values = reading(basement.length > 0 ? basement : sensors, 'co2', (v) => v.co2 ?? null);
  if (values.length === 0) return null;
  const ppm = Math.max(...values);
  return {
    label: basement.length > 0 ? 'CO₂ sótano' : 'CO₂ máximo',
    value: `${formatNumber(ppm, 0)} ppm`,
    note: ppm > 800 ? 'Elevado' : 'Normal',
    tone: ppm > 800 ? 'warn' : 'ok',
  };
}

export function tiltKpi(sensors: readonly Sensor[]): Kpi | null {
  const values = reading(sensors, 'inclinometer', (v) => Math.max(Math.abs(v.x ?? 0), Math.abs(v.y ?? 0)));
  if (values.length === 0) return null;
  return { label: 'Inclinación', value: `${formatNumber(Math.max(...values), 2)}°`, note: 'Estable', tone: 'ok' };
}

export function SummaryKpis({ kpis }: { kpis: Array<Kpi | null> }) {
  const shown = kpis.filter((k): k is Kpi => k !== null);
  if (shown.length === 0) return null;
  return (
    <div className={styles.kpis}>
      {shown.map((k) => (
        <div key={k.label} className={styles.kpi}>
          <span>{k.label}</span>
          <b>{k.value}</b>
          <i data-tone={k.tone}>{k.note}</i>
        </div>
      ))}
    </div>
  );
}
