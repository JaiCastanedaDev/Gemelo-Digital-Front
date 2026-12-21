import type { AlertResidente, Sensor, Tower } from '@gd/api';
import { FloorBuilding } from '../towers/FloorBuilding';
import { useSelectedTower } from '../towers/TowerProvider';
import styles from './Home.module.css';

interface HomeBuildingProps {
  alerts: readonly AlertResidente[];
  /** Solo el ADMIN puede listar sensores. */
  sensors: readonly Sensor[] | undefined;
  isAdmin: boolean;
}

/** Columna derecha del Resumen: las torres del conjunto, el edificio de la elegida o las zonas comunes. */
export function HomeBuilding({ alerts, sensors, isAdmin }: HomeBuildingProps) {
  const { scope, tower, towers, select } = useSelectedTower();
  if (towers.length === 0) return null;

  if (scope === null) {
    return (
      <section className={styles.card} aria-labelledby="home-towers-title">
        <h2 id="home-towers-title">Torres del conjunto</h2>
        <div className={styles.miniGrid}>
          {towers.map((t: Tower) => (
            <FloorBuilding
              key={t.tower_id}
              tower={t}
              alerts={alerts}
              size="mini"
              onSelectTower={() => select(t.tower_id)}
            />
          ))}
        </div>
      </section>
    );
  }

  if (scope === 'common') {
    const zones = [...new Set((sensors ?? []).map((s) => s.zone))].sort();
    return (
      <section className={styles.card} aria-labelledby="home-common-title">
        <h2 id="home-common-title">Zonas comunes</h2>
        <p className={styles.note}>Zonas comunes del conjunto</p>
        {isAdmin && zones.length > 0 && (
          <ul className={styles.zoneList}>
            {zones.map((zone) => (
              <li key={zone}>{zone}</li>
            ))}
          </ul>
        )}
      </section>
    );
  }

  if (!tower) return null;
  const unplaced = isAdmin ? (sensors ?? []).filter((s) => !s.floor_id).length : 0;
  return (
    <section className={styles.card} aria-labelledby="home-building-title">
      <h2 id="home-building-title">Gemelo por pisos · {tower.name}</h2>
      <FloorBuilding tower={tower} alerts={alerts} unplacedSensors={unplaced} />
    </section>
  );
}
