import type { SensorStatus } from '@gd/domain';
import { SensorStatusBadge } from '../sensors/StatusParts';
import styles from './Twin3D.module.css';

export interface TwinSensorItem {
  sensorId: string;
  name: string;
  zone: string;
  lastSeenAt: string | null;
  status: SensorStatus | undefined;
}

export function TwinSensorList({
  items,
  selectedId,
  now,
  onSelect,
}: {
  items: TwinSensorItem[];
  selectedId: string | null;
  now: Date;
  onSelect: (sensorId: string) => void;
}) {
  return (
    <section className={styles.card}>
      <h2 className={styles.cardTitle}>Sensores en el modelo</h2>
      <p className={styles.help}>Equivalente por teclado del modelo 3D: elige un sensor para ver su detalle.</p>
      <ul className={styles.sensorList} aria-label="Sensores en el modelo">
        {items.map((item) => (
          <li key={item.sensorId}>
            <button
              type="button"
              className={styles.sensorButton}
              aria-current={selectedId === item.sensorId ? 'true' : undefined}
              onClick={() => onSelect(item.sensorId)}
            >
              <span>
                {item.name} · {item.zone}
              </span>
              <SensorStatusBadge status={item.status} lastSeenAt={item.lastSeenAt} now={now} />
            </button>
          </li>
        ))}
      </ul>
    </section>
  );
}
