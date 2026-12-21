import type { MaintenanceTask } from '@gd/api';
import { formatDateTime, formatDue, isOverdue } from '@gd/domain';
import { TriangleAlert } from 'lucide-react';
import { Button } from '../../ui/Button';
import { useSelectedTower } from '../towers/TowerProvider';
import styles from './Maintenance.module.css';

interface TaskListProps {
  tasks: MaintenanceTask[];
  now: Date;
  label: string;
  canAct: boolean;
  onComplete: (task: MaintenanceTask) => void;
  onViewEvidence: (task: MaintenanceTask) => void;
}

function whenText(task: MaintenanceTask): string {
  if (task.status === 'DONE') return `Completada el ${formatDateTime(task.completed_at)}`;
  return task.due_date ? `Vence el ${formatDue(task.due_date)}` : 'Sin fecha de vencimiento';
}

export function TaskList({ tasks, now, label, canAct, onComplete, onViewEvidence }: TaskListProps) {
  const { scope, towers, nameOf } = useSelectedTower();
  const showTower = scope === null && towers.length > 0;
  return (
    <ul className={styles.list} aria-label={label}>
      {tasks.map((task) => {
        const overdue = isOverdue(task, now);
        const open = task.status !== 'DONE';
        return (
          <li key={task.id} className={styles.task} data-overdue={overdue ? 'true' : undefined}>
            <time className={styles.taskWhen}>{whenText(task)}</time>
            <div className={styles.taskBody}>
              <p className={styles.description}>{task.description}</p>
              {showTower && (
                <p className={styles.meta}>
                  <span className={styles.towerTag}>{nameOf(task.tower_id)}</span>
                </p>
              )}
              {overdue && (
                <p className={styles.meta}>
                  <span className={styles.badge}>
                    <TriangleAlert aria-hidden="true" size={16} />
                    Vencida
                  </span>
                </p>
              )}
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
            </div>
          </li>
        );
      })}
    </ul>
  );
}
