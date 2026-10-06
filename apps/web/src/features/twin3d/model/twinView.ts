export type TwinCategory = 'structural' | 'consumption' | 'comfort';
const CATEGORIES: readonly string[] = ['structural', 'consumption', 'comfort'];
const SENSOR_ID = /^[A-Za-z0-9_-]{1,64}$/;
const STOREY_ID = /^[a-z0-9-]{1,32}$/;

export interface TwinView {
  sensorId?: string;
  storeyId?: string;
  category?: TwinCategory;
}

export function readTwinView(params: URLSearchParams): TwinView {
  const view: TwinView = {};
  const sensorId = params.get('sensor');
  if (sensorId !== null && SENSOR_ID.test(sensorId)) view.sensorId = sensorId;
  const storeyId = params.get('piso');
  if (storeyId !== null && STOREY_ID.test(storeyId)) view.storeyId = storeyId;
  const category = params.get('categoria');
  if (category !== null && CATEGORIES.includes(category)) view.category = category as TwinCategory;
  return view;
}

/**
 * Cambia `piso`, `categoria` o `sensor` conservando el resto (p. ej. `rango` del panel). `null` borra.
 * La selección de sensor se hace con `useSensorSelection` (que aplica la regla de borrar `rango`
 * sin sensor); `withTwinView` solo toca `piso`/`categoria`/`sensor` si se le pide.
 */
export function withTwinView(
  params: URLSearchParams,
  patch: { sensorId?: string | null; storeyId?: string | null; category?: TwinCategory | null },
): URLSearchParams {
  const next = new URLSearchParams(params);
  const apply = (key: string, value: string | null | undefined) => {
    if (value === null) next.delete(key);
    else if (value !== undefined) next.set(key, value);
  };
  apply('sensor', patch.sensorId);
  apply('piso', patch.storeyId);
  apply('categoria', patch.category);
  return next;
}
