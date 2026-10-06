import { describe, expect, it } from 'vitest';
import { readTwinView, withTwinView } from './twinView';

describe('twinView', () => {
  it('lee sensor, piso y categoría válidos', () => {
    expect(readTwinView(new URLSearchParams('sensor=acc-t1-sotano&piso=piso-1&categoria=comfort'))).toEqual({
      sensorId: 'acc-t1-sotano', storeyId: 'piso-1', category: 'comfort',
    });
  });
  it('ignora valores inválidos o maliciosos', () => {
    expect(readTwinView(new URLSearchParams('sensor=%3Cx%3E&piso=Piso%201&categoria=hack'))).toEqual({});
    expect(readTwinView(new URLSearchParams(`sensor=${'a'.repeat(65)}&piso=${'a'.repeat(33)}`))).toEqual({});
  });
  it('escribe conservando los demás parámetros y quita los nulos', () => {
    const base = new URLSearchParams('rango=7d&sensor=a');
    const next = withTwinView(base, { storeyId: 'piso-1', category: 'comfort' });
    expect(next.toString()).toBe('rango=7d&sensor=a&piso=piso-1&categoria=comfort');
    expect(withTwinView(next, { storeyId: null, category: null, sensorId: null }).toString()).toBe('rango=7d');
  });
});
