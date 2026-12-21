import type { Api } from '@gd/api';
import { QueryClient, QueryClientProvider } from '@tanstack/react-query';
import { renderHook, waitFor } from '@testing-library/react';
import type { ReactNode } from 'react';
import { describe, expect, it, vi } from 'vitest';
import { ApiProvider } from './ApiContext';
import { useAlerts, useDashboardGeneral, useSensors, useTowers } from './hooks';
import { queryKeys } from './keys';

const general = {
  health_score: 96,
  alerts_summary: { CRITICAL: 0, WARNING: 0, INFO: 2, total: 2 },
  sensors: { total: 22, online: 22, offline: 0 },
  generated_at: '2026-10-02T15:00:00Z',
};

function wrapper(api: Api) {
  const client = new QueryClient({ defaultOptions: { queries: { retry: false } } });
  return ({ children }: { children: ReactNode }) => (
    <QueryClientProvider client={client}>
      <ApiProvider api={api}>{children}</ApiProvider>
    </QueryClientProvider>
  );
}

describe('hooks de @gd/query', () => {
  it('useDashboardGeneral obtiene el estado general', async () => {
    const api = { dashboard: { general: vi.fn().mockResolvedValue(general) } } as unknown as Api;
    const { result } = renderHook(() => useDashboardGeneral(), { wrapper: wrapper(api) });
    await waitFor(() => expect(result.current.isSuccess).toBe(true));
    expect(result.current.data?.health_score).toBe(96);
  });

  it('useAlerts usa el endpoint del rol con los filtros', async () => {
    const listResidente = vi.fn().mockResolvedValue({ count: 0, data: [] });
    const listAdmin = vi.fn();
    const api = { alerts: { listResidente, listAdmin } } as unknown as Api;
    const { result } = renderHook(() => useAlerts('RESIDENTE', { level: 'CRITICAL', acknowledged: false }), {
      wrapper: wrapper(api),
    });
    await waitFor(() => expect(result.current.isSuccess).toBe(true));
    expect(listResidente).toHaveBeenCalledWith({ level: 'CRITICAL', acknowledged: false }, expect.anything(), null);
    expect(listAdmin).not.toHaveBeenCalled();
  });

  it('useAlerts pasa la torre al endpoint y la incluye en la clave', async () => {
    const listAdmin = vi.fn().mockResolvedValue({ count: 0, data: [] });
    const api = { alerts: { listAdmin } } as unknown as Api;
    const { result } = renderHook(() => useAlerts('ADMIN', {}, 't1'), { wrapper: wrapper(api) });
    await waitFor(() => expect(result.current.isSuccess).toBe(true));
    expect(listAdmin).toHaveBeenCalledWith({}, expect.anything(), 't1');
    expect(queryKeys.alerts.list('ADMIN', {}, 't1')).toEqual(['gd', 'alerts', 'ADMIN', {}, 't1']);
    expect(queryKeys.alerts.list('ADMIN', {})).toEqual(['gd', 'alerts', 'ADMIN', {}, 'all']);
  });

  it('useDashboardGeneral y useSensors pasan la torre', async () => {
    const generalFn = vi.fn().mockResolvedValue(general);
    const list = vi.fn().mockResolvedValue({ count: 0, data: [] });
    const api = { dashboard: { general: generalFn }, sensors: { list } } as unknown as Api;
    const a = renderHook(() => useDashboardGeneral('common'), { wrapper: wrapper(api) });
    const b = renderHook(() => useSensors({ tower: 't2' }), { wrapper: wrapper(api) });
    await waitFor(() => expect(a.result.current.isSuccess && b.result.current.isSuccess).toBe(true));
    expect(generalFn).toHaveBeenCalledWith(expect.anything(), 'common');
    expect(list).toHaveBeenCalledWith(expect.anything(), 't2');
  });

  it('las claves por torre cuelgan del prefijo para poder invalidarlas todas', () => {
    expect(queryKeys.dashboard.general()).toEqual(['gd', 'dashboard', 'general']);
    expect(queryKeys.dashboard.general('t1')).toEqual(['gd', 'dashboard', 'general', 't1']);
    expect(queryKeys.dashboard.general(null)).toEqual(['gd', 'dashboard', 'general', 'all']);
    expect(queryKeys.sensors.list('t1')).toEqual(['gd', 'sensors', 't1']);
    expect(queryKeys.maintenance.list('PENDING', 't1')).toEqual(['gd', 'maintenance', 'PENDING', 't1']);
    expect(queryKeys.towers.list()).toEqual(['gd', 'towers']);
  });

  it('useTowers pide las torres', async () => {
    const list = vi.fn().mockResolvedValue({ towers: [], common: null });
    const api = { towers: { list } } as unknown as Api;
    const { result } = renderHook(() => useTowers(), { wrapper: wrapper(api) });
    await waitFor(() => expect(result.current.isSuccess).toBe(true));
    expect(result.current.data?.towers).toEqual([]);
  });

  it('useApi fuera del provider lanza un error claro', () => {
    const consoleError = vi.spyOn(console, 'error').mockImplementation(() => {});
    try {
      const client = new QueryClient();
      expect(() =>
        renderHook(() => useDashboardGeneral(), {
          wrapper: ({ children }) => <QueryClientProvider client={client}>{children}</QueryClientProvider>,
        }),
      ).toThrow(/ApiProvider/);
    } finally {
      consoleError.mockRestore();
    }
  });
});
