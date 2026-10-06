import { z } from 'zod';

/** GlobalId comprimido de IFC: 22 caracteres. */
const GLOBAL_ID = /^[0-9A-Za-z_$]{22}$/;

const entrySchema = z.object({
  sensor_id: z.string().min(1).max(64),
  ifc_global_id: z.string().regex(GLOBAL_ID).nullable(),
  ifc_space: z.string().nullable(),
  zone: z.string(),
});

export const twinMappingSchema = z
  .object({ model_version: z.string().min(1), mappings: z.array(entrySchema) })
  .refine((value) => new Set(value.mappings.map((m) => m.sensor_id)).size === value.mappings.length, {
    message: 'sensor_id repetido en el mapa',
  });

export type TwinMapping = z.infer<typeof twinMappingSchema>;

export function parseTwinMapping(raw: unknown): TwinMapping {
  return twinMappingSchema.parse(raw);
}

export interface SensorRef {
  sensor_id: string;
  name: string;
  zone: string;
  category: 'structural' | 'consumption' | 'comfort';
}
export interface LocatedSensor {
  sensorId: string;
  guid: string;
}
export type UnlocatedReason = 'sin-mapa' | 'sin-elemento-asignado' | 'sin-elemento' | 'version';
export interface UnlocatedSensor {
  sensorId: string;
  name: string;
  zone: string;
  reason: UnlocatedReason;
}

/** Cruza los sensores con el mapa. `ifc_space` aún no se usa: los espacios IFC no tienen geometría visible. */
export function locateSensors(input: {
  mapping: TwinMapping | null;
  modelVersion: string;
  sensors: readonly SensorRef[];
  foundGuids?: ReadonlySet<string>;
}): { located: LocatedSensor[]; unlocated: UnlocatedSensor[]; versionMismatch: boolean } {
  const { mapping, modelVersion, sensors, foundGuids } = input;
  const versionMismatch = mapping !== null && mapping.model_version !== modelVersion;
  const guidBySensor = new Map<string, string | null>(
    mapping && !versionMismatch ? mapping.mappings.map((m) => [m.sensor_id, m.ifc_global_id]) : [],
  );
  const located: LocatedSensor[] = [];
  const unlocated: UnlocatedSensor[] = [];
  for (const sensor of sensors) {
    const base = { sensorId: sensor.sensor_id, name: sensor.name, zone: sensor.zone };
    const guid = guidBySensor.get(sensor.sensor_id) ?? null;
    if (versionMismatch) unlocated.push({ ...base, reason: 'version' });
    else if (!guidBySensor.has(sensor.sensor_id)) unlocated.push({ ...base, reason: 'sin-mapa' });
    else if (guid === null) unlocated.push({ ...base, reason: 'sin-elemento-asignado' });
    else if (foundGuids && !foundGuids.has(guid)) unlocated.push({ ...base, reason: 'sin-elemento' });
    else located.push({ sensorId: sensor.sensor_id, guid });
  }
  unlocated.sort((a, b) => a.name.localeCompare(b.name, 'es'));
  return { located, unlocated, versionMismatch };
}
