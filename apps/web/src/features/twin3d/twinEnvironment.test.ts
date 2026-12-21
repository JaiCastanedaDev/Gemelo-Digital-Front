import { afterEach, describe, expect, it, vi } from 'vitest';
import { MODEL_VERSION } from '../../../scripts/sample-ifc';
import { defaultTwinEnvironment } from './twinEnvironment';

describe('entorno por defecto del gemelo', () => {
  afterEach(() => vi.unstubAllGlobals());

  it('la versión del modelo y su URL coinciden con el IFC de ejemplo generado', async () => {
    const { modelSource } = defaultTwinEnvironment.sourcesFor(MODEL_VERSION);
    expect(modelSource.version).toBe(MODEL_VERSION);
    const fetchSpy = vi.fn<(url: string) => Promise<Response>>(async () => new Response(new Uint8Array([1])));
    vi.stubGlobal('fetch', fetchSpy);
    await modelSource.load();
    expect(fetchSpy.mock.calls[0]?.[0].endsWith(`/models/${MODEL_VERSION}.ifc`)).toBe(true);
  });

  it('sourcesFor usa /models/{key}.ifc y /models/twin-mapping.{key}.json con la clave como versión', async () => {
    const fetchSpy = vi.fn<(url: string) => Promise<Response>>(async (url) =>
      url.endsWith('.json') ? Response.json({ model_version: 'building-v01', mappings: [] }) : new Response(new Uint8Array([1])),
    );
    vi.stubGlobal('fetch', fetchSpy);
    const { modelSource, mappingSource } = defaultTwinEnvironment.sourcesFor('building-v01');
    expect(modelSource.version).toBe('building-v01');
    await modelSource.load();
    await mappingSource.load();
    expect(fetchSpy.mock.calls.map((c) => c[0])).toEqual(['/models/building-v01.ifc', '/models/twin-mapping.building-v01.json']);
  });

  it('sourcesFor devuelve el mismo objeto para la misma clave (efectos estables)', () => {
    expect(defaultTwinEnvironment.sourcesFor('a')).toBe(defaultTwinEnvironment.sourcesFor('a'));
    expect(defaultTwinEnvironment.sourcesFor('a')).not.toBe(defaultTwinEnvironment.sourcesFor('b'));
  });

  it('una clave con caracteres de ruta no puede escapar de /models/', async () => {
    const fetchSpy = vi.fn<(url: string) => Promise<Response>>(async () => new Response(new Uint8Array([1])));
    vi.stubGlobal('fetch', fetchSpy);
    await defaultTwinEnvironment.sourcesFor('../secreto').modelSource.load();
    expect(fetchSpy.mock.calls[0]?.[0]).toBe('/models/..%2Fsecreto.ifc');
  });

  it('sin torres se usa el modelo de ejemplo por defecto', () => {
    expect(defaultTwinEnvironment.defaultModelKey).toBe('sample-1');
  });

  it('el WASM sale de una ruta versionada y el worker de una URL del propio sitio', () => {
    const options = defaultTwinEnvironment.engineOptions();
    expect(options.wasmPath).toMatch(/^\/3d\/\d+\.\d+\.\d+\/$/);
    expect(options.workerUrl).not.toMatch(/^https?:\/\/(?!localhost)/);
  });
});
