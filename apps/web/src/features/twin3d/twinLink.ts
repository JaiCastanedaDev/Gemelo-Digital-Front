/**
 * Enlace "Ver en 3D" de un sensor o alerta: lleva también a la torre del sensor para que el visor
 * (uno por torre) abra el modelo correcto. Sin torres en el conjunto no se añade `torre`.
 */
export function twinLink(sensorId: string, towerId: string | null | undefined, hasTowers: boolean): string {
  const params = new URLSearchParams({ sensor: sensorId });
  if (hasTowers && towerId !== undefined) params.set('torre', towerId ?? 'common');
  return `/gemelo?${params.toString()}`;
}
