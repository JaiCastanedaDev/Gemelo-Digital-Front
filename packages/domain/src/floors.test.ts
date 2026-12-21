import { describe, expect, it } from 'vitest';
import { floorAction, floorLevels, levelLabel } from './floors';

const floors = [{ floor_id: 'f0' }, { floor_id: 'f1' }, { floor_id: 'f2' }];
const alert = (floor_id: string | null | undefined, level: 'CRITICAL' | 'WARNING' | 'INFO', acknowledged = false) => ({
  floor_id,
  level,
  acknowledged,
});

describe('floorLevels', () => {
  it('un piso sin alertas es OK y todos los pisos aparecen', () => {
    const levels = floorLevels(floors, []);
    expect([...levels.keys()]).toEqual(['f0', 'f1', 'f2']);
    expect([...levels.values()]).toEqual(['OK', 'OK', 'OK']);
  });

  it('toma la peor alerta del piso', () => {
    const levels = floorLevels(floors, [alert('f1', 'WARNING'), alert('f1', 'CRITICAL')]);
    expect(levels.get('f1')).toBe('CRITICAL');
    expect(levels.get('f0')).toBe('OK');
  });

  it('una advertencia sola deja el piso en WARNING', () => {
    expect(floorLevels(floors, [alert('f2', 'WARNING')]).get('f2')).toBe('WARNING');
  });

  it('INFO no cambia el nivel', () => {
    expect(floorLevels(floors, [alert('f0', 'INFO')]).get('f0')).toBe('OK');
  });

  it('las alertas reconocidas se ignoran', () => {
    expect(floorLevels(floors, [alert('f0', 'CRITICAL', true)]).get('f0')).toBe('OK');
  });

  it('una alerta sin piso o de otro piso no afecta', () => {
    const levels = floorLevels(floors, [alert(null, 'CRITICAL'), alert(undefined, 'CRITICAL'), alert('otro', 'CRITICAL')]);
    expect([...levels.values()]).toEqual(['OK', 'OK', 'OK']);
  });
});

describe('textos por nivel', () => {
  it('floorAction usa los textos del prototipo', () => {
    expect(floorAction('OK')).toBe('Sin acción requerida.');
    expect(floorAction('WARNING')).toBe('Revisión técnica en 48–72 h.');
    expect(floorAction('CRITICAL')).toBe('Intervención inmediata.');
  });

  it('levelLabel', () => {
    expect(levelLabel('OK')).toBe('Óptimo');
    expect(levelLabel('WARNING')).toBe('Advertencia');
    expect(levelLabel('CRITICAL')).toBe('Crítico');
  });
});
