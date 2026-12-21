import { readFileSync } from 'node:fs';
import { dirname, resolve } from 'node:path';
import { fileURLToPath } from 'node:url';
import { describe, expect, it } from 'vitest';
import { db, resetDb } from '../../../mocks/db';
import { MODEL_VERSION, buildSample, ifcGuid } from '../../../../scripts/sample-ifc';

const publicFile = (name: string) =>
  readFileSync(resolve(dirname(fileURLToPath(import.meta.url)), '../../../../public/models', name), 'utf8');

describe('modelo de ejemplo', () => {
  it('es determinista', () => {
    expect(buildSample()).toEqual(buildSample());
  });

  it('los archivos versionados coinciden con lo que genera el script (si no, correr pnpm model:generate)', () => {
    const { ifc, twinMapping } = buildSample();
    expect(publicFile('sample-1.ifc')).toBe(ifc);
    expect(JSON.parse(publicFile('twin-mapping.sample-1.json'))).toEqual(twinMapping);
  });

  it('los GlobalId son válidos y únicos', () => {
    const { twinMapping } = buildSample();
    const guids = twinMapping.mappings.map((m) => m.ifc_global_id);
    for (const guid of guids) expect(guid).toMatch(/^[0-3][0-9A-Za-z_$]{21}$/);
    expect(new Set(guids).size).toBe(guids.length);
    expect(ifcGuid('x')).toBe(ifcGuid('x'));
    expect(ifcGuid('x')).not.toBe(ifcGuid('y'));
  });

  it('el mapa cubre exactamente los sensores del seed, con la misma zona', () => {
    resetDb('sano');
    const { twinMapping } = buildSample();
    const fromSeed = db.sensors.map((s) => `${s.sensor_id}|${s.zone}`).sort();
    const fromMap = twinMapping.mappings.map((m) => `${m.sensor_id}|${m.zone}`).sort();
    expect(fromMap).toEqual(fromSeed);
    expect(twinMapping.model_version).toBe(MODEL_VERSION);
  });

  it('cada GlobalId mapeado existe como elemento del IFC', () => {
    const { ifc, twinMapping } = buildSample();
    for (const { ifc_global_id } of twinMapping.mappings) expect(ifc).toContain(`'${ifc_global_id}'`);
    expect(ifc.match(/IFCBUILDINGELEMENTPROXY\(/g)).toHaveLength(22);
    expect(ifc.match(/IFCBUILDINGSTOREY\(/g)).toHaveLength(3);
    expect(ifc.match(/IFCSPACE\(/g)).toHaveLength(13);
    expect(ifc).toContain("FILE_SCHEMA(('IFC4'))");
  });
});
