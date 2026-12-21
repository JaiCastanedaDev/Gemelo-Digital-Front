import type { AlertResidente } from '@gd/api';
import type { ToastInput } from '../../ui/toast/ToastProvider';

/** `nameOf` antepone la torre al mensaje; sin él (conjunto sin torres) el mensaje queda igual. */
export function alertToast(alert: AlertResidente, nameOf?: (towerId: string | null | undefined) => string): ToastInput {
  const tone = alert.level === 'CRITICAL' ? 'CRITICAL' : 'WARNING';
  return {
    id: alert.alert_id,
    tone,
    title: tone === 'CRITICAL' ? 'Alerta crítica' : 'Advertencia',
    message: nameOf ? `${nameOf(alert.tower_id)} · ${alert.message}` : alert.message,
    href: `/alertas?alerta=${encodeURIComponent(alert.alert_id)}`,
    actionLabel: 'Ver alerta',
  };
}
