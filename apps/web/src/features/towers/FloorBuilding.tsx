import type { AlertResidente, Tower } from '@gd/api';
import { floorAction, floorLevels, levelLabel } from '@gd/domain';
import { useMemo, useState, type KeyboardEvent } from 'react';
import { FLOOR_DX, FLOOR_DY, FLOOR_H, FLOOR_W, FLOOR_X0, floorGeometry, floorShades } from './floorGeometry';
import styles from './FloorBuilding.module.css';

interface FloorBuildingProps {
  tower: Tower;
  /** Alertas del conjunto o de la torre: se usan las que traen `floor_id` de esta torre. */
  alerts: readonly AlertResidente[];
  /** Sensores de la torre sin piso asignado (solo lo ve quien puede listar sensores). */
  unplacedSensors?: number;
  size?: 'full' | 'mini';
  onSelectTower?: () => void;
}

/** Edificio por pisos del prototipo (`bld()`): cada piso toma el color de su peor alerta activa. */
export function FloorBuilding({ tower, alerts, unplacedSensors = 0, size = 'full', onSelectTower }: FloorBuildingProps) {
  const floors = useMemo(() => [...tower.floors].sort((a, b) => a.order - b.order), [tower.floors]);
  const levels = useMemo(() => floorLevels(floors, alerts), [floors, alerts]);
  const geometry = floorGeometry(floors.length);
  const [selectedId, setSelectedId] = useState<string | null>(null);
  const selected = floors.find((f) => f.floor_id === selectedId) ?? null;
  const mini = size === 'mini';

  if (floors.length === 0) return <p className={styles.note}>Esta torre aún no tiene pisos definidos.</p>;

  function onKeyDown(event: KeyboardEvent<SVGGElement>, floorId: string) {
    if (event.key !== 'Enter' && event.key !== ' ') return;
    event.preventDefault();
    setSelectedId(floorId);
  }

  const svg = (
    <svg
      className={styles.svg}
      viewBox={geometry.viewBox}
      role={mini ? undefined : 'group'}
      aria-label={mini ? undefined : `${tower.name} por pisos`}
      aria-hidden={mini ? true : undefined}
    >
      <ellipse cx="200" cy={geometry.base + 38} rx="160" ry="15" fill="var(--border)" opacity=".6" />
      {[...geometry.floors].reverse().map((position, reversed) => {
        const index = floors.length - 1 - reversed;
        const floor = floors[index];
        if (!floor) return null;
        const level = levels.get(floor.floor_id) ?? 'OK';
        const shades = floorShades(level);
        const y = position.y;
        const body = (
          <>
            <polygon points={`${FLOOR_X0},${y} ${FLOOR_X0 + FLOOR_W},${y} ${FLOOR_X0 + FLOOR_W},${y + FLOOR_H} ${FLOOR_X0},${y + FLOOR_H}`} fill={shades.front} />
            <polygon
              points={`${FLOOR_X0 + FLOOR_W},${y} ${FLOOR_X0 + FLOOR_W + FLOOR_DX},${y - FLOOR_DY} ${FLOOR_X0 + FLOOR_W + FLOOR_DX},${y - FLOOR_DY + FLOOR_H} ${FLOOR_X0 + FLOOR_W},${y + FLOOR_H}`}
              fill={shades.side}
            />
            <polygon
              points={`${FLOOR_X0},${y} ${FLOOR_X0 + FLOOR_DX},${y - FLOOR_DY} ${FLOOR_X0 + FLOOR_W + FLOOR_DX},${y - FLOOR_DY} ${FLOOR_X0 + FLOOR_W},${y}`}
              fill={shades.top}
            />
            {[0, 1, 2, 3].map((w) => (
              <rect key={w} x={FLOOR_X0 + 12 + w * 34} y={y + 8} width="20" height="14" rx="2" fill="rgba(255,255,255,.55)" />
            ))}
            {!mini && (
              <text x={FLOOR_X0 + FLOOR_W + FLOOR_DX + 8} y={y + FLOOR_H / 2 - FLOOR_DY + 4} fontSize="12" fill="var(--text-muted)">
                {floor.name}
              </text>
            )}
          </>
        );
        if (mini) return <g key={floor.floor_id}>{body}</g>;
        return (
          <g
            key={floor.floor_id}
            className={styles.floor}
            role="button"
            tabIndex={0}
            aria-label={`${floor.name}: ${levelLabel(level)}`}
            aria-pressed={selectedId === floor.floor_id}
            onClick={() => setSelectedId(floor.floor_id)}
            onKeyDown={(event) => onKeyDown(event, floor.floor_id)}
          >
            {body}
          </g>
        );
      })}
    </svg>
  );

  if (mini) {
    return (
      <button type="button" className={styles.mini} aria-label={`Ver ${tower.name}`} onClick={onSelectTower}>
        {svg}
        <span className={styles.miniName}>{tower.name}</span>
      </button>
    );
  }

  const selectedLevel = selected ? (levels.get(selected.floor_id) ?? 'OK') : 'OK';
  const messages = selected
    ? alerts.filter((a) => a.floor_id === selected.floor_id && !a.acknowledged && a.level !== 'INFO').map((a) => a.message)
    : [];

  return (
    <div className={styles.wrap}>
      {svg}
      <div className={styles.detail} data-testid="floor-detail" aria-live="polite">
        {selected ? (
          <>
            <b>
              {tower.name} · {selected.name}
            </b>{' '}
            <span className={styles.pill} data-level={selectedLevel}>
              {levelLabel(selectedLevel)}
            </span>
            <br />
            {messages.length > 0 ? messages.join(' ') : 'Sensores dentro de parámetros normales.'} {floorAction(selectedLevel)}
          </>
        ) : (
          'Toque un piso para ver su estado. El color indica el nivel de alerta.'
        )}
      </div>
      {unplacedSensors > 0 && (
        <p className={styles.note}>
          {unplacedSensors} {unplacedSensors === 1 ? 'sensor sin piso asignado' : 'sensores sin piso asignado'}
        </p>
      )}
    </div>
  );
}
