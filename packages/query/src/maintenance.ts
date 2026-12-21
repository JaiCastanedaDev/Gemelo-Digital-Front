import { ApiError, type MaintenanceStatus, type MaintenanceTask, type TowerScope } from '@gd/api';
import { useMutation, useQuery, useQueryClient, type UseMutationResult, type UseQueryResult } from '@tanstack/react-query';
import { useApi } from './ApiContext';
import { POLL_INTERVALS_MS } from './intervals';
import { queryKeys } from './keys';

export function useMaintenance(
  status?: MaintenanceStatus,
  options: { enabled?: boolean; tower?: TowerScope } = {},
): UseQueryResult<MaintenanceTask[]> {
  const api = useApi();
  const tower = options.tower ?? null;
  return useQuery({
    queryKey: queryKeys.maintenance.list(status, tower),
    queryFn: ({ signal }) => api.maintenance.list(status, signal, tower),
    refetchInterval: POLL_INTERVALS_MS.maintenance,
    enabled: options.enabled ?? true,
  });
}

export function useCreateTask(): UseMutationResult<MaintenanceTask, unknown, { description: string; due_date?: string | null; tower_id?: string | null }> {
  const api = useApi();
  const queryClient = useQueryClient();
  return useMutation({
    mutationFn: (input) => api.maintenance.create(input),
    onSuccess: () => {
      void queryClient.invalidateQueries({ queryKey: queryKeys.maintenance.all() });
    },
  });
}

export interface CompleteTaskInput {
  id: string;
  file: unknown;
  fileName?: string;
  onProgress?: (fraction: number) => void;
  signal?: AbortSignal;
}

/** Sin actualización optimista: la tarea solo pasa a completada cuando el servidor confirma la evidencia. */
export function useCompleteTask(): UseMutationResult<MaintenanceTask, unknown, CompleteTaskInput> {
  const api = useApi();
  const queryClient = useQueryClient();
  return useMutation({
    mutationFn: ({ id, file, fileName, onProgress, signal }) =>
      api.maintenance.complete(id, file, { fileName, onProgress, signal }),
    onSuccess: () => {
      void queryClient.invalidateQueries({ queryKey: queryKeys.maintenance.all() });
    },
    // 409: otro administrador ya la completó; la lista local quedó vieja.
    onError: (error) => {
      if (error instanceof ApiError && error.status === 409) {
        void queryClient.invalidateQueries({ queryKey: queryKeys.maintenance.all() });
      }
    },
  });
}

export function useProtectedFile(url: string | null): UseQueryResult<Blob> {
  const api = useApi();
  return useQuery({
    queryKey: queryKeys.files.protected(url ?? ''),
    queryFn: ({ signal }) => api.files.protected(url ?? '', signal),
    enabled: url !== null,
    staleTime: Number.POSITIVE_INFINITY,
    gcTime: 5 * 60_000,
    retry: false,
    refetchOnWindowFocus: false,
  });
}

export function useStructuralReport(): UseMutationResult<Blob, unknown, { desde: string; hasta: string; signal?: AbortSignal }> {
  const api = useApi();
  return useMutation({ mutationFn: ({ signal, ...range }) => api.reports.structuralHealth(range, signal) });
}
