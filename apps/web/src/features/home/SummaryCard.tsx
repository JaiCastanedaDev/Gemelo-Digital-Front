import type { DashboardGeneral } from '@gd/api';
import { clampScore, healthBand, isStale } from '@gd/domain';
import { POLL_INTERVALS_MS } from '@gd/query';
import type { ReactNode } from 'react';
import { BAND_LABEL, BAND_TONE } from './healthCopy';
import styles from './Home.module.css';

const FG = { OK: 'ok', WARNING: 'warning', CRITICAL: 'critical', INFO: 'info', OFFLINE: 'offline' } as const;

interface SummaryCardProps {
  title: string;
  data: DashboardGeneral;
  now: Date;
  children?: ReactNode;
}

/** Tarjeta "Estado general · {torre}" del prototipo: anillo, puntaje, píldora de nivel y los indicadores. */
export function SummaryCard({ title, data, now, children }: SummaryCardProps) {
  const score = clampScore(data.health_score);
  const tone = BAND_TONE[healthBand(score)];
  const stale = isStale(data.generated_at, now, POLL_INTERVALS_MS.dashboardGeneral * 2);
  return (
    <section className={styles.card} aria-labelledby="summary-title">
      <h1 id="summary-title" className={styles.cardTitle}>
        {title}
      </h1>
      <div className={styles.scoreRow}>
        <svg className={styles.ring} viewBox="0 0 120 120" aria-hidden="true">
          <circle cx="60" cy="60" r="50" fill="none" stroke="var(--border)" strokeWidth="12" />
          <circle
            data-ring="value"
            cx="60"
            cy="60"
            r="50"
            fill="none"
            strokeWidth="12"
            strokeLinecap="round"
            stroke={`var(--status-${FG[tone]}-fg)`}
            strokeDasharray="314.16"
            strokeDashoffset={314.16 * (1 - score / 100)}
            transform="rotate(-90 60 60)"
          />
        </svg>
        <div>
          <p className={styles.score}>{score}</p>
          <p className={styles.scoreCaption}>Índice de salud de 0 a 100</p>
          <span className={styles.band} data-tone={tone}>
            {BAND_LABEL[healthBand(score)]}
          </span>
        </div>
      </div>
      {stale && <span className={styles.staleTag}>Dato desactualizado</span>}
      {children}
    </section>
  );
}
