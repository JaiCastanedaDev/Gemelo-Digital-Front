import { useId } from 'react';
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
  filtered = false,
  selectedId,
  now,
  onSelect,
  title = 'Sensores en el modelo',
  emptyText = 'Ningún sensor tiene ubicación en el modelo.',
}: {
  title?: string;
  emptyText?: string;
  items: TwinSensorItem[];
  /** Hay un filtro de categoría activo (solo cambia el texto de la lista vacía). */
  filtered?: boolean;
  selectedId: string | null;
  now: Date;
  onSelect: (sensorId: string) => void;
}) {
  const titleId = useId();
  return (
    <section className={styles.card}>
      <h2 id={titleId} className={styles.cardTitle}>
        {title}
      </h2>
      <p className={styles.help}>
        Equivalente por teclado del modelo 3D: elige un sensor para ver su detalle.
      </p>
      {items.length === 0 ? (
        <p>{filtered ? 'Sin sensores en esta categoría.' : emptyText}</p>
      ) : (
        <ul className={styles.sensorList} aria-labelledby={titleId}>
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
      )}
    </section>
  );
}
