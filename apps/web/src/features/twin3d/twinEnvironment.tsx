import fragmentsWorkerUrl from '@thatopen/fragments/worker?url';
import { createContext, useContext } from 'react';
import type { TwinEngineFactory, TwinEngineOptions } from './engine/twinEngine';
import { createStaticMappingSource, createStaticModelSource, type MappingSource, type ModelSource } from './model/twinSources';
import { detectWebGL } from './useWebGLSupport';

export interface TwinEnvironment {
  engineFactory: TwinEngineFactory;
  engineOptions(): TwinEngineOptions;
  modelSource: ModelSource;
  mappingSource: MappingSource;
  webglSupported(): boolean;
}

function readBackground(): string {
  const value = getComputedStyle(document.documentElement).getPropertyValue('--bg').trim();
  return value || '#f6f7f9';
}

/** El motor real se importa de forma diferida: Three.js y web-ifc nunca entran al arranque. */
export const defaultTwinEnvironment: TwinEnvironment = {
  engineFactory: async (container, options) => (await import('./engine/createTwinEngine')).createTwinEngine(container, options),
  engineOptions: () => ({ workerUrl: fragmentsWorkerUrl, wasmPath: __TWIN_WASM_PATH__, background: readBackground() }),
  modelSource: createStaticModelSource({ url: '/models/sample-1.ifc', version: 'sample-1' }),
  mappingSource: createStaticMappingSource({ url: '/models/twin-mapping.json' }),
  webglSupported: detectWebGL,
};

const TwinEnvironmentContext = createContext<TwinEnvironment>(defaultTwinEnvironment);
export const TwinEnvironmentProvider = TwinEnvironmentContext.Provider;
export function useTwinEnvironment(): TwinEnvironment {
  return useContext(TwinEnvironmentContext);
}
