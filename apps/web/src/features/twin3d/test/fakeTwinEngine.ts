import type { TwinStyleKey } from '../model/statusStyle';
import type { TwinEngine, TwinModelInfo, TwinVisibility, TwinVisibleCount } from '../engine/twinEngine';

export interface FakeEngineOptions {
  storeys?: TwinModelInfo['storeys'];
  /** Si se define, solo estos GlobalId "existen" en el modelo. */
  foundGuids?: ReadonlySet<string>;
  pickResult?: string | null;
  failLoad?: boolean;
  /** Total de elementos con geometría del modelo falso (por defecto 100). */
  totalItems?: number;
}
export interface FakeTwinEngine extends TwinEngine {
  calls: Array<{ method: string; args: unknown[] }>;
  disposed: boolean;
  loseContext(): void;
  last<T>(method: string): T | undefined;
}

export function createFakeTwinEngine(options: FakeEngineOptions = {}): FakeTwinEngine {
  const calls: FakeTwinEngine['calls'] = [];
  let contextLost: (() => void) | null = null;
  const record = (method: string, ...args: unknown[]) => calls.push({ method, args });
  const engine: FakeTwinEngine = {
    calls,
    disposed: false,
    loseContext: () => contextLost?.(),
    last: <T>(method: string) => calls.filter((c) => c.method === method).at(-1)?.args[0] as T | undefined,
    async load(bytes, onProgress) {
      record('load', bytes.byteLength);
      onProgress?.(1);
      if (options.failLoad) throw new Error('IFC inválido');
      return {
        storeys: options.storeys ?? [
          { id: 'sotano', name: 'Sótano' },
          { id: 'piso-1', name: 'Piso 1' },
          { id: 'cubierta', name: 'Cubierta' },
        ],
      };
    },
    async resolveElements(guids) {
      record('resolveElements', guids);
      return options.foundGuids ?? new Set(guids);
    },
    async setStatuses(entries: ReadonlyMap<string, TwinStyleKey>) {
      record('setStatuses', new Map(entries));
    },
    async setVisibility(visibility: TwinVisibility): Promise<TwinVisibleCount> {
      record('setVisibility', visibility);
      const total = options.totalItems ?? 100;
      // piso aislado: un tercio del modelo; cada sensor oculto resta uno
      const base = visibility.storeyId === null ? total : Math.floor(total / 3);
      return { visible: Math.max(0, base - visibility.hiddenGuids.size), total };
    },
    async focus(guid, focusOptions) {
      record('focus', guid, focusOptions);
    },
    async pick(x, y) {
      record('pick', x, y);
      return options.pickResult ?? null;
    },
    onContextLost(listener) {
      contextLost = listener;
    },
    dispose() {
      engine.disposed = true;
      record('dispose');
    },
  };
  return engine;
}
