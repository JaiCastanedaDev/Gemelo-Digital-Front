import { z } from 'zod';

/** Alcance de una consulta: `null` = todo el conjunto (no se envía el parámetro), `'common'` = zonas comunes, o un id de torre. */
export type TowerScope = string | null;

export const towerLevelSchema = z.enum(['CRITICAL', 'WARNING', 'OK']);
export type TowerLevel = z.infer<typeof towerLevelSchema>;

export const alertsSummarySchema = z.object({
  CRITICAL: z.number().int(),
  WARNING: z.number().int(),
  INFO: z.number().int(),
  total: z.number().int(),
});

export const towerFloorSchema = z.object({
  floor_id: z.string(),
  name: z.string(),
  order: z.number().int(),
});
export type TowerFloor = z.infer<typeof towerFloorSchema>;

export const towerSchema = z.object({
  tower_id: z.string(),
  name: z.string(),
  order: z.number().int(),
  model_key: z.string().nullable(),
  floors: z.array(towerFloorSchema),
  health_score: z.number(),
  level: towerLevelSchema,
  alerts_summary: alertsSummarySchema,
});
export type Tower = z.infer<typeof towerSchema>;

export const towerCommonSchema = z.object({
  health_score: z.number(),
  level: towerLevelSchema,
  alerts_summary: alertsSummarySchema,
  sensors: z.number().int(),
});
export type TowerCommon = z.infer<typeof towerCommonSchema>;

export const towersResponseSchema = z.object({
  building_id: z.string().optional(),
  towers: z.array(towerSchema),
  common: towerCommonSchema.nullable(),
});
export type TowersResponse = z.infer<typeof towersResponseSchema>;
