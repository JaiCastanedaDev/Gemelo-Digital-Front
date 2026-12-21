import type { TowerScope } from '@gd/api';
import { useMemo } from 'react';
import { ZoneDensityCard } from '../sensors/ZoneDensityCard';
import { useSensorStatuses } from '../sensors/useSensorStatuses';

/** Solo para ADMIN (los sensores no están disponibles para el residente). */
export function HomeDensity({ tower = null }: { tower?: TowerScope }) {
  const { sensors, alertsState, statuses, retryAlerts } = useSensorStatuses(tower);
  const list = useMemo(() => [...statuses.values()], [statuses]);
  if (!sensors.data) return null;
  return <ZoneDensityCard statuses={list} alertsState={alertsState} onRetry={retryAlerts} />;
}
