import type { HttpClient } from './http';
import { alertAdminSchema, alertListAdminSchema, alertListResidenteSchema } from './schemas/alerts';
import {
  comfortAdminSchema,
  comfortResidenteSchema,
  dashboardConsumptionSchema,
  dashboardConsumptionDailySchema,
  dashboardGeneralSchema,
  dashboardStructuralSchema,
} from './schemas/dashboard';
import { maintenanceListSchema, maintenanceTaskSchema, type MaintenanceStatus } from './schemas/maintenance';
import { readingPageSchema, sensorListSchema, type Reading } from './schemas/sensors';
import { towersResponseSchema, type TowerScope } from './schemas/towers';

export interface AlertFilters {
  level?: 'CRITICAL' | 'WARNING' | 'INFO';
  acknowledged?: boolean;
}

export interface DateRange {
  desde?: string;
  hasta?: string;
}

const DAY_ONLY = /^(\d{4})-(\d{2})-(\d{2})$/;
const BOGOTA_OFFSET_HOURS = 5;
const DAY_MS = 24 * 60 * 60 * 1000;

/**
 * El backend exige instantes ISO-8601 en UTC (sufijo Z). La interfaz trabaja con días
 * `YYYY-MM-DD` de Bogotá (UTC-5, sin horario de verano): `desde` es el inicio de ese día y
 * `hasta` su último milisegundo. Lo que no sea un día se envía tal cual para que el backend lo valide.
 */
export function bogotaDayToInstant(value: string | undefined, edge: 'start' | 'end'): string | undefined {
  const match = value === undefined ? null : DAY_ONLY.exec(value);
  if (!match) return value;
  const [year, month, day] = [Number(match[1]), Number(match[2]), Number(match[3])];
  const check = new Date(Date.UTC(year, month - 1, day));
  if (check.getUTCFullYear() !== year || check.getUTCMonth() !== month - 1 || check.getUTCDate() !== day) return value;
  const start = Date.UTC(year, month - 1, day, BOGOTA_OFFSET_HOURS);
  return new Date(edge === 'start' ? start : start + DAY_MS - 1).toISOString();
}

/** Páginas por tramo (5000 lecturas cada una en el backend): 50 cubren de sobra MAX_READINGS_PER_RANGE (200 000). */
const MAX_READING_PAGES = 50;

const alertQuery =(filters: AlertFilters) => ({ level: filters.level, acknowledged: filters.acknowledged });
const enc = encodeURIComponent;
/** `null`/ausente = todo el conjunto: el parámetro no se envía. */
const towerQuery = (tower?: TowerScope) => (tower ? { tower } : {});

export function createApi(http: HttpClient) {
  return {
    dashboard: {
      general: (signal?: AbortSignal, tower?: TowerScope) =>
        http.get('/dashboard/general', { schema: dashboardGeneralSchema, query: towerQuery(tower), signal }),
      structural: (signal?: AbortSignal, tower?: TowerScope) =>
        http.get('/dashboard/structural', { schema: dashboardStructuralSchema, query: towerQuery(tower), signal }),
      consumption: (signal?: AbortSignal, tower?: TowerScope) =>
        http.get('/dashboard/consumption', { schema: dashboardConsumptionSchema, query: towerQuery(tower), signal }),
      consumptionDaily: (signal?: AbortSignal, tower?: TowerScope) =>
        http.get('/dashboard/consumption/daily', { schema: dashboardConsumptionDailySchema, query: towerQuery(tower), signal }),
      comfortAdmin: (signal?: AbortSignal, tower?: TowerScope) =>
        http.get('/dashboard/comfort', { schema: comfortAdminSchema, query: towerQuery(tower), signal }),
      comfortResidente: (signal?: AbortSignal, tower?: TowerScope) =>
        http.get('/dashboard/comfort', { schema: comfortResidenteSchema, query: towerQuery(tower), signal }),
    },
    towers: {
      list: (signal?: AbortSignal) => http.get('/towers', { schema: towersResponseSchema, signal }),
    },
    sensors: {
      list: (signal?: AbortSignal, tower?: TowerScope) =>
        http.get('/sensors', { schema: sensorListSchema, query: towerQuery(tower), signal }),
      /** Todas las lecturas del rango: encadena las páginas del backend siguiendo `next_desde`. */
      readings: async (sensorId: string, range: DateRange, signal?: AbortSignal): Promise<Reading[]> => {
        const readings: Reading[] = [];
        let desde = range.desde;
        for (let page = 0; page < MAX_READING_PAGES; page += 1) {
          const result = await http.get(`/sensors/${enc(sensorId)}/data`, {
            schema: readingPageSchema,
            query: { desde, hasta: range.hasta },
            signal,
          });
          readings.push(...result.data);
          // Un cursor que no avanza dejaría el bucle girando: se corta como si fuera la última página.
          if (result.next === null || result.next === desde) return readings;
          desde = result.next;
        }
        // Tope de seguridad: con este volumen la serie ya supera MAX_READINGS_PER_RANGE y la UI pide un rango menor.
        return readings;
      },
    },
    alerts: {
      listAdmin: (filters: AlertFilters = {}, signal?: AbortSignal, tower?: TowerScope) =>
        http.get('/alerts', { schema: alertListAdminSchema, query: { ...alertQuery(filters), ...towerQuery(tower) }, signal }),
      listResidente: (filters: AlertFilters = {}, signal?: AbortSignal, tower?: TowerScope) =>
        http.get('/alerts', { schema: alertListResidenteSchema, query: { ...alertQuery(filters), ...towerQuery(tower) }, signal }),
      ack: (alertId: string) => http.post(`/alerts/${enc(alertId)}/ack`, { schema: alertAdminSchema }),
    },
    maintenance: {
      list: (status?: MaintenanceStatus, signal?: AbortSignal, tower?: TowerScope) =>
        http.get('/maintenance', { schema: maintenanceListSchema, query: { status, ...towerQuery(tower) }, signal }),
      // El backend acepta `due_date` ausente o como instante UTC (nunca null ni un día suelto): el día de Bogotá
      // vence en su último milisegundo, y sin fecha el campo no se envía.
      // `tower_id`: null = tarea del conjunto; ausente = no se envía.
      create: ({ description, due_date, tower_id }: { description: string; due_date?: string | null; tower_id?: string | null }) =>
        http.post('/maintenance', {
          schema: maintenanceTaskSchema,
          body: {
            description,
            ...(due_date ? { due_date: bogotaDayToInstant(due_date, 'end') } : {}),
            ...(tower_id !== undefined ? { tower_id } : {}),
          },
        }),
      complete: (
        id: string,
        file: unknown,
        options: { fileName?: string; onProgress?: (fraction: number) => void; signal?: AbortSignal } = {},
      ) =>
        http.upload(`/maintenance/${enc(id)}/complete`, {
          schema: maintenanceTaskSchema,
          file,
          fieldName: 'evidence',
          ...options,
        }),
    },
    files: {
      /** Archivo protegido (evidencia): se descarga con Bearer y nunca fuera del backend. */
      protected: (url: string, signal?: AbortSignal) => http.getBlobByUrl(url, { signal }),
    },
    reports: {
      structuralHealth: (range: DateRange = {}, signal?: AbortSignal) =>
        http.getBlob('/reports/structural_health', {
          query: { desde: bogotaDayToInstant(range.desde, 'start'), hasta: bogotaDayToInstant(range.hasta, 'end') },
          signal,
        }),
    },
  };
}

export type Api = ReturnType<typeof createApi>;
