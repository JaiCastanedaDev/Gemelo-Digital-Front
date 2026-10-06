import type { TwinStyleKey } from '../model/statusStyle';

export interface TwinStoreyInfo {
  id: string;
  name: string;
}
export interface TwinModelInfo {
  storeys: TwinStoreyInfo[];
}
export interface TwinVisibility {
  /** Piso aislado, o null para todos. Un id desconocido se trata como null. */
  storeyId: string | null;
  /** Sensores (por GlobalId) que se ocultan, p. ej. por el filtro de categoría. */
  hiddenGuids: ReadonlySet<string>;
}
export interface TwinVisibleCount {
  visible: number;
  total: number;
}
export interface TwinEngineOptions {
  workerUrl: string;
  wasmPath: string;
  background: string;
}

/** Lo único que la UI conoce del visor: ni Three.js ni @thatopen salen de `createTwinEngine.ts`. */
export interface TwinEngine {
  load(bytes: Uint8Array, onProgress?: (fraction: number) => void): Promise<TwinModelInfo>;
  /** GlobalId que realmente existen como elemento en el modelo cargado. */
  resolveElements(guids: readonly string[]): Promise<ReadonlySet<string>>;
  setStatuses(entries: ReadonlyMap<string, TwinStyleKey>): Promise<void>;
  /** Devuelve cuántos elementos con geometría quedan visibles sobre el total del modelo. */
  setVisibility(visibility: TwinVisibility): Promise<TwinVisibleCount>;
  focus(guid: string | null, options: { pulse: boolean; animate: boolean }): Promise<void>;
  /** Coordenadas de cliente (viewport). Devuelve el GlobalId del sensor bajo el cursor o null. */
  pick(clientX: number, clientY: number): Promise<string | null>;
  onContextLost(listener: () => void): void;
  dispose(): void;
}

export type TwinEngineFactory = (container: HTMLElement, options: TwinEngineOptions) => Promise<TwinEngine>;
