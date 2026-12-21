import type { AlertResidente } from '@gd/api';
import { Link } from 'react-router';
import styles from './Home.module.css';

const MAX_ITEMS = 5;
const LEVEL_LABEL = { CRITICAL: 'Crítico', WARNING: 'Advertencia', INFO: 'Informativo' } as const;

interface ActiveAlertsProps {
  alerts: readonly AlertResidente[];
  /** Con todo el conjunto a la vista se rotula de qué torre es cada alerta. */
  showTower: boolean;
  nameOf(towerId: string | null | undefined): string;
}

/** Alertas en tiempo real del Resumen (`alerts()` del prototipo): las más recientes de la selección. */
export function ActiveAlerts({ alerts, showTower, nameOf }: ActiveAlertsProps) {
  const shown = alerts.slice(0, MAX_ITEMS);
  return (
    <section className={styles.card} aria-labelledby="active-alerts-title">
      <h2 id="active-alerts-title">Alertas activas</h2>
      {shown.length === 0 ? (
        <p className={styles.note}>Sin alertas activas.</p>
      ) : (
        <ul className={styles.alertList}>
          {shown.map((alert) => (
            <li key={alert.alert_id} className={styles.alertItem}>
              <span className={styles.alertDot} data-level={alert.level} aria-hidden="true" />
              <div>
                <b>{alert.message}</b>
                <small>
                  {LEVEL_LABEL[alert.level]}
                  {showTower && (
                    <>
                      {' · '}
                      <span>{nameOf(alert.tower_id)}</span>
                    </>
                  )}
                </small>
              </div>
            </li>
          ))}
        </ul>
      )}
      {alerts.length > MAX_ITEMS && (
        <p className={styles.note}>
          y {alerts.length - MAX_ITEMS} más · <Link to="/alertas">Ver todas</Link>
        </p>
      )}
    </section>
  );
}
