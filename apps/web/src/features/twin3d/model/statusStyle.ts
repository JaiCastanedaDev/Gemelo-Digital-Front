import type { SensorStatus, StatusLevel } from '@gd/domain';

export type TwinStyleKey = StatusLevel | 'UNKNOWN';
export const UNKNOWN_LABEL = 'Estado no disponible';

export interface TwinStyle {
  color: string;
  opacity: number;
  transparent: boolean;
}

/** Colores del 3D (hex fijos: WebGL no lee variables CSS). OFFLINE = gris semitransparente (spec §10.4). */
export const TWIN_STYLE: Record<TwinStyleKey, TwinStyle> = {
  CRITICAL: { color: '#d92d20', opacity: 1, transparent: false },
  WARNING: { color: '#f79009', opacity: 1, transparent: false },
  INFO: { color: '#2e90fa', opacity: 1, transparent: false },
  OK: { color: '#12b76a', opacity: 1, transparent: false },
  OFFLINE: { color: '#667085', opacity: 0.35, transparent: true },
  UNKNOWN: { color: '#98a2b3', opacity: 1, transparent: false },
};

/** Sin estado fiable (alertas sin cargar) el sensor nunca se pinta como Normal. */
export function styleKeyFor(status: SensorStatus | undefined): TwinStyleKey {
  return status ? status.level : 'UNKNOWN';
}
