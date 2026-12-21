import type { Sensor, Tower } from '@gd/api';
import { useAlerts } from '@gd/query';
import { useMemo } from 'react';
import { useViewRole } from '../../app/layout/ViewRole';
import { SensorDetailPanel } from '../sensors/SensorDetailPanel';
import { useSensorSelection } from '../sensors/useSensorSelection';
import { useSensorStatuses } from '../sensors/useSensorStatuses';
import { FloorBuilding } from '../towers/FloorBuilding';
import { useSelectedTower } from '../towers/TowerProvider';
import { TwinPageHeader } from './TwinPageHeader';
import { TwinSensorList, type TwinSensorItem } from './TwinSensorList';
import styles from './Twin3D.module.css';

function useListItems(
  sensors: readonly Sensor[] | undefined,
  statuses: ReturnType<typeof useSensorStatuses>['statuses'],
) {
  return useMemo<TwinSensorItem[]>(
    () =>
      (sensors ?? []).map((s) => ({
        sensorId: s.sensor_id,
        name: s.name,
        zone: s.zone,
        lastSeenAt: s.last_seen_at,
        status: statuses.get(s.sensor_id),
      })),
    [sensors, statuses],
  );
}

/** Lista de sensores + panel de detalle: lo que acompaña a las vistas sin visor 3D. */
function SensorsWithDetail({ scope, title, emptyText }: { scope: string; title: string; emptyText: string }) {
  const selection = useSensorSelection();
  const { sensors, statuses, now } = useSensorStatuses(scope);
  const items = useListItems(sensors.data?.data, statuses);
  const sensorId = selection.view.sensorId;
  return (
    <>
      <TwinSensorList
        title={title}
        emptyText={emptyText}
        items={items}
        selectedId={sensorId ?? null}
        now={now}
        onSelect={selection.select}
      />
      {sensorId && (
        <SensorDetailPanel
          key={sensorId}
          sensorId={sensorId}
          range={selection.view.range}
          onRangeChange={selection.setRange}
          onClose={selection.close}
        />
      )}
    </>
  );
}

/** Torre sin modelo IFC: el edificio por pisos del prototipo con la lista de sus sensores. */
export function TwinFloorView({ tower }: { tower: Tower }) {
  const { sensors, alerts } = useSensorStatuses(tower.tower_id);
  const unplaced = (sensors.data?.data ?? []).filter((s) => !s.floor_id).length;
  return (
    <div className={styles.page}>
      <TwinPageHeader />
      <FloorBuilding tower={tower} alerts={alerts.data?.data ?? []} unplacedSensors={unplaced} />
      <SensorsWithDetail
        scope={tower.tower_id}
        title="Sensores de la torre"
        emptyText="Esta torre no tiene sensores."
      />
    </div>
  );
}

/** Zonas comunes: no pertenecen a ninguna torre, así que solo hay lista de sensores. */
export function TwinCommonView() {
  return (
    <div className={styles.page}>
      <TwinPageHeader />
      <SensorsWithDetail
        scope="common"
        title="Sensores de zonas comunes"
        emptyText="No hay sensores en zonas comunes."
      />
    </div>
  );
}

/** Todo el conjunto: no hay un único modelo, se elige una torre. */
export function TwinTowerPicker() {
  const { towers, select } = useSelectedTower();
  const { alerts } = useSensorStatuses(null);
  return (
    <div className={styles.page}>
      <TwinPageHeader />
      <section className={styles.card}>
        <h2 className={styles.cardTitle}>Elige una torre</h2>
        <p className={styles.help}>Cada torre tiene su propio gemelo.</p>
        <div className={styles.towerGrid}>
          {towers.map((t) => (
            <FloorBuilding
              key={t.tower_id}
              tower={t}
              alerts={alerts.data?.data ?? []}
              size="mini"
              onSelectTower={() => select(t.tower_id)}
            />
          ))}
        </div>
      </section>
    </div>
  );
}

/** Residente: el edificio por pisos sin sensores ni modelo IFC (solo el estado por piso, como en el prototipo). */
export function TwinResidentView() {
  const { role } = useViewRole();
  const { scope, tower, towers, select } = useSelectedTower();
  const alerts = useAlerts(role, { acknowledged: false }, scope);
  const list = alerts.data?.data ?? [];
  return (
    <div className={styles.page}>
      <TwinPageHeader />
      {scope === 'common' && <p className={styles.help}>Las zonas comunes no tienen edificio por pisos.</p>}
      {tower && <FloorBuilding tower={tower} alerts={list} />}
      {scope === null && (
        <section className={styles.card}>
          <h2 className={styles.cardTitle}>Elige una torre</h2>
          <div className={styles.towerGrid}>
            {towers.map((t) => (
              <FloorBuilding key={t.tower_id} tower={t} alerts={list} size="mini" onSelectTower={() => select(t.tower_id)} />
            ))}
          </div>
        </section>
      )}
    </div>
  );
}
