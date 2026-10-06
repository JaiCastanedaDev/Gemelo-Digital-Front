import type { StatusLevel } from '@gd/domain';
import { STATUS_META } from '../../ui/statusMeta';
import { TWIN_STYLE, UNKNOWN_LABEL, type TwinStyleKey } from './model/statusStyle';
import styles from './Twin3D.module.css';

const LEVELS: readonly StatusLevel[] = ['CRITICAL', 'WARNING', 'INFO', 'OK', 'OFFLINE'];

export function TwinLegend({ showUnknown }: { showUnknown: boolean }) {
  const rows: Array<{ key: TwinStyleKey; label: string; Icon?: (typeof STATUS_META)[StatusLevel]['Icon'] }> = [
    ...LEVELS.map((level) => ({
      key: level as TwinStyleKey,
      label: level === 'OFFLINE' ? 'Sin datos (gris semitransparente)' : STATUS_META[level].label,
      Icon: STATUS_META[level].Icon,
    })),
    ...(showUnknown ? [{ key: 'UNKNOWN' as TwinStyleKey, label: UNKNOWN_LABEL }] : []),
  ];
  return (
    <ul className={styles.legend} aria-label="Leyenda">
      {rows.map(({ key, label, Icon }) => (
        <li key={key}>
          <span
            className={styles.swatch}
            style={{ backgroundColor: TWIN_STYLE[key].color, opacity: TWIN_STYLE[key].opacity }}
            aria-hidden="true"
          />
          {Icon && <Icon aria-hidden="true" size={16} />}
          {label}
        </li>
      ))}
    </ul>
  );
}
