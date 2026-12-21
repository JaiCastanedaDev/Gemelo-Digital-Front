import fragmentsWorkerUrl from '@thatopen/fragments/worker?url';
import { createContext, useContext } from 'react';
import type { TwinEngineFactory, TwinEngineOptions } from './engine/twinEngine';
import { createStaticMappingSource, createStaticModelSource, type MappingSource, type ModelSource } from './model/twinSources';
import { detectWebGL } from './useWebGLSupport';

/** Modelo 3D de una torre y el mapa que ubica sus sensores en él. */
export interface TwinSources {
  modelSource: ModelSource;
  mappingSource: MappingSource;
}

export interface TwinEnvironment {
  engineFactory: TwinEngineFactory;
  engineOptions(): TwinEngineOptions;
  /** Fuentes de la torre con ese `model_key`. Misma clave, mismo objeto (los efectos dependen de él). */
  sourcesFor(modelKey: string): TwinSources;
  /** Modelo para un conjunto sin torres (o sin `model_key` configurado). */
  defaultModelKey: string;
  webglSupported(): boolean;
}

function readBackground(): string {
  const value = getComputedStyle(document.documentElement).getPropertyValue('--bg').trim();
  return value || '#f6f7f9';
}

/** `/models/{key}.ifc` y `/models/twin-mapping.{key}.json`: la clave es la versión del modelo. */
export function createStaticSourcesFor(): (modelKey: string) => TwinSources {
  const cache = new Map<string, TwinSources>();
  return (modelKey) => {
    let sources = cache.get(modelKey);
    if (!sources) {
      // La clave viene del backend: se codifica para que no pueda salirse de /models/.
      const key = encodeURIComponent(modelKey);
      sources = {
        modelSource: createStaticModelSource({ url: `/models/${key}.ifc`, version: modelKey }),
        mappingSource: createStaticMappingSource({ url: `/models/twin-mapping.${key}.json` }),
      };
      cache.set(modelKey, sources);
    }
    return sources;
  };
}

/** El motor real se importa de forma diferida: Three.js y web-ifc nunca entran al arranque. */
export const defaultTwinEnvironment: TwinEnvironment = {
  engineFactory: async (container, options) => (await import('./engine/createTwinEngine')).createTwinEngine(container, options),
  engineOptions: () => ({ workerUrl: fragmentsWorkerUrl, wasmPath: __TWIN_WASM_PATH__, background: readBackground() }),
  sourcesFor: createStaticSourcesFor(),
  defaultModelKey: import.meta.env.VITE_TWIN_MODEL_KEY || 'sample-1',
  webglSupported: detectWebGL,
};

const TwinEnvironmentContext = createContext<TwinEnvironment>(defaultTwinEnvironment);
export const TwinEnvironmentProvider = TwinEnvironmentContext.Provider;
export function useTwinEnvironment(): TwinEnvironment {
  return useContext(TwinEnvironmentContext);
}
