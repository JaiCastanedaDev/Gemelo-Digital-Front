import { useCallback, useEffect, useMemo, useRef, useState, type PointerEvent } from 'react';
import { useSearchParams } from 'react-router';
import type { TowerScope } from '@gd/api';
import { SensorDetailPanel } from '../sensors/SensorDetailPanel';
import { useSensorSelection } from '../sensors/useSensorSelection';
import { AlertsNotice } from '../sensors/StatusParts';
import { useSensorStatuses } from '../sensors/useSensorStatuses';
import { Button } from '../../ui/Button';
import type { TwinVisibleCount } from './engine/twinEngine';
import { locateSensors, type SensorRef } from './model/twinMapping';
import { styleKeyFor, type TwinStyleKey } from './model/statusStyle';
import { TwinFallback } from './TwinFallback';
import { TwinLegend } from './TwinLegend';
import { TwinSensorList, type TwinSensorItem } from './TwinSensorList';
import { TwinToolbar } from './TwinToolbar';
import { UnlocatedSensors } from './UnlocatedSensors';
import { readTwinView, withTwinView, type TwinCategory } from './model/twinView';
import { TwinViewport } from './TwinViewport';
import { useMediaQuery } from '../../ui/useMediaQuery';
import { useTwinScene } from './useTwinScene';
import { useTwinEnvironment } from './twinEnvironment';
import { useSelectedTower } from '../towers/TowerProvider';
import { TwinCommonView, TwinFloorView, TwinResidentView, TwinTowerPicker } from './TwinTowerViews';
import { useViewRole } from '../../app/layout/ViewRole';
import { TwinPageHeader } from './TwinPageHeader';
import styles from './Twin3D.module.css';

const CLICK_THRESHOLD_PX = 5;

