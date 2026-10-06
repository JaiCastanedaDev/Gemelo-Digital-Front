import type { MaintenanceTask } from '@gd/api';
import { formatDate, formatDateTime, isOverdue } from '@gd/domain';
import { TriangleAlert } from 'lucide-react';
import { Button } from '../../ui/Button';
import styles from './Maintenance.module.css';

interface TaskListProps {
  tasks: MaintenanceTask[];
  now: Date;
  label: string;
  canAct: boolean;
  onComplete: (task: MaintenanceTask) => void;
  onViewEvidence: (task: MaintenanceTask) => void;
}

export function TaskList({ tasks, now, label, canAct, onComplete, onViewEvidence }: TaskListProps) {
  return (
    <ul className={styles.list} aria-label={label}>
      {tasks.map((task) => {
        const overdue = isOverdue(task, now);
        const open = task.status !== 'DONE';
        return (
          <li key={task.id} className={styles.task} data-overdue={overdue ? 'true' : undefined}>
            <p className={styles.description}>{task.description}</p>
            <p className={styles.meta}>
              {task.status === 'DONE' ? (
                <span>Completada el {formatDateTime(task.completed_at)}</span>
              ) : (
                <span>{task.due_date ? `Vence el ${formatDate(task.due_date)}` : 'Sin fecha de vencimiento'}</span>
              )}
              {overdue && (
                <span className={styles.badge}>
                  <TriangleAlert aria-hidden="true" size={16} />
                  Vencida
                </span>
              )}
            </p>
            <div className={styles.actions}>
              {open &&
                (canAct ? (
                  <Button aria-label={`Completar: ${task.description}`} onClick={() => onComplete(task)}>
                    Completar
                  </Button>
                ) : (
                  <span className={styles.note}>Disponible en tablet o escritorio</span>
                ))}
              {task.status === 'DONE' && task.evidence_url && (
                <Button variant="secondary" aria-label={`Ver evidencia: ${task.description}`} onClick={() => onViewEvidence(task)}>
                  Ver evidencia
                </Button>
              )}
            </div>
          </li>
        );
      })}
    </ul>
  );
}
