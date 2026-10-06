import { ApiError, type MaintenanceTask } from '@gd/api';
import { validateDescription } from '@gd/domain';
import { useCreateTask } from '@gd/query';
import { useId, useState, type FormEvent } from 'react';
import { errorMessage } from '../../app/errorMessage';
import { Button } from '../../ui/Button';
import { Dialog } from '../../ui/Dialog';
import styles from './Maintenance.module.css';

interface Props {
  initialDescription: string;
  onClose: () => void;
  onCreated: (task: MaintenanceTask) => void;
}

interface Errors {
  description?: string;
  due_date?: string;
  form?: string;
}

export function CreateTaskDialog({ initialDescription, onClose, onCreated }: Props) {
  const create = useCreateTask();
  const [description, setDescription] = useState(initialDescription);
  const [dueDate, setDueDate] = useState('');
  const [errors, setErrors] = useState<Errors>({});
  const formId = useId();
  const descriptionId = useId();
  const descriptionErrorId = useId();
  const dueId = useId();
  const dueErrorId = useId();

  async function submit(event: FormEvent) {
    event.preventDefault();
    if (create.isPending) return;
    const issue = validateDescription(description);
    if (issue) {
      setErrors({ description: issue === 'corta' ? 'Escribe al menos 3 caracteres.' : 'Usa como máximo 500 caracteres.' });
      return;
    }
    setErrors({});
    try {
      const task = await create.mutateAsync({ description: description.trim(), due_date: dueDate || null });
      onCreated(task);
    } catch (error) {
      const fields = error instanceof ApiError ? error.fieldErrors : [];
      const next: Errors = {};
      for (const field of fields) {
        if (field.path === 'description' || field.path === 'due_date') next[field.path] = field.message;
      }
      if (Object.keys(next).length === 0) next.form = errorMessage(error);
      setErrors(next);
    }
  }

  return (
    <Dialog
      title="Nueva tarea de mantenimiento"
      busy={create.isPending}
      onClose={onClose}
      footer={
        <>
          <Button variant="secondary" onClick={onClose} disabled={create.isPending}>
            Cancelar
          </Button>
          <Button type="submit" form={formId} disabled={create.isPending}>
            {create.isPending ? 'Creando…' : 'Crear tarea'}
          </Button>
        </>
      }
    >
      <form id={formId} className={styles.form} onSubmit={(e) => void submit(e)} noValidate>
        <div className={styles.field}>
          <label htmlFor={descriptionId}>Descripción</label>
          <textarea
            id={descriptionId}
            rows={3}
            value={description}
            onChange={(e) => setDescription(e.target.value)}
            aria-invalid={errors.description ? 'true' : undefined}
            aria-describedby={errors.description ? descriptionErrorId : undefined}
          />
          {errors.description && (
            <p id={descriptionErrorId} className={styles.fieldError}>
              {errors.description}
            </p>
          )}
        </div>
        <div className={styles.field}>
          <label htmlFor={dueId}>Fecha de vencimiento (opcional)</label>
          <input
            id={dueId}
            type="date"
            value={dueDate}
            onChange={(e) => setDueDate(e.target.value)}
            aria-invalid={errors.due_date ? 'true' : undefined}
            aria-describedby={errors.due_date ? dueErrorId : undefined}
          />
          {errors.due_date && (
            <p id={dueErrorId} className={styles.fieldError}>
              {errors.due_date}
            </p>
          )}
        </div>
        {errors.form && (
          <p role="alert" className={styles.fieldError}>
            {errors.form}
          </p>
        )}
      </form>
    </Dialog>
  );
}
