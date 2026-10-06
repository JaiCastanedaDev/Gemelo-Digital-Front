import type { UnlocatedReason, UnlocatedSensor } from './model/twinMapping';
import styles from './Twin3D.module.css';

const REASON_TEXT: Record<UnlocatedReason, string> = {
  'sin-mapa': 'Sin entrada en el mapa',
  'sin-elemento-asignado': 'Sin elemento asignado en el mapa',
  'sin-elemento': 'El elemento no existe en el modelo',
  version: 'El mapa es de otra versión del modelo',
};

export function UnlocatedSensors({
  items,
  versionMismatch,
  onSelect,
}: {
  items: UnlocatedSensor[];
  versionMismatch: boolean;
  onSelect: (sensorId: string) => void;
}) {
  return (
    <>
      {versionMismatch && (
        <p role="status" aria-label="Aviso de versión del mapa" className={styles.notice}>
          El mapa de sensores no corresponde a esta versión del modelo 3D.
        </p>
      )}
      {items.length > 0 && (
        <details className={styles.card}>
          <summary>Sin ubicación en el modelo ({items.length})</summary>
          <ul className={styles.unlocated}>
            {items.map((item) => (
              <li key={item.sensorId}>
                <button type="button" className={styles.sensorButton} onClick={() => onSelect(item.sensorId)}>
                  {item.name} · {item.zone}
                </button>
                <span className={styles.reason}>{REASON_TEXT[item.reason]}</span>
              </li>
            ))}
          </ul>
        </details>
      )}
    </>
  );
}
