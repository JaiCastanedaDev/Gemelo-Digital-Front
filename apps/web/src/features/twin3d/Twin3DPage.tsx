import { useEffect, useMemo, useRef, useState } from 'react';
import { AlertsNotice } from '../sensors/StatusParts';
import { useSensorStatuses } from '../sensors/useSensorStatuses';
import { locateSensors, type SensorRef } from './model/twinMapping';
import { styleKeyFor, type TwinStyleKey } from './model/statusStyle';
import { TwinFallback } from './TwinFallback';
import { TwinLegend } from './TwinLegend';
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

  const { sensors, alertsState, statuses, retryAlerts } = useSensorStatuses();
  const sensorRefs = useMemo<SensorRef[]>(
    () => (sensors.data?.data ?? []).map((s) => ({ sensor_id: s.sensor_id, name: s.name, zone: s.zone, category: s.category })),
    [sensors.data],
  );
  const location = useMemo(
    () =>
      scene.phase === 'ready'
        ? locateSensors({ mapping: scene.mapping, modelVersion: env.modelSource.version, sensors: sensorRefs, foundGuids: scene.foundGuids })
        : null,
    [scene, env, sensorRefs],
  );
  const entries = useMemo(
    () => new Map((location?.located ?? []).map((l) => [l.guid, styleKeyFor(statuses.get(l.sensorId))] as const)),
    [location, statuses],
  );
  const entriesKey = useMemo(() => JSON.stringify([...entries].sort(([a], [b]) => a.localeCompare(b))), [entries]);
  const [counts, setCounts] = useState<Record<TwinStyleKey, number> | null>(null);
  useEffect(() => {
    if (scene.phase !== 'ready' || entries.size === 0) {
      setCounts(null);
      return;
    }
    let cancelled = false;
    void scene.engine.setStatuses(entries).then(() => {
      if (cancelled) return;
      const next: Record<TwinStyleKey, number> = { CRITICAL: 0, WARNING: 0, INFO: 0, OK: 0, OFFLINE: 0, UNKNOWN: 0 };
      for (const key of entries.values()) next[key] += 1;
      setCounts(next);
    });
    return () => {
      cancelled = true;
    };
    // eslint-disable-next-line react-hooks/exhaustive-deps -- `entries` cambia de identidad en cada tick; `entriesKey` es su contenido
  }, [scene, entriesKey]);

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
            <p role="status" aria-label="Aviso del mapa de sensores" className={styles.notice}>
              No se pudo cargar el mapa de sensores; los sensores aparecen sin ubicación en el modelo.
            </p>
          )}
          <TwinViewport
            containerRef={containerRef}
            scene={scene}
            hidden={scene.phase === 'error'}
            extraData={{
              'status-counts': counts ? JSON.stringify(counts) : undefined,
              'located-sensors': location?.located.length,
            }}
          />
          {scene.phase === 'ready' && (
            <>
              <TwinLegend showUnknown={alertsState !== 'ready'} />
              <AlertsNotice state={alertsState} onRetry={retryAlerts} />
            </>
          )}
        </>
      )}
    </div>
  );
}
