import { useMemo, useRef } from 'react';
import { TwinFallback } from './TwinFallback';
import { TwinViewport } from './TwinViewport';
import { useMediaQuery } from './useMediaQuery';
import { useTwinScene } from './useTwinScene';
import { useTwinEnvironment } from './twinEnvironment';
import styles from './Twin3D.module.css';

export default function Twin3DPage() {
  const env = useTwinEnvironment();
  const supported = useMemo(() => env.webglSupported(), [env]);
  const wide = useMediaQuery('(min-width: 768px)');
  const containerRef = useRef<HTMLDivElement>(null);
  const { scene, retry } = useTwinScene(containerRef, supported && wide);

  return (
    <div className={styles.page}>
      <header>
        <h1>Gemelo 3D</h1>
        <p className={styles.intro}>Estado de los sensores sobre el modelo del conjunto.</p>
      </header>
      {!wide ? (
        <TwinFallback title="Disponible en tablet o escritorio" detail="Abre esta sección desde una pantalla más grande." />
      ) : !supported ? (
        <TwinFallback title="El visor 3D no está disponible en este dispositivo" />
      ) : (
        <>
          {scene.phase === 'error' && <TwinFallback title={scene.message} onRetry={retry} />}
          {scene.phase === 'ready' && scene.mappingFailed && (
            <p role="status" className={styles.notice}>
              No se pudo cargar el mapa de sensores; los sensores aparecen sin ubicación en el modelo.
            </p>
          )}
          <TwinViewport containerRef={containerRef} scene={scene} hidden={scene.phase === 'error'} />
        </>
      )}
    </div>
  );
}
