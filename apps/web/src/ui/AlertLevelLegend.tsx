import type { StatusLevel } from '@gd/domain';
import { StatusBadge } from './StatusBadge';
import styles from './AlertLevelLegend.module.css';

const LEGEND_LEVELS: StatusLevel[] = ['CRITICAL', 'WARNING', 'INFO', 'OK'];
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
          <StatusBadge level={level} />
          <span className={styles.description}>{LEVEL_DESCRIPTION[level]}</span>
        </li>
      ))}
    </ul>
  );
}
