import type { MaintenanceStatus } from '@gd/api';
import { cleanDescription } from '@gd/domain';

export const TASK_TABS = ['pendientes', 'progreso', 'completadas'] as const;
export type TaskTab = (typeof TASK_TABS)[number];
export const TAB_STATUS: Record<TaskTab, MaintenanceStatus> = {
  pendientes: 'PENDING',
  progreso: 'IN_PROGRESS',
  completadas: 'DONE',
};
export const TAB_LABEL: Record<TaskTab, string> = {
  pendientes: 'Pendientes',
  progreso: 'En progreso',
  completadas: 'Completadas',
};

export interface MaintenanceView {
  tab: TaskTab;
  creating: boolean;
  description: string;
}

export function readMaintenanceView(params: URLSearchParams): MaintenanceView {
  const tab = params.get('estado');
  return {
    tab: (TASK_TABS as readonly string[]).includes(tab ?? '') ? (tab as TaskTab) : 'pendientes',
    creating: params.get('nueva') === '1',
    description: cleanDescription(params.get('descripcion') ?? ''),
  };
}

export function withMaintenanceView(params: URLSearchParams, patch: { tab?: TaskTab; creating?: boolean }): URLSearchParams {
  const next = new URLSearchParams(params);
  if (patch.tab !== undefined) {
    if (patch.tab === 'pendientes') next.delete('estado');
    else next.set('estado', patch.tab);
  }
  if (patch.creating === true) next.set('nueva', '1');
  if (patch.creating === false) {
    next.delete('nueva');
    next.delete('descripcion');
  }
  return next;
}
