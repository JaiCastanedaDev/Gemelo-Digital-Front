import type { AlertAdmin, TowerLevel } from '@gd/api';
import { isOffline } from '@gd/domain';
import { db, getSensors } from './db';
import { inScope } from './towerScope';

type Scope = undefined | null | string;

/** Puntaje, resumen de alertas y sensores de un alcance, con la misma fórmula que ya usaba /dashboard/general. */
export function healthSummary(scope: Scope, now = new Date()) {
  const open = db.alerts.filter((a) => !a.acknowledged && inScope(a.tower_id, scope));
  const count = (level: AlertAdmin['level']) => open.filter((a) => a.level === level).length;
  const critical = count('CRITICAL');
  const warning = count('WARNING');
  const info = count('INFO');
  const sensors = getSensors(now.getTime()).filter((s) => inScope(s.tower_id, scope));
  const offline = sensors.filter((s) => isOffline(s.last_seen_at, now)).length;
  const level: TowerLevel = critical > 0 ? 'CRITICAL' : warning > 0 ? 'WARNING' : 'OK';
  return {
    health_score: Math.max(0, 100 - (25 * critical + 10 * warning + 2 * info + 5 * offline)),
    level,
    alerts_summary: { CRITICAL: critical, WARNING: warning, INFO: info, total: critical + warning + info },
    sensors: { total: sensors.length, online: sensors.length - offline, offline },
  };
}
