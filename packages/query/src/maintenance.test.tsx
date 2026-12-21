import { ApiError, type Api, type MaintenanceTask } from '@gd/api';
import { QueryClient, QueryClientProvider } from '@tanstack/react-query';
import { act, renderHook, waitFor } from '@testing-library/react';
import type { ReactNode } from 'react';
import { describe, expect, it, vi } from 'vitest';
import { ApiProvider } from './ApiContext';
import { queryKeys } from './keys';
import { useCompleteTask, useCreateTask, useMaintenance, useProtectedFile, useStructuralReport } from './maintenance';

const task: MaintenanceTask = { id: 't1', description: 'Revisar bomba', status: 'PENDING' };

function setup(api: Partial<Record<keyof Api, unknown>>) {
  const client = new QueryClient({ defaultOptions: { queries: { retry: false } } });
  const wrapper = ({ children }: { children: ReactNode }) => (
    <QueryClientProvider client={client}>
      <ApiProvider api={api as unknown as Api}>{children}</ApiProvider>
    </QueryClientProvider>
  );
  return { client, wrapper };
}

describe('hooks de mantenimiento', () => {
  it('lista por estado', async () => {
    const list = vi.fn(async () => [task]);
    const { wrapper } = setup({ maintenance: { list } });
    const { result } = renderHook(() => useMaintenance('PENDING'), { wrapper });
    await waitFor(() => expect(result.current.isSuccess).toBe(true));
    expect(list).toHaveBeenCalledWith('PENDING', expect.anything(), null);
  });

  it('pasa la torre al endpoint', async () => {
    const list = vi.fn(async () => [task]);
    const { wrapper } = setup({ maintenance: { list } });
    const { result } = renderHook(() => useMaintenance(undefined, { tower: 't1' }), { wrapper });
    await waitFor(() => expect(result.current.isSuccess).toBe(true));
    expect(list).toHaveBeenCalledWith(undefined, expect.anything(), 't1');
  });

  it('crear y completar invalidan todas las listas de mantenimiento', async () => {
    const create = vi.fn(async () => task);
    const complete = vi.fn(async () => ({ ...task, status: 'DONE' as const }));
    const { client, wrapper } = setup({ maintenance: { create, complete } });
    const invalidate = vi.spyOn(client, 'invalidateQueries');
    const created = renderHook(() => useCreateTask(), { wrapper });
    act(() => created.result.current.mutate({ description: 'Revisar bomba' }));
    await waitFor(() => expect(created.result.current.isSuccess).toBe(true));
    expect(invalidate).toHaveBeenCalledWith({ queryKey: queryKeys.maintenance.all() });

    const completed = renderHook(() => useCompleteTask(), { wrapper });
    const file = { size: 1 };
    const onProgress = vi.fn();
    act(() => completed.result.current.mutate({ id: 't1', file, fileName: 'a.png', onProgress }));
    await waitFor(() => expect(completed.result.current.isSuccess).toBe(true));
    expect(complete).toHaveBeenCalledWith('t1', file, { fileName: 'a.png', onProgress, signal: undefined });
    expect(invalidate).toHaveBeenCalledTimes(2);
  });

  it('un 409 al completar invalida las listas; otros errores no', async () => {
    const complete = vi.fn(async () => {
      throw new ApiError({ status: 409, code: 'ALREADY_DONE', message: 'x' });
    });
    const { client, wrapper } = setup({ maintenance: { complete } });
    const invalidate = vi.spyOn(client, 'invalidateQueries');
    const completed = renderHook(() => useCompleteTask(), { wrapper });
    act(() => completed.result.current.mutate({ id: 't1', file: { size: 1 } }));
    await waitFor(() => expect(completed.result.current.isError).toBe(true));
    expect(invalidate).toHaveBeenCalledWith({ queryKey: queryKeys.maintenance.all() });

    complete.mockImplementation(async () => {
      throw new ApiError({ status: 500, code: 'X', message: 'x' });
    });
    invalidate.mockClear();
    act(() => completed.result.current.mutate({ id: 't1', file: { size: 1 } }));
    await waitFor(() => expect(completed.result.current.error).toMatchObject({ status: 500 }));
    expect(invalidate).not.toHaveBeenCalled();
  });

  it('el archivo protegido no se pide sin URL y no se reintenta', async () => {
    const protectedFile = vi.fn(async () => new Blob(['x']));
    const { wrapper } = setup({ files: { protected: protectedFile } });
    const idle = renderHook(() => useProtectedFile(null), { wrapper });
    expect(idle.result.current.fetchStatus).toBe('idle');
    const loaded = renderHook(() => useProtectedFile('/api/v1/uploads/a.png'), { wrapper });
    await waitFor(() => expect(loaded.result.current.isSuccess).toBe(true));
    expect(protectedFile).toHaveBeenCalledTimes(1);
  });

  it('el reporte pide el PDF con el rango', async () => {
    const structuralHealth = vi.fn(async () => new Blob(['%PDF']));
    const { wrapper } = setup({ reports: { structuralHealth } });
    const { result } = renderHook(() => useStructuralReport(), { wrapper });
    const controller = new AbortController();
    act(() => result.current.mutate({ desde: '2026-09-06', hasta: '2026-10-06', signal: controller.signal }));
    await waitFor(() => expect(result.current.isSuccess).toBe(true));
    expect(structuralHealth).toHaveBeenCalledWith({ desde: '2026-09-06', hasta: '2026-10-06' }, controller.signal);
  });
});
