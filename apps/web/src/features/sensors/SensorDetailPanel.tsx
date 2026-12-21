import { twinLink } from '../twin3d/twinLink';
import { useSelectedTower } from '../towers/TowerProvider';
import type { Sensor } from '@gd/api';
import { formatDateTime, formatNumber, formatRelative, type RangeKey } from '@gd/domain';

import { X } from 'lucide-react';
import { Fragment, useEffect, useMemo, useRef, type ReactNode } from 'react';
import { Link } from 'react-router';
import { errorMessage } from '../../app/errorMessage';
import { Button } from '../../ui/Button';
import { StatusBadge } from '../../ui/StatusBadge';
import { STATUS_META } from '../../ui/statusMeta';
import { categoryLabel } from '../alerts/alertCopy';
import { SensorSeriesPanel } from '../series/SensorSeriesPanel';
import { seriesLabel } from '../series/seriesCopy';
import styles from './Sensors.module.css';
import { AlertsNotice, SensorStatusBadge } from './StatusParts';
import { useSensorStatuses } from './useSensorStatuses';

interface SensorDetailPanelProps {
  sensorId: string;
  range: RangeKey;
  onRangeChange: (range: RangeKey) => void;
  onClose: () => void;
  renderExtra?: (sensor: Sensor) => ReactNode;
}

export function SensorDetailPanel({ sensorId, range, onRangeChange, onClose, renderExtra }: SensorDetailPanelProps) {
  const { towers } = useSelectedTower();
  const { sensors, alerts, alertsState, statuses, now, retryAlerts } = useSensorStatuses();
  const headingRef = useRef<HTMLHeadingElement>(null);
  const sensor = sensors.data?.data.find((s) => s.sensor_id === sensorId);
  const sensorAlerts = useMemo(
    () => (alerts.data?.data ?? []).filter((a) => a.sensor_id === sensorId),
    [alerts.data, sensorId],
  );
  const markers = useMemo(
    () =>
      sensorAlerts
        .filter((a) => a.level === 'CRITICAL' || a.level === 'WARNING')
        .map((a) => ({ t: Date.parse(a.timestamp), label: STATUS_META[a.level].label })),
    [sensorAlerts],
  );
  const status = statuses.get(sensorId);

  useEffect(() => {
    headingRef.current?.focus();
  }, [sensorId]);

  useEffect(() => {
    const onKeyDown = (event: KeyboardEvent) => {
      if (event.key !== 'Escape' || event.defaultPrevented) return;
      // Un diálogo modal abierto encima atiende su propio Escape.
      if (document.querySelector('[aria-modal="true"]')) return;
      onClose();
    };
    document.addEventListener('keydown', onKeyDown);
    return () => document.removeEventListener('keydown', onKeyDown);
  }, [onClose]);

  return (
    <aside className={styles.detail} aria-labelledby="sensor-detail-title">
      <div className={styles.detailHeader}>
        <h2 id="sensor-detail-title" ref={headingRef} tabIndex={-1}>
          Detalle del sensor
        </h2>
        <button type="button" className={styles.close} aria-label="Cerrar detalle del sensor" onClick={onClose}>
          <X aria-hidden="true" size={20} />
        </button>
      </div>

      {sensors.isPending ? (
        <p role="status">Cargando sensor…</p>
      ) : sensors.isError ? (
        <div role="alert">
          <p>{errorMessage(sensors.error)}</p>
          <Button variant="secondary" onClick={() => void sensors.refetch()}>
            Reintentar
          </Button>
        </div>
      ) : !sensor ? (
        <p>No encontramos este sensor.</p>
      ) : (
        <>
          <h3 className={styles.name}>{sensor.name}</h3>
          <SensorStatusBadge status={status} lastSeenAt={sensor.last_seen_at} now={now} />
          <dl className={styles.facts}>
            <dt>Zona</dt>
            <dd>{sensor.zone}</dd>
            <dt>Categoría</dt>
            <dd>{categoryLabel(sensor.category)}</dd>
            <dt>Batería</dt>
            <dd>{sensor.last_battery_pct === null ? '—' : `${formatNumber(sensor.last_battery_pct, 0)} %`}</dd>
            <dt>Firmware</dt>
            <dd>{sensor.firmware_version ?? '—'}</dd>
            <dt>Última lectura</dt>
            <dd>{formatDateTime(sensor.last_seen_at)}</dd>
            {Object.entries(sensor.last_values ?? {}).map(([key, value]) => (
              <Fragment key={key}>
                <dt>{seriesLabel(key)}</dt>
                <dd>
                  {formatNumber(value, 3)} {sensor.unit ?? ''}
                </dd>
              </Fragment>
            ))}
          </dl>

          <SensorSeriesPanel sensor={sensor} range={range} onRangeChange={onRangeChange} markers={markers} />

          {renderExtra?.(sensor)}

          <section aria-labelledby="sensor-alerts-title">
            <h3 id="sensor-alerts-title">Alertas de este sensor</h3>
            {alertsState !== 'ready' ? (
              <AlertsNotice state={alertsState} onRetry={retryAlerts} />
            ) : sensorAlerts.length === 0 ? (
              <p>Sin alertas registradas para este sensor.</p>
            ) : (
              <ul className={styles.alerts}>
                {sensorAlerts.map((alert) => (
                  <li key={alert.alert_id}>
                    <Link to={`/alertas?alerta=${encodeURIComponent(alert.alert_id)}`}>
                      <StatusBadge level={alert.level} />
                      {alert.message} · {formatRelative(alert.timestamp, now)}
                    </Link>
                  </li>
                ))}
              </ul>
            )}
          </section>

          <div className={styles.actions}>
            <Link to={twinLink(sensor.sensor_id, sensor.tower_id, towers.length > 0)}>Ver en 3D</Link>
          </div>
        </>
      )}
    </aside>
  );
}
