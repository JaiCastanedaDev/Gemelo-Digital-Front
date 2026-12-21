import type { FloorLevel } from '@gd/domain';

/** Medidas de `bld()` del prototipo: ancho, alto y fuga isométrica de cada piso. */
export const FLOOR_W = 150;
export const FLOOR_H = 32;
export const FLOOR_DX = 64;
export const FLOOR_DY = 32;
export const FLOOR_X0 = 60;
const FLOOR_PITCH = FLOOR_H + 2;
const TOP_MARGIN = 26;
const VIEW_W = 400;

/**
 * Posición vertical de cada piso (0 = el más bajo) y viewBox. Con 7 pisos da exactamente el
 * `0 0 400 315` del prototipo; con más o menos, el edificio crece o se encoge y siempre cabe.
 */
export function floorGeometry(count: number): { viewBox: string; base: number; floors: { y: number }[] } {
  const base = TOP_MARGIN + FLOOR_DY + Math.max(count - 1, 0) * FLOOR_PITCH;
  return {
    viewBox: `0 0 ${VIEW_W} ${base + FLOOR_H + 21}`,
    base,
    floors: Array.from({ length: count }, (_, i) => ({ y: base - i * FLOOR_PITCH })),
  };
}

const LEVEL_HEX: Record<FloorLevel, string> = { OK: '#1f9d63', WARNING: '#e0931a', CRITICAL: '#d64545' };

function shade(hex: string, factor: number): string {
  const n = parseInt(hex.slice(1), 16);
  const channels = [n >> 16, (n >> 8) & 255, n & 255].map((x) => Math.round(Math.min(255, x * factor)));
  return `rgb(${channels.join(',')})`;
}

/** Los tres tonos de un piso: frente, lateral (más oscuro) y techo (más claro), como en el prototipo. */
export function floorShades(level: FloorLevel): { front: string; side: string; top: string } {
  const hex = LEVEL_HEX[level];
  return { front: shade(hex, 0.9), side: shade(hex, 0.66), top: shade(hex, 1.15) };
}
