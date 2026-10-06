import { describe, expect, it, vi } from 'vitest';
import { TwinLoadError } from './twinErrors';
import { createStaticMappingSource, createStaticModelSource } from './twinSources';

function streamOf(chunks: number[][], headers: Record<string, string> = {}) {
  return new Response(
    new ReadableStream<Uint8Array>({
      start(controller) {
        for (const chunk of chunks) controller.enqueue(new Uint8Array(chunk));
        controller.close();
      },
    }),
    { headers },
  );
}

describe('fuente estática del modelo', () => {
  it('descarga por partes, concatena y avisa el progreso', async () => {
    const fetchFn = vi.fn(async () => streamOf([[1, 2], [3, 4]], { 'content-length': '4' }));
    const source = createStaticModelSource({ url: '/m.ifc', version: 'sample-1', fetchFn });
    const progress: Array<number | null> = [];
    const bytes = await source.load({ onProgress: (f) => progress.push(f) });
    expect([...bytes]).toEqual([1, 2, 3, 4]);
    expect(progress).toEqual([0.5, 1, 1]);
    expect(source.version).toBe('sample-1');
  });
  it('sin content-length el progreso es nulo hasta terminar', async () => {
    const source = createStaticModelSource({ url: '/m.ifc', version: 'v', fetchFn: async () => streamOf([[1], [2]]) });
    const progress: Array<number | null> = [];
    await source.load({ onProgress: (f) => progress.push(f) });
    expect(progress).toEqual([null, null, 1]);
  });
  it('un HTTP de error es un TwinLoadError de descarga', async () => {
    const source = createStaticModelSource({ url: '/m.ifc', version: 'v', fetchFn: async () => new Response('x', { status: 404 }) });
    await expect(source.load()).rejects.toMatchObject({ name: 'TwinLoadError', kind: 'descarga' });
  });
  it('un fallo de red es un TwinLoadError de descarga, pero un abort se propaga tal cual', async () => {
    const network = createStaticModelSource({ url: '/m.ifc', version: 'v', fetchFn: async () => { throw new TypeError('red'); } });
    await expect(network.load()).rejects.toBeInstanceOf(TwinLoadError);
    const controller = new AbortController();
    controller.abort();
    const aborted = createStaticModelSource({
      url: '/m.ifc', version: 'v',
      fetchFn: async () => { throw new DOMException('abortado', 'AbortError'); },
    });
    await expect(aborted.load({ signal: controller.signal })).rejects.toMatchObject({ name: 'AbortError' });
  });
});

describe('fuente estática del mapa', () => {
  const GUID = '0BWBFhgTRGPaWlSyhVgOes';
  it('valida y devuelve el mapa', async () => {
    const body = { model_version: 'sample-1', mappings: [{ sensor_id: 'a', ifc_global_id: GUID, ifc_space: null, zone: 'z' }] };
    const source = createStaticMappingSource({ url: '/m.json', fetchFn: async () => Response.json(body) });
    expect((await source.load()).mappings[0]?.sensor_id).toBe('a');
  });
  it('JSON roto o inválido es un TwinLoadError de mapa', async () => {
    const broken = createStaticMappingSource({ url: '/m.json', fetchFn: async () => new Response('<html>') });
    await expect(broken.load()).rejects.toMatchObject({ kind: 'mapa' });
    const invalid = createStaticMappingSource({ url: '/m.json', fetchFn: async () => Response.json({ nada: 1 }) });
    await expect(invalid.load()).rejects.toMatchObject({ kind: 'mapa' });
  });
});
