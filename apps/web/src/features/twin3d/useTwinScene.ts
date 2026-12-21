import { useEffect, useState, type RefObject } from 'react';
import type { TwinEngine, TwinModelInfo } from './engine/twinEngine';
import { TwinLoadError, type TwinErrorKind } from './model/twinErrors';
import type { TwinMapping } from './model/twinMapping';
import { useTwinEnvironment } from './twinEnvironment';

export type TwinSceneState =
  | { phase: 'loading'; step: 'descarga' | 'procesamiento'; progress: number | null }
  | {
      phase: 'ready';
      engine: TwinEngine;
      info: TwinModelInfo;
      mapping: TwinMapping | null;
      mappingFailed: boolean;
      foundGuids: ReadonlySet<string>;
    }
  | { phase: 'error'; kind: TwinErrorKind; message: string };

const LOADING: TwinSceneState = { phase: 'loading', step: 'descarga', progress: null };

/** `modelKey` null = sin modelo que cargar (la torre no tiene IFC): no se descarga nada. */
export function useTwinScene(containerRef: RefObject<HTMLDivElement | null>, enabled: boolean, modelKey: string | null) {
  const env = useTwinEnvironment();
  const [attempt, setAttempt] = useState(0);
  const [scene, setScene] = useState<TwinSceneState>(LOADING);

  useEffect(() => {
    const container = containerRef.current;
    if (!enabled || !container || modelKey === null) return;
    const { modelSource, mappingSource } = env.sourcesFor(modelKey);
    let disposed = false;
    let engine: TwinEngine | null = null;
    const controller = new AbortController();
    setScene(LOADING);

    const run = async () => {
      try {
        const [bytes, mappingResult] = await Promise.all([
          modelSource.load({
            signal: controller.signal,
            onProgress: (progress) => {
              if (!disposed) setScene({ phase: 'loading', step: 'descarga', progress });
            },
          }),
          mappingSource.load(controller.signal).then(
            (mapping) => ({ mapping, failed: false }),
            (error: unknown) => {
              if (controller.signal.aborted) throw error;
              return { mapping: null, failed: true };
            },
          ),
        ]);
        if (disposed) return;

        let created: TwinEngine;
        try {
          created = await env.engineFactory(container, env.engineOptions());
        } catch (error) {
          throw new TwinLoadError('webgl', 'No se pudo iniciar el visor 3D.', { cause: error });
        }
        if (disposed) {
          created.dispose();
          return;
        }
        engine = created;
        created.onContextLost(() => {
          if (disposed) return;
          created.dispose(); // contexto perdido: se libera ya, sin esperar a Reintentar
          engine = null;
          setScene({ phase: 'error', kind: 'webgl', message: 'Se perdió el contexto gráfico del visor 3D.' });
        });

        setScene({ phase: 'loading', step: 'procesamiento', progress: 0 });
        let info: TwinModelInfo;
        try {
          info = await created.load(bytes, (progress) => {
            if (!disposed) setScene({ phase: 'loading', step: 'procesamiento', progress });
          });
        } catch (error) {
          throw new TwinLoadError('modelo', 'El archivo del modelo 3D no se pudo procesar.', { cause: error });
        }
        if (disposed) return;

        const guids = (mappingResult.mapping?.mappings ?? []).flatMap((m) => (m.ifc_global_id ? [m.ifc_global_id] : []));
        const foundGuids = await created.resolveElements(guids);
        if (disposed) return;
        setScene({
          phase: 'ready',
          engine: created,
          info,
          mapping: mappingResult.mapping,
          mappingFailed: mappingResult.failed,
          foundGuids,
        });
      } catch (error) {
        if (disposed || controller.signal.aborted) return;
        engine?.dispose();
        engine = null;
        setScene({
          phase: 'error',
          kind: error instanceof TwinLoadError ? error.kind : 'modelo',
          message: error instanceof TwinLoadError ? error.message : 'No se pudo cargar el modelo 3D.',
        });
      }
    };
    void run();

    return () => {
      disposed = true;
      controller.abort();
      engine?.dispose();
      engine = null;
      setScene(LOADING); // nadie puede ver un motor ya liberado
    };
  }, [attempt, enabled, env, containerRef, modelKey]);

  return { scene, retry: () => setAttempt((n) => n + 1) };
}
