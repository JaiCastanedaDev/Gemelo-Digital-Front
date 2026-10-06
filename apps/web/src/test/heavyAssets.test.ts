import { existsSync, readdirSync } from 'node:fs';
import { dirname, resolve } from 'node:path';
import { fileURLToPath } from 'node:url';
import { describe, expect, it } from 'vitest';
import { isHeavyTwinAsset } from '../../e2e/heavyAssets';

const assetsDir = resolve(dirname(fileURLToPath(import.meta.url)), '../../dist/assets');
const builtWorkers = existsSync(assetsDir) ? readdirSync(assetsDir).filter((name) => /^worker-.*\.mjs$/.test(name)) : [];

describe('isHeavyTwinAsset (filtro de los e2e de "no descarga nada")', () => {
  it('reconoce los activos pesados', () => {
    expect(isHeavyTwinAsset('/assets/worker-AbC123.mjs')).toBe(true);
    expect(
      isHeavyTwinAsset(
        '/@fs/D:/repo/node_modules/.pnpm/@thatopen+fragments@3.4.8_x/node_modules/@thatopen/fragments/dist/Worker/worker.mjs',
      ),
    ).toBe(true);
    expect(isHeavyTwinAsset('/3d/0.0.77/web-ifc.wasm')).toBe(true);
    expect(isHeavyTwinAsset('/models/sample-1.ifc')).toBe(true);
  });

  it('no marca el código de la app ni el módulo `?url` de dev', () => {
    expect(isHeavyTwinAsset('/assets/index-xyz.js')).toBe(false);
    expect(isHeavyTwinAsset('/assets/Twin3DPage-abc.js')).toBe(false);
    expect(
      isHeavyTwinAsset('/@fs/D:/repo/node_modules/@thatopen/fragments/dist/Worker/worker.mjs?url'),
    ).toBe(false);
  });

  // Se omite (no pasa en falso) si no hay build o si el dist es de una versión anterior sin ese worker.
  it.skipIf(builtWorkers.length === 0)('el worker con hash que emite el build coincide con el filtro', () => {
    for (const name of builtWorkers) expect(isHeavyTwinAsset(`/assets/${name}`)).toBe(true);
  });
});
