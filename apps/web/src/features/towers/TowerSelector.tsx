import { useDashboardGeneral } from '@gd/query';
import { levelLabel, type FloorLevel } from '@gd/domain';
import { useSelectedTower } from './TowerProvider';
import styles from './Towers.module.css';

interface CardProps {
  name: string;
  score: number | null;
  level: FloorLevel | null;
  pressed: boolean;
  onSelect(): void;
}

function TowerCard({ name, score, level, pressed, onSelect }: CardProps) {
  return (
    <button type="button" className={styles.card} aria-pressed={pressed} onClick={onSelect}>
      <b className={styles.cardName}>{name}</b>
      <span className={styles.cardMeta}>
        <i className={styles.dot} data-level={level ?? 'NONE'} aria-hidden="true" />
        {score === null || level === null ? '—' : `${score} · ${levelLabel(level)}`}
      </span>
    </button>
  );
}

/** Selector de torre del prototipo (`.towers`/`.tw`): Conjunto, cada torre y, si existen, las zonas comunes. */
export function TowerSelector() {
  const { scope, towers, common, loaded, select } = useSelectedTower();
  const general = useDashboardGeneral(null);
  if (!loaded || towers.length === 0) return null;

  const summary = general.data?.alerts_summary;
  const conjuntoLevel: FloorLevel | null = summary ? (summary.CRITICAL > 0 ? 'CRITICAL' : summary.WARNING > 0 ? 'WARNING' : 'OK') : null;

  return (
    <div className={styles.towers} role="group" aria-label="Torres del conjunto">
      <TowerCard
        name="Conjunto"
        score={general.data?.health_score ?? null}
        level={conjuntoLevel}
        pressed={scope === null}
        onSelect={() => select(null)}
      />
      {towers.map((t) => (
        <TowerCard
          key={t.tower_id}
          name={t.name}
          score={t.health_score}
          level={t.level}
          pressed={scope === t.tower_id}
          onSelect={() => select(t.tower_id)}
        />
      ))}
      {common && (
        <TowerCard
          name="Zonas comunes"
          score={common.health_score}
          level={common.level}
          pressed={scope === 'common'}
          onSelect={() => select('common')}
        />
      )}
    </div>
  );
}
