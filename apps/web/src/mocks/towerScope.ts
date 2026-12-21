import { errorResponse } from './auth';
import { db } from './db';

/**
 * Igual que `resolveTowerScope` del backend: undefined = sin parámetro (todo el conjunto),
 * null = zonas comunes ('common'), string = id de una torre existente; si no existe, 404.
 */
export function resolveMockTowerScope(url: URL): undefined | null | string | Response {
  const tower = url.searchParams.get('tower');
  if (tower === null) return undefined;
  if (tower === 'common') return null;
  if (!db.towers.some((t) => t.tower_id === tower)) return errorResponse(404, 'NOT_FOUND', 'Torre no encontrada');
  return tower;
}

/** ¿Pertenece un elemento (sensor, alerta, tarea) al alcance pedido? */
export function inScope(towerId: string | null | undefined, scope: undefined | null | string): boolean {
  if (scope === undefined) return true;
  if (scope === null) return !towerId;
  return towerId === scope;
}