/** Visor IFC de una torre (o del conjunto sin torres): el modelo y los sensores que se ubican en él. */
function TwinViewer({ modelKey, scope }: { modelKey: string; scope: TowerScope }) {
  const env = useTwinEnvironment();
  const supported = useMemo(() => env.webglSupported(), [env]);
  const wide = useMediaQuery('(min-width: 768px)');
  const containerRef = useRef<HTMLDivElement>(null);
  const { scene, retry } = useTwinScene(containerRef, supported && wide, modelKey);

  const reducedMotion = useMediaQuery('(prefers-reduced-motion: reduce)', false);
  const [params, setParams] = useSearchParams();
  const twinView = readTwinView(params);
  const selection = useSensorSelection();
  const sensorId = selection.view.sensorId;

  const { sensors, alertsState, statuses, now, retryAlerts } = useSensorStatuses(scope);
  const sensorRefs = useMemo<SensorRef[]>(
    () =>
      (sensors.data?.data ?? []).map((s) => ({
        sensor_id: s.sensor_id,
        name: s.name,
        zone: s.zone,
        category: s.category,
      })),
    [sensors.data],
  );
  const location = useMemo(
    () =>
      scene.phase === 'ready'
        ? locateSensors({
            mapping: scene.mapping,
            modelVersion: env.sourcesFor(modelKey).modelSource.version,
            sensors: sensorRefs,
            foundGuids: scene.foundGuids,
          })
        : null,
    [scene, env, modelKey, sensorRefs],
  );
  const storeyId =
    scene.phase === 'ready' && twinView.storeyId && scene.info.storeys.some((s) => s.id === twinView.storeyId)
      ? twinView.storeyId
      : null;
  const category = twinView.category ?? null;
  const hiddenGuids = useMemo(() => {
    if (!location || !category) return new Set<string>();
    const categoryById = new Map(sensorRefs.map((s) => [s.sensor_id, s.category] as const));
    return new Set(
      location.located.filter((l) => categoryById.get(l.sensorId) !== category).map((l) => l.guid),
    );
  }, [location, category, sensorRefs]);
  const hiddenKey = useMemo(() => [...hiddenGuids].sort().join(), [hiddenGuids]);
  const [visibleCount, setVisibleCount] = useState<TwinVisibleCount | null>(null);
  useEffect(() => {
    if (scene.phase !== 'ready') {
      setVisibleCount(null);
      return;
    }
    let cancelled = false;
    void scene.engine.setVisibility({ storeyId, hiddenGuids }).then((count) => {
      if (!cancelled && count) setVisibleCount(count);
    });
    return () => {
      cancelled = true;
    };
    // eslint-disable-next-line react-hooks/exhaustive-deps -- `hiddenGuids` cambia de identidad; `hiddenKey` es su contenido
  }, [scene, storeyId, hiddenKey]);

  const focusGuid = useMemo(
    () => (sensorId ? (location?.located.find((l) => l.sensorId === sensorId)?.guid ?? null) : null),
    [location, sensorId],
  );
  const reducedMotionRef = useRef(reducedMotion);
  reducedMotionRef.current = reducedMotion;
  const sensorsLoaded = sensors.data !== undefined;
  useEffect(() => {
    if (scene.phase !== 'ready') return;
    if (sensorId && !sensorsLoaded) return;
    const motion = !reducedMotionRef.current;
    void scene.engine.focus(focusGuid, { pulse: motion, animate: motion });
  }, [scene, sensorId, focusGuid, sensorsLoaded]);
  const unlocatedNotice =
    sensorId !== undefined && (location?.unlocated.some((u) => u.sensorId === sensorId) ?? false);

  const changeView = (patch: { storeyId?: string | null; category?: TwinCategory | null }) =>
    setParams(withTwinView(params, patch), { replace: true });

  const downRef = useRef<{ x: number; y: number } | null>(null);
  const onPointerDown = useCallback((event: PointerEvent<HTMLDivElement>) => {
    downRef.current = event.button === 0 ? { x: event.clientX, y: event.clientY } : null;
  }, []);
  const readyEngine = scene.phase === 'ready' ? scene.engine : null;
  const onPointerUp = useCallback(
    (event: PointerEvent<HTMLDivElement>) => {
      const down = downRef.current;
      downRef.current = null;
      if (!down || event.button !== 0 || !readyEngine || !location) return;
      if (Math.hypot(event.clientX - down.x, event.clientY - down.y) > CLICK_THRESHOLD_PX) return;
      void readyEngine.pick(event.clientX, event.clientY).then((guid) => {
        const hit = guid === null ? undefined : location.located.find((l) => l.guid === guid);
        if (hit) selection.select(hit.sensorId);
      });
    },
    [readyEngine, location, selection],
  );

  const listItems = useMemo<TwinSensorItem[]>(() => {
    const byId = new Map((sensors.data?.data ?? []).map((s) => [s.sensor_id, s] as const));
    return (location?.located ?? []).flatMap((l) => {
      const sensor = byId.get(l.sensorId);
      if (!sensor || (category && sensor.category !== category)) return [];
      return [
        {
          sensorId: sensor.sensor_id,
          name: sensor.name,
          zone: sensor.zone,
          lastSeenAt: sensor.last_seen_at,
          status: statuses.get(sensor.sensor_id),
        },
      ];
    });
  }, [location, sensors.data, category, statuses]);

  const entries = useMemo(
    () =>
      new Map((location?.located ?? []).map((l) => [l.guid, styleKeyFor(statuses.get(l.sensorId))] as const)),
    [location, statuses],
  );
  const entriesKey = useMemo(
    () => JSON.stringify([...entries].sort(([a], [b]) => a.localeCompare(b))),
    [entries],
  );
  const [counts, setCounts] = useState<Record<TwinStyleKey, number> | null>(null);
  useEffect(() => {
    if (scene.phase !== 'ready' || entries.size === 0) {
      setCounts(null);
      return;
    }
    let cancelled = false;
    void scene.engine.setStatuses(entries).then(() => {
      if (cancelled) return;
      const next: Record<TwinStyleKey, number> = {
        CRITICAL: 0,
        WARNING: 0,
        INFO: 0,
        OK: 0,
        OFFLINE: 0,
        UNKNOWN: 0,
      };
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
      <TwinPageHeader />
      {!wide ? (
        <TwinFallback
          title="Disponible en tablet o escritorio"
          detail="Abre esta sección desde una pantalla más grande."
        />
      ) : !supported ? (
        <TwinFallback title="El visor 3D no está disponible en este dispositivo" />
      ) : (
        <div className={styles.layout} data-detail={sensorId ? 'open' : undefined}>
          <div className={styles.main}>
            {scene.phase === 'error' && <TwinFallback title={scene.message} onRetry={retry} />}
            {scene.phase === 'ready' && (
              <TwinToolbar
                storeys={scene.info.storeys}
                storeyId={storeyId}
                onStorey={(id) => changeView({ storeyId: id })}
                category={category}
                onCategory={(next) => changeView({ category: next })}
              />
            )}
            {scene.phase === 'ready' && unlocatedNotice && (
              <p role="status" className={styles.notice}>
                Este sensor no tiene ubicación en el modelo 3D.
              </p>
            )}
            {scene.phase === 'ready' && scene.mappingFailed && (
              <p role="status" aria-label="Aviso del mapa de sensores" className={styles.notice}>
                No se pudo cargar el mapa de sensores; los sensores aparecen sin ubicación en el modelo.
              </p>
            )}
            <TwinViewport
              containerRef={containerRef}
              scene={scene}
              hidden={scene.phase === 'error'}
              onPointerDown={onPointerDown}
              onPointerUp={onPointerUp}
              extraData={{
                storey: storeyId ?? 'todos',
                'hidden-sensors': hiddenGuids.size,
                'focused-sensor': sensorId && focusGuid ? sensorId : undefined,
                'status-counts': counts ? JSON.stringify(counts) : undefined,
                'located-sensors': location?.located.length,
                'visible-items': visibleCount?.visible,
                'total-items': visibleCount?.total,
              }}
            />
            {scene.phase === 'ready' && (
              <>
                <TwinLegend showUnknown={alertsState !== 'ready'} />
                <AlertsNotice state={alertsState} onRetry={retryAlerts} />
              </>
            )}
            {scene.phase === 'ready' && sensors.isError && (
              <div role="alert" className={styles.notice}>
                <p>No pudimos cargar los sensores.</p>
                <Button variant="secondary" onClick={() => void sensors.refetch()}>
                  Reintentar
                </Button>
              </div>
            )}
            {scene.phase === 'ready' && !sensors.isError && sensors.data === undefined && (
              <p role="status" aria-label="Estado de la carga de sensores" className={styles.notice}>
                Cargando sensores…
              </p>
            )}
            {location && sensors.data !== undefined && (
              <>
                <TwinSensorList
                  items={listItems}
                  filtered={category !== null}
                  selectedId={sensorId ?? null}
                  now={now}
                  onSelect={selection.select}
                />
                <UnlocatedSensors
                  items={location.unlocated}
                  versionMismatch={location.versionMismatch}
                  onSelect={selection.select}
                />
              </>
            )}
          </div>
          {sensorId && (
            <SensorDetailPanel
              key={sensorId}
              sensorId={sensorId}
              range={selection.view.range}
              onRangeChange={selection.setRange}
              onClose={selection.close}
            />
          )}
        </div>
      )}
    </div>
  );
}

/** Qué ve el usuario según la selección: el visor IFC, el edificio por pisos, o las torres para elegir. */
export default function Twin3DPage() {
  const { role } = useViewRole();
  const env = useTwinEnvironment();
  const { scope, tower, towers, loaded } = useSelectedTower();

  if (!loaded) {
    return (
      <div className={styles.page}>
        <TwinPageHeader />
        <p role="status">Cargando las torres…</p>
      </div>
    );
  }
  if (role !== 'ADMIN') return <TwinResidentView />;
  // Sin torres, el conjunto tiene un único modelo (el de siempre).
  if (towers.length === 0) return <TwinViewer modelKey={env.defaultModelKey} scope={null} />;
  if (scope === null) return <TwinTowerPicker />;
  if (scope === 'common') return <TwinCommonView />;
  if (tower?.model_key) return <TwinViewer key={tower.tower_id} modelKey={tower.model_key} scope={scope} />;
  return tower ? <TwinFloorView tower={tower} /> : null;
}
