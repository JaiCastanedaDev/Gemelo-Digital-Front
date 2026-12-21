import type { AlertFilters, MaintenanceStatus, Role, TowerScope } from '@gd/api';

/**
 * La torre va siempre al final de la clave: `undefined` devuelve el prefijo (para invalidar
 * todas las torres a la vez), `null` es el conjunto completo ('all') y un string es esa torre
 * o 'common'.
 */
const withTower = <K extends readonly unknown[]>(prefix: K, tower: TowerScope | undefined) =>
  (tower === undefined ? prefix : ([...prefix, tower ?? 'all'] as const)) as readonly unknown[];

export const queryKeys = {
  all: ['gd'] as const,
  dashboard: {
    general: (tower?: TowerScope) => withTower(['gd', 'dashboard', 'general'] as const, tower),
    structural: (tower?: TowerScope) => withTower(['gd', 'dashboard', 'structural'] as const, tower),
    consumptionDaily: (tower?: TowerScope) => withTower(['gd', 'dashboard', 'consumption-daily'] as const, tower),
    consumption: (tower?: TowerScope) => withTower(['gd', 'dashboard', 'consumption'] as const, tower),
    comfort: (role: Role, tower?: TowerScope) => withTower(['gd', 'dashboard', 'comfort', role] as const, tower),
  },
  alerts: {
    all: () => ['gd', 'alerts'] as const,
    list: (role: Role, filters: AlertFilters, tower: TowerScope = null) =>
      ['gd', 'alerts', role, filters, tower ?? 'all'] as const,
  },
  sensors: {
    list: (tower?: TowerScope) => withTower(['gd', 'sensors'] as const, tower),
  },
  towers: {
    list: () => ['gd', 'towers'] as const,
  },
  /** Raíz propia: invalidar la lista de sensores no debe volver a pedir las lecturas. */
  readings: {
    all: () => ['gd', 'readings'] as const,
    chunk: (sensorId: string, desde: string, hasta: string) => ['gd', 'readings', sensorId, desde, hasta] as const,
  },
  maintenance: {
    all: () => ['gd', 'maintenance'] as const,
    list: (status?: MaintenanceStatus, tower: TowerScope = null) =>
      ['gd', 'maintenance', status ?? 'ALL', tower ?? 'all'] as const,
  },
  files: {
    protected: (url: string) => ['gd', 'file', url] as const,
  },
};
