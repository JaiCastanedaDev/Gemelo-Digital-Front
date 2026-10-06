import { Link } from 'react-router';
import { Button } from '../../ui/Button';
import styles from './Twin3D.module.css';

export function TwinFallback({ title, detail, onRetry }: { title: string; detail?: string; onRetry?: () => void }) {
  return (
    <div className={styles.fallback} role={onRetry ? 'alert' : undefined}>
      <p className={styles.fallbackTitle}>{title}</p>
      {detail && <p>{detail}</p>}
      <div className={styles.fallbackActions}>
        {onRetry && (
          <Button variant="secondary" onClick={onRetry}>
            Reintentar
          </Button>
        )}
        <Link to="/sensores">Ver la tabla de sensores</Link>
      </div>
    </div>
  );
}
