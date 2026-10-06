import { afterEach, describe, expect, it, vi } from 'vitest';
import { MODEL_VERSION } from '../../../scripts/sample-ifc';
import { defaultTwinEnvironment } from './twinEnvironment';

describe('entorno por defecto del gemelo', () => {
  afterEach(() => vi.unstubAllGlobals());

  it('la versión del modelo y su URL coinciden con el IFC de ejemplo generado', async () => {
    expect(defaultTwinEnvironment.modelSource.version).toBe(MODEL_VERSION);
    const fetchSpy = vi.fn<(url: string) => Promise<Response>>(async () => new Response(new Uint8Array([1])));
    vi.stubGlobal('fetch', fetchSpy);
    await defaultTwinEnvironment.modelSource.load();
    expect(fetchSpy.mock.calls[0]?.[0].endsWith(`${MODEL_VERSION}.ifc`)).toBe(true);
  });

  it('el WASM sale de una ruta versionada y el worker de una URL del propio sitio', () => {
    const options = defaultTwinEnvironment.engineOptions();
    expect(options.wasmPath).toMatch(/^\/3d\/\d+\.\d+\.\d+\/$/);
    expect(options.workerUrl).not.toMatch(/^https?:\/\/(?!localhost)/);
  });
});
