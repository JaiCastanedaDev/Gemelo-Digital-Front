import type { PointerEvent, RefObject } from 'react';
import type { TwinSceneState } from './useTwinScene';
import styles from './Twin3D.module.css';

const STEP_LABEL = { descarga: 'Descargando el modelo 3D', procesamiento: 'Preparando el modelo 3D' } as const;

export function TwinViewport({
  containerRef,
  scene,
  hidden = false,
  extraData,
  onPointerDown,
  onPointerUp,
}: {
  containerRef: RefObject<HTMLDivElement | null>;
  scene: TwinSceneState;
  /** Oculto (no desmontado) cuando hay un error: el contenedor debe seguir en el DOM para poder reintentar. */
  hidden?: boolean;
  extraData?: Record<string, string | number | undefined>;
  onPointerDown?: (event: PointerEvent<HTMLDivElement>) => void;
  onPointerUp?: (event: PointerEvent<HTMLDivElement>) => void;
}) {
  const dataAttributes = Object.fromEntries(Object.entries(extraData ?? {}).map(([key, value]) => [`data-${key}`, value]));
  return (
    <div className={styles.viewport} hidden={hidden}>
      <div
        className={styles.scene}
        role="img"
        aria-label="Modelo 3D de las zonas comunes. Arrastra para girar y usa la rueda para acercar; la lista de sensores es el equivalente por teclado."
        aria-busy={scene.phase === 'loading'}
        data-twin-state={scene.phase}
        onPointerDown={onPointerDown}
        onPointerUp={onPointerUp}
        {...dataAttributes}
      >
        <div ref={containerRef} className={styles.canvasHost} />
      </div>
      {/* hermano del role="img": los hijos de img son presentacionales y no se anunciarían */}
      {scene.phase === 'loading' && (
        <div className={styles.overlay} role="status">
          <p>{STEP_LABEL[scene.step]}…</p>
          {scene.progress === null ? (
            <progress className={styles.progress} aria-label={STEP_LABEL[scene.step]} />
          ) : (
            <progress className={styles.progress} max={1} value={scene.progress} aria-label={STEP_LABEL[scene.step]} />
          )}
        </div>
      )}
    </div>
  );
}
