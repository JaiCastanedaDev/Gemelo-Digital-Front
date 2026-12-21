import type { AlertResidente } from '@gd/api';
import { useAckAlert } from '@gd/query';
import { Link } from 'react-router';
import { Button } from '../../ui/Button';
import { formatRelative } from '@gd/domain';
import { useNow } from '../../ui/useNow';
import styles from './Home.module.css';

const MAX_ITEMS = 5;

interface LiveAlertsProps {
  alerts: readonly AlertResidente[];
  showTower: boolean;
  /** Solo con rol efectivo ADMIN: "Atender ahora" (crítica) / "Marcar atendida" (advertencia). */
  canAct: boolean;
  nameOf(towerId: string | null | undefined): string;
}

/** "Alertas en tiempo real" del Resumen con las acciones del prototipo. */
export function LiveAlerts({ alerts, showTower, canAct, nameOf }: LiveAlertsProps) {
  const ack = useAckAlert();
  const now = useNow();
  const shown = alerts.slice(0, MAX_ITEMS);
  return (
    <section className={styles.card} aria-labelledby="live-alerts-title">
      <h2 id="live-alerts-title">Alertas en tiempo real</h2>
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
                  {showTower && `${nameOf(alert.tower_id)} · `}
                  {formatRelative(alert.timestamp, now)}
                </small>
                {canAct && alert.level !== 'INFO' && (
                  <Button
                    variant={alert.level === 'CRITICAL' ? 'primary' : 'secondary'}
                    className={styles.alertAction}
                    data-level={alert.level}
                    disabled={ack.isPending}
                    aria-label={`${alert.level === 'CRITICAL' ? 'Atender ahora' : 'Marcar atendida'}: ${alert.message}`}
                    onClick={() => ack.mutate(alert.alert_id)}
                  >
                    {alert.level === 'CRITICAL' ? 'Atender ahora' : 'Marcar atendida'}
                  </Button>
                )}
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
