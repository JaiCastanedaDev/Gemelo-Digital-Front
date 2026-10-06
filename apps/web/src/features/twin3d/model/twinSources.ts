import { TwinLoadError } from './twinErrors';
import { parseTwinMapping, type TwinMapping } from './twinMapping';

type FetchFn = (input: string, init?: { signal?: AbortSignal }) => Promise<Response>;
const defaultFetch: FetchFn = (input, init) => fetch(input, init);

/** Origen del modelo: hoy un activo estático; mañana un endpoint (spec §10.4). */
export interface ModelSource {
  version: string;
  load(options?: { signal?: AbortSignal; onProgress?: (fraction: number | null) => void }): Promise<Uint8Array>;
}
/** Origen del mapa sensor → elemento: hoy `twin-mapping.json`; mañana la API. */
export interface MappingSource {
  load(signal?: AbortSignal): Promise<TwinMapping>;
}

async function request(fetchFn: FetchFn, url: string, signal: AbortSignal | undefined, kind: 'descarga' | 'mapa', what: string) {
  let response: Response;
  try {
    response = await fetchFn(url, { signal });
  } catch (error) {
    if (signal?.aborted || (error instanceof DOMException && error.name === 'AbortError')) throw error;
    throw new TwinLoadError(kind, `No se pudo descargar ${what}.`, { cause: error });
  }
  if (!response.ok) throw new TwinLoadError(kind, `No se pudo descargar ${what} (HTTP ${response.status}).`);
  return response;
}

export function createStaticModelSource(config: { url: string; version: string; fetchFn?: FetchFn }): ModelSource {
  const fetchFn = config.fetchFn ?? defaultFetch;
  return {
    version: config.version,
    async load({ signal, onProgress } = {}) {
      const response = await request(fetchFn, config.url, signal, 'descarga', 'el modelo 3D');
      const total = Number(response.headers.get('content-length')) || 0;
      const reader = response.body?.getReader();
      if (!reader) {
        const bytes = new Uint8Array(await response.arrayBuffer());
        onProgress?.(1);
        return bytes;
      }
      const chunks: Uint8Array[] = [];
      let received = 0;
      for (;;) {
        const { done, value } = await reader.read();
        if (done) break;
        chunks.push(value);
        received += value.byteLength;
        onProgress?.(total > 0 ? Math.min(1, received / total) : null);
      }
      const bytes = new Uint8Array(received);
      let offset = 0;
      for (const chunk of chunks) {
        bytes.set(chunk, offset);
        offset += chunk.byteLength;
      }
      onProgress?.(1);
      return bytes;
    },
  };
}

export function createStaticMappingSource(config: { url: string; fetchFn?: FetchFn }): MappingSource {
  const fetchFn = config.fetchFn ?? defaultFetch;
  return {
    async load(signal) {
      const response = await request(fetchFn, config.url, signal, 'mapa', 'el mapa de sensores');
      try {
        return parseTwinMapping(await response.json());
      } catch (error) {
        throw new TwinLoadError('mapa', 'El mapa de sensores no es válido.', { cause: error });
      }
    },
  };
}
