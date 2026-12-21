import type { AlertAdmin } from '@gd/api';
import { isOffline, mostSevere, type AlertLevel } from '@gd/domain';
import { HttpResponse, http } from 'msw';
import { authenticate, requireRole } from '../auth';
import { db, getSensors } from '../db';
import { healthSummary } from '../health';
import { inScope, resolveMockTowerScope } from '../towerScope';

function co2Index(ppm: number): 'BUENO' | 'REGULAR' | 'MALO' {
  if (ppm < 800) return 'BUENO';
  if (ppm <= 1200) return 'REGULAR';
  return 'MALO';
}

function isStructural(sensorId: string): boolean {
  return db.sensors.some((s) => s.sensor_id === sensorId && s.category === 'structural');
}

/** Inicio del mes en curso en hora de Bogotá (UTC−5). */
function startOfMonthBogota(now: number): number {
  const local = new Date(now - 5 * 3_600_000);
  return Date.UTC(local.getUTCFullYear(), local.getUTCMonth(), 1) + 5 * 3_600_000;
}

export const dashboardHandlers = [
  http.get('*/api/v1/dashboard/general', ({ request }) => {
    const auth = authenticate(request);
    if (auth instanceof Response) return auth;
    const scope = resolveMockTowerScope(new URL(request.url));
    if (scope instanceof Response) return scope;
    const now = new Date();
    const { health_score, alerts_summary, sensors } = healthSummary(scope, now);
    return HttpResponse.json({ health_score, alerts_summary, sensors, generated_at: now.toISOString() });
  }),

  http.get('*/api/v1/dashboard/comfort', ({ request }) => {
    const auth = authenticate(request);
    if (auth instanceof Response) return auth;
    const scope = resolveMockTowerScope(new URL(request.url));
    if (scope instanceof Response) return scope;
    const zones = db.sensors
      .filter((s) => s.category === 'comfort' && typeof s.last_values?.co2 === 'number' && inScope(s.tower_id, scope))
      .map((s) => {
        const ppm = s.last_values?.co2 ?? 0;
        const index = co2Index(ppm);
        return auth.role === 'ADMIN'
          ? { zone: s.zone, index, sensors: [s.sensor_id], ppm }
          : { zone: s.zone, index, sensors: 1 };
      });
    return HttpResponse.json({ zones });
  }),

  http.get('*/api/v1/dashboard/structural', ({ request }) => {
    const auth = authenticate(request);
    if (auth instanceof Response) return auth;
    const forbidden = requireRole(auth, ['ADMIN']);
    if (forbidden) return forbidden;
    const scope = resolveMockTowerScope(new URL(request.url));
    if (scope instanceof Response) return scope;
    const now = new Date();
    const open = db.alerts.filter((a) => !a.acknowledged && isStructural(a.sensor_id) && inScope(a.tower_id, scope));
    const count = (level: AlertAdmin['level']) => open.filter((a) => a.level === level).length;
    const offline = getSensors(now.getTime()).filter(
      (s) => s.category === 'structural' && inScope(s.tower_id, scope) && isOffline(s.last_seen_at, now),
    ).length;
    const bySensor = new Map<string, AlertLevel[]>();
    for (const alert of open) bySensor.set(alert.sensor_id, [...(bySensor.get(alert.sensor_id) ?? []), alert.level]);
    return HttpResponse.json({
      structural_score: Math.max(
        0,
        100 - (25 * count('CRITICAL') + 10 * count('WARNING') + 2 * count('INFO') + 5 * offline),
      ),
      sensors_in_alert: [...bySensor.entries()].map(([sensor_id, levels]) => ({
        sensor_id,
        level: mostSevere(levels) ?? 'INFO',
        alerts: levels.length,
      })),
    });
  }),

  http.get('*/api/v1/dashboard/consumption', ({ request }) => {
    const auth = authenticate(request);
    if (auth instanceof Response) return auth;
    // Los totales de consumo del mock son fijos: solo se valida la torre (404 si no existe).
    const scope = resolveMockTowerScope(new URL(request.url));
    if (scope instanceof Response) return scope;
    const now = Date.now();
    const byUnit =
      db.scenario === 'vacio'
        ? []
        : [
            { unit: 'm³', current_period: 1234.5, previous_period: 1100.2, variation_pct: 12.2 },
            db.scenario === 'caido'
              ? { unit: 'kWh', current_period: 8420, previous_period: null, variation_pct: null }
              : { unit: 'kWh', current_period: 8420, previous_period: 9010, variation_pct: -6.5 },
          ];
    return HttpResponse.json({
      period: { from: new Date(startOfMonthBogota(now)).toISOString(), to: new Date(now).toISOString() },
      by_unit: byUnit,
    });
  }),
  http.get('*/api/v1/dashboard/consumption/daily', ({ request }) => {
    const auth = authenticate(request);
    if (auth instanceof Response) return auth;
    const scope = resolveMockTowerScope(new URL(request.url));
    if (scope instanceof Response) return scope;
    if (db.scenario === 'vacio') return HttpResponse.json({ days: 7, by_unit: [] });
    // Torre 1 y torre 2 se reparten el consumo; las zonas comunes ponen el resto. En "crítico" el agua se dispara los últimos días.
    const share = scope === undefined ? 1 : scope === null ? 0.4 : scope === 'tower-1' ? 0.8 : 0.9;
    const bogota = new Date(Date.now() - 5 * 3_600_000);
    const today = Date.UTC(bogota.getUTCFullYear(), bogota.getUTCMonth(), bogota.getUTCDate());
    const dates = Array.from({ length: 7 }, (_, i) => new Date(today - (6 - i) * 86_400_000).toISOString().slice(0, 10));
    const energy = [58, 61, 57, 60, 59, 52, 48];
    const water = [5.4, 5.6, 5.3, 5.5, db.scenario === 'critico' ? 9.8 : 5.4, db.scenario === 'critico' ? 12.4 : 5.2, db.scenario === 'critico' ? 13.6 : 5.1];
    const series = (values: number[]) => dates.map((date, i) => ({ date, total: Math.round((values[i] ?? 0) * share * 10) / 10 }));
    return HttpResponse.json({
      days: 7,
      by_unit: [
        { unit: 'kWh', daily: series(energy) },
        { unit: 'm³', daily: series(water) },
      ],
    });
  }),
];
