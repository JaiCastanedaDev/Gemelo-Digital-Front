import type {
  AlertFilters,
  AlertListResidente,
  ComfortResidente,
  DashboardConsumption,
  DashboardConsumptionDaily,
  DashboardGeneral,
  DashboardStructural,
  Role,
  SensorList,
  TowerScope,
  TowersResponse,
} from '@gd/api';
import { useQuery, type UseQueryResult } from '@tanstack/react-query';
import { useApi } from './ApiContext';
import { POLL_INTERVALS_MS } from './intervals';
import { queryKeys } from './keys';

export function useDashboardGeneral(tower: TowerScope = null): UseQueryResult<DashboardGeneral> {
  const api = useApi();
  return useQuery({
    queryKey: queryKeys.dashboard.general(tower),
    queryFn: ({ signal }) => api.dashboard.general(signal, tower),
    refetchInterval: POLL_INTERVALS_MS.dashboardGeneral,
  });
}

/** Lista de alertas con la forma común a ambos roles (sin campos numéricos). */
export function useAlerts(role: Role, filters: AlertFilters = {}, tower: TowerScope = null): UseQueryResult<AlertListResidente> {
  const api = useApi();
  return useQuery({
    queryKey: queryKeys.alerts.list(role, filters, tower),
    queryFn: ({ signal }): Promise<AlertListResidente> =>
      role === 'ADMIN' ? api.alerts.listAdmin(filters, signal, tower) : api.alerts.listResidente(filters, signal, tower),
    refetchInterval: POLL_INTERVALS_MS.alerts,
  });
}

export function useDashboardStructural(tower: TowerScope = null): UseQueryResult<DashboardStructural> {
  const api = useApi();
  return useQuery({
    queryKey: queryKeys.dashboard.structural(tower),
    queryFn: ({ signal }) => api.dashboard.structural(signal, tower),
    refetchInterval: POLL_INTERVALS_MS.dashboardStructural,
  });
}

export function useDashboardConsumption(tower: TowerScope = null): UseQueryResult<DashboardConsumption> {
  const api = useApi();
  return useQuery({
    queryKey: queryKeys.dashboard.consumption(tower),
    queryFn: ({ signal }) => api.dashboard.consumption(signal, tower),
    refetchInterval: POLL_INTERVALS_MS.dashboardConsumption,
  });
}

export function useDashboardConsumptionDaily(tower: TowerScope = null): UseQueryResult<DashboardConsumptionDaily> {
  const api = useApi();
  return useQuery({
    queryKey: queryKeys.dashboard.consumptionDaily(tower),
    queryFn: ({ signal }) => api.dashboard.consumptionDaily(signal, tower),
    refetchInterval: POLL_INTERVALS_MS.dashboardConsumption,
  });
}

/** Confort con la forma común (sin `ppm`); el ADMIN recibe además `ppm` en runtime. */
export function useComfort(role: Role, tower: TowerScope = null): UseQueryResult<ComfortResidente> {
  const api = useApi();
  return useQuery({
    queryKey: queryKeys.dashboard.comfort(role, tower),
    queryFn: ({ signal }): Promise<ComfortResidente> =>
      role === 'ADMIN' ? api.dashboard.comfortAdmin(signal, tower) : api.dashboard.comfortResidente(signal, tower),
    refetchInterval: POLL_INTERVALS_MS.dashboardComfort,
  });
}

export function useSensors(options: { enabled?: boolean; tower?: TowerScope } = {}): UseQueryResult<SensorList> {
  const api = useApi();
  const tower = options.tower ?? null;
  return useQuery({
    queryKey: queryKeys.sensors.list(tower),
    queryFn: ({ signal }) => api.sensors.list(signal, tower),
    refetchInterval: POLL_INTERVALS_MS.sensors,
    enabled: options.enabled ?? true,
  });
}

/** Torres del conjunto con su puntaje y nivel (alimenta el selector de torres). */
export function useTowers(options: { enabled?: boolean } = {}): UseQueryResult<TowersResponse> {
  const api = useApi();
  return useQuery({
    queryKey: queryKeys.towers.list(),
    queryFn: ({ signal }) => api.towers.list(signal),
    refetchInterval: POLL_INTERVALS_MS.dashboardGeneral,
    enabled: options.enabled ?? true,
  });
}
