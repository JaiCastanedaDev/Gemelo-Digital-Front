import { describe, expect, it } from 'vitest';
import { locateSensors, parseTwinMapping, type SensorRef } from './twinMapping';

const GUID_A = '0BWBFhgTRGPaWlSyhVgOes';
const GUID_B = '1MvKyLbp8EYnrFhnIas_2N';
const sensors: SensorRef[] = [
  { sensor_id: 'a', name: 'Sensor A', zone: 'Lobby', category: 'comfort' },
  { sensor_id: 'b', name: 'Sensor B', zone: 'Sótano', category: 'structural' },
  { sensor_id: 'c', name: 'Sensor C', zone: 'Cubierta', category: 'structural' },
];
const mapping = parseTwinMapping({
  model_version: 'sample-1',
  mappings: [
    { sensor_id: 'a', ifc_global_id: GUID_A, ifc_space: null, zone: 'Lobby' },
    { sensor_id: 'b', ifc_global_id: GUID_B, ifc_space: null, zone: 'Sótano' },
  ],
});

describe('parseTwinMapping', () => {
  it('rechaza un GlobalId con largo o caracteres inválidos', () => {
    const bad = (id: string) =>
      parseTwinMapping({ model_version: 'v', mappings: [{ sensor_id: 'a', ifc_global_id: id, ifc_space: null, zone: 'z' }] });
    expect(() => bad('corto')).toThrow();
    expect(() => bad(`${GUID_A}x`)).toThrow();
    expect(() => bad('0BWBFhgTRGPaWlSyhVge*s')).toThrow();
  });
  it('rechaza sensor_id repetidos y campos faltantes', () => {
    const entry = { sensor_id: 'a', ifc_global_id: GUID_A, ifc_space: null, zone: 'z' };
    expect(() => parseTwinMapping({ model_version: 'v', mappings: [entry, entry] })).toThrow();
    expect(() => parseTwinMapping({ mappings: [] })).toThrow();
  });
  it('acepta ifc_global_id nulo', () => {
    expect(
      parseTwinMapping({ model_version: 'v', mappings: [{ sensor_id: 'a', ifc_global_id: null, ifc_space: 'Lobby', zone: 'z' }] })
        .mappings,
    ).toHaveLength(1);
  });
});

describe('locateSensors', () => {
  it('ubica los mapeados y deja los demás "sin-mapa"', () => {
    const result = locateSensors({ mapping, modelVersion: 'sample-1', sensors });
    expect(result.located).toEqual([
      { sensorId: 'a', guid: GUID_A },
      { sensorId: 'b', guid: GUID_B },
    ]);
    expect(result.unlocated).toEqual([{ sensorId: 'c', name: 'Sensor C', zone: 'Cubierta', reason: 'sin-mapa' }]);
    expect(result.versionMismatch).toBe(false);
  });
  it('si la versión del mapa no es la del modelo, ninguno se ubica y se dice por qué', () => {
    const result = locateSensors({ mapping, modelVersion: 'sample-2', sensors });
    expect(result.located).toEqual([]);
    expect(result.unlocated.map((u) => u.reason)).toEqual(['version', 'version', 'version']);
    expect(result.versionMismatch).toBe(true);
  });
  it('sin mapa (falló la carga) todos quedan "sin-mapa"', () => {
    const result = locateSensors({ mapping: null, modelVersion: 'sample-1', sensors });
    expect(result.located).toEqual([]);
    expect(result.unlocated.every((u) => u.reason === 'sin-mapa')).toBe(true);
  });
  it('un GlobalId que no existe en el modelo queda "sin-elemento"', () => {
    const result = locateSensors({ mapping, modelVersion: 'sample-1', sensors, foundGuids: new Set([GUID_A]) });
    expect(result.located.map((l) => l.sensorId)).toEqual(['a']);
    expect(result.unlocated.find((u) => u.sensorId === 'b')?.reason).toBe('sin-elemento');
  });
  it('una entrada con ifc_global_id nulo es "sin-elemento-asignado", no "sin-mapa"', () => {
    const withNull = parseTwinMapping({
      model_version: 'sample-1',
      mappings: [{ sensor_id: 'c', ifc_global_id: null, ifc_space: 'Cubierta', zone: 'Cubierta' }],
    });
    const result = locateSensors({ mapping: withNull, modelVersion: 'sample-1', sensors });
    expect(result.unlocated.find((u) => u.sensorId === 'c')?.reason).toBe('sin-elemento-asignado');
    expect(result.unlocated.find((u) => u.sensorId === 'a')?.reason).toBe('sin-mapa');
  });
  it('ordena los no ubicados por nombre y ignora entradas del mapa sin sensor', () => {
    const extra = parseTwinMapping({
      model_version: 'sample-1',
      mappings: [{ sensor_id: 'fantasma', ifc_global_id: GUID_A, ifc_space: null, zone: 'z' }],
    });
    const result = locateSensors({ mapping: extra, modelVersion: 'sample-1', sensors: [...sensors].reverse() });
    expect(result.located).toEqual([]);
    expect(result.unlocated.map((u) => u.name)).toEqual(['Sensor A', 'Sensor B', 'Sensor C']);
  });
});
