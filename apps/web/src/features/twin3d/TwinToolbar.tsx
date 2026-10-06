import { CATEGORY_OPTIONS } from '../alerts/alertCopy';
import type { TwinStoreyInfo } from './engine/twinEngine';
import type { TwinCategory } from './model/twinView';
import styles from './Twin3D.module.css';

interface TwinToolbarProps {
  storeys: TwinStoreyInfo[];
  storeyId: string | null;
  onStorey: (id: string | null) => void;
  category: TwinCategory | null;
  onCategory: (category: TwinCategory | null) => void;
}

export function TwinToolbar({ storeys, storeyId, onStorey, category, onCategory }: TwinToolbarProps) {
  return (
    <div className={styles.toolbar}>
      <div role="group" aria-label="Piso" className={styles.storeys}>
        <button type="button" className={styles.toggle} aria-pressed={storeyId === null} onClick={() => onStorey(null)}>
          Todos los pisos
        </button>
        {storeys.map((storey) => (
          <button
            key={storey.id}
            type="button"
            className={styles.toggle}
            aria-pressed={storeyId === storey.id}
            onClick={() => onStorey(storey.id)}
          >
            {storey.name}
          </button>
        ))}
      </div>
      <label className={styles.field}>
        Categoría
        <select value={category ?? ''} onChange={(event) => onCategory((event.target.value || null) as TwinCategory | null)}>
          {CATEGORY_OPTIONS.map((option) => (
            <option key={option.value} value={option.value}>
              {option.label}
            </option>
          ))}
        </select>
      </label>
    </div>
  );
}
