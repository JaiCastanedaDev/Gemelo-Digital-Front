import type { StatusLevel } from '@gd/domain';
import { STATUS_META } from './statusMeta';
import styles from './AlertLevelLegend.module.css';

const LEGEND_LEVELS = ['CRITICAL', 'WARNING', 'INFO', 'OK'] as const satisfies readonly StatusLevel[];
const LEVEL_DESCRIPTION: Record<(typeof LEGEND_LEVELS)[number], string> = {
  CRITICAL: 'Intervención inmediata.',
  WARNING: 'Revisión técnica en 48–72 h.',
  INFO: 'Programar revisión.',
  OK: 'Todo en orden.',
};

export function AlertLevelLegend() {
  return (
    <ul className={styles.legend}>
      {LEGEND_LEVELS.map((level) => (
        <li key={level}>
          <span className={styles.dot} data-level={level} aria-hidden="true" />
          <span>
            <strong className={styles.label}>{STATUS_META[level].label}</strong>
            <small className={styles.description}>{LEVEL_DESCRIPTION[level]}</small>
          </span>
        </li>
      ))}
    </ul>
  );
}
