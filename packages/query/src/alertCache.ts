import type { AlertFilters, AlertListResidente, AlertResidente, Role, TowerScope } from '@gd/api';
import type { QueryClient } from '@tanstack/react-query';
import { queryKeys } from './keys';

type AlertList<T> = { count: number; data: T[] };

export function matchesAlertFilters(alert: AlertResidente, filters: AlertFilters): boolean {
  if (filters.level !== undefined && alert.level !== filters.level) return false;
  if (filters.acknowledged !== undefined && alert.acknowledged !== filters.acknowledged) return false;
  return true;
}

/** `null` = lista del conjunto (todas las torres); 'common' = alertas sin torre; un id = esa torre. */
export function matchesAlertTower(alert: AlertResidente, tower: TowerScope): boolean {
  if (tower === null) return true;
  if (tower === 'common') return !alert.tower_id;
  return alert.tower_id === tower;
}

/** Inserta o reemplaza por `alert_id` respetando los filtros y la torre de la lista; orden por fecha descendente. */
export function upsertAlertList<T extends AlertResidente>(
  list: AlertList<T>,
  alert: T,
  filters: AlertFilters,
  tower: TowerScope = null,
): AlertList<T> {
  const rest = list.data.filter((item) => item.alert_id !== alert.alert_id);
  const data = matchesAlertFilters(alert, filters) && matchesAlertTower(alert, tower) ? [alert, ...rest] : rest;
  data.sort((a, b) => b.timestamp.localeCompare(a.timestamp));
  return { count: data.length, data };
}

export function markAlertAcknowledged<T extends AlertResidente>(list: AlertList<T>, alertId: string): AlertList<T> {
  return {
    count: list.count,
    data: list.data.map((item) => (item.alert_id === alertId ? { ...item, acknowledged: true } : item)),
  };
}

/** Acuse optimista respetando los filtros: sale de las listas "sin revisar" y queda marcada en las demás. */
export function acknowledgeInList<T extends AlertResidente>(
  list: AlertList<T>,
  alertId: string,
  filters: AlertFilters,
  tower: TowerScope = null,
): AlertList<T> {
  const item = list.data.find((candidate) => candidate.alert_id === alertId);
  if (!item) return list;
  return upsertAlertList(list, { ...item, acknowledged: true }, filters, tower);
}

export function filtersFromKey(key: readonly unknown[]): AlertFilters {
  const filters = key[3];
  return typeof filters === 'object' && filters !== null ? (filters as AlertFilters) : {};
}

/** La torre de una lista cacheada está al final de su clave: 'all' = conjunto. */
export function towerFromKey(key: readonly unknown[]): TowerScope {
  const tower = key[4];
  return typeof tower === 'string' && tower !== 'all' ? tower : null;
}

/** Aplica una alerta (llegada por socket o devuelta por la API) a todas las listas cacheadas de ese rol. */
export function applyAlertToCache(queryClient: QueryClient, role: Role, alert: AlertResidente): void {
  const entries = queryClient.getQueriesData<AlertListResidente>({ queryKey: [...queryKeys.alerts.all(), role] });
  for (const [key, list] of entries) {
    if (!list) continue;
    queryClient.setQueryData(key, upsertAlertList(list, alert, filtersFromKey(key), towerFromKey(key)));
  }
}
