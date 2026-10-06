import { TIME_ZONE } from './format';
import { DAY_MS, bogotaDayStart } from './timeRange';

const isoDay = new Intl.DateTimeFormat('en-CA', { timeZone: TIME_ZONE, year: 'numeric', month: '2-digit', day: '2-digit' });

/** Día de hoy en Bogotá como `YYYY-MM-DD`. */
export function bogotaToday(now: Date): string {
  return isoDay.format(now);
}

export function addDays(date: string, days: number): string | null {
  const start = bogotaDayStart(date);
  return start === null ? null : isoDay.format(new Date(start + days * DAY_MS));
}

export const REPORT_PRESETS = [7, 30, 90] as const;
export const DEFAULT_REPORT_DAYS = 30;

export function presetRange(days: number, now: Date): { desde: string; hasta: string } {
  const hasta = bogotaToday(now);
  return { desde: addDays(hasta, -days) ?? hasta, hasta };
}

export type ReportRangeIssue = 'formato' | 'orden' | 'futuro';

/** Regla del spec: desde < hasta ≤ hoy (hoy en Bogotá). */
export function validateReportRange(desde: string, hasta: string, now: Date): ReportRangeIssue | null {
  const from = bogotaDayStart(desde);
  const to = bogotaDayStart(hasta);
  if (from === null || to === null) return 'formato';
  if (from >= to) return 'orden';
  const today = bogotaDayStart(bogotaToday(now));
  if (today !== null && to > today) return 'futuro';
  return null;
}

export function reportFileName(desde: string, hasta: string): string {
  return `salud-estructural_${desde}_${hasta}.pdf`;
}
