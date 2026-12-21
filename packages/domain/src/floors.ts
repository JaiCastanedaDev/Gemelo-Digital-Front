import type { AlertLevel } from './levels';

export type FloorLevel = 'CRITICAL' | 'WARNING' | 'OK';

interface FloorAlert {
  floor_id?: string | null;
  level: AlertLevel;
  acknowledged: boolean;
}

/** Nivel de cada piso: su peor alerta activa que no sea INFO (como `fs()` del prototipo). */
export function floorLevels(floors: readonly { floor_id: string }[], alerts: readonly FloorAlert[]): Map<string, FloorLevel> {
  const levels = new Map<string, FloorLevel>(floors.map((f) => [f.floor_id, 'OK']));
  for (const alert of alerts) {
    if (alert.acknowledged || alert.level === 'INFO' || !alert.floor_id) continue;
    const current = levels.get(alert.floor_id);
    if (current === undefined || current === 'CRITICAL') continue;
    if (alert.level === 'CRITICAL' || current === 'OK') levels.set(alert.floor_id, alert.level);
  }
  return levels;
}

const ACTIONS: Record<FloorLevel, string> = {
  OK: 'Sin acción requerida.',
  WARNING: 'Revisión técnica en 48–72 h.',
  CRITICAL: 'Intervención inmediata.',
};
const LABELS: Record<FloorLevel, string> = { OK: 'Óptimo', WARNING: 'Advertencia', CRITICAL: 'Crítico' };

export const floorAction = (level: FloorLevel): string => ACTIONS[level];
export const levelLabel = (level: FloorLevel): string => LABELS[level];
