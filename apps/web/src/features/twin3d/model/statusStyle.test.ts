import type { SensorStatus } from '@gd/domain';
import { describe, expect, it } from 'vitest';
import { TWIN_STYLE, styleKeyFor } from './statusStyle';

const status = (level: SensorStatus['level']): SensorStatus => ({
  sensorId: 's', level, lastSeenAt: null, zone: 'z', category: 'structural',
});

describe('estilos del gemelo', () => {
  it('hay un estilo para cada estado y para el desconocido, con colores distintos', () => {
    expect(Object.keys(TWIN_STYLE).sort()).toEqual(['CRITICAL', 'INFO', 'OFFLINE', 'OK', 'UNKNOWN', 'WARNING']);
    const colors = Object.values(TWIN_STYLE).map((s) => s.color);
    expect(new Set(colors).size).toBe(colors.length);
    for (const style of Object.values(TWIN_STYLE)) expect(style.color).toMatch(/^#[0-9a-f]{6}$/);
  });
  it('OFFLINE es gris semitransparente y el resto es opaco', () => {
    expect(TWIN_STYLE.OFFLINE.transparent).toBe(true);
    expect(TWIN_STYLE.OFFLINE.opacity).toBeLessThan(1);
    for (const key of ['CRITICAL', 'WARNING', 'INFO', 'OK', 'UNKNOWN'] as const) {
      expect(TWIN_STYLE[key]).toMatchObject({ opacity: 1, transparent: false });
    }
  });
  it('sin estado fiable el estilo es UNKNOWN, nunca OK', () => {
    expect(styleKeyFor(undefined)).toBe('UNKNOWN');
    expect(styleKeyFor(status('OK'))).toBe('OK');
    expect(styleKeyFor(status('OFFLINE'))).toBe('OFFLINE');
  });
});
