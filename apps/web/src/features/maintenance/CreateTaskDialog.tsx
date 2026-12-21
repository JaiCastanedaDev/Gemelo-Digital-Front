import { ApiError, type MaintenanceTask } from '@gd/api';
import { validateDescription } from '@gd/domain';
import { useCreateTask } from '@gd/query';
import { useEffect, useId, useRef, useState, type FormEvent } from 'react';
import { errorMessage } from '../../app/errorMessage';
import { Button } from '../../ui/Button';
import { Dialog } from '../../ui/Dialog';
import { useSelectedTower } from '../towers/TowerProvider';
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
  const { scope, towers } = useSelectedTower();
  // Valor del <select>: id de torre, o '' para "Conjunto / zonas comunes" (se envía como tower_id: null).
  // Mientras no se toque, sigue a la torre elegida (que puede resolverse tras montar el diálogo).
  const [chosenTower, setTowerId] = useState<string | null>(null);
  const towerId = chosenTower ?? (scope && scope !== 'common' ? scope : '');
  const towerFieldId = useId();
  const [description, setDescription] = useState(initialDescription);
  const [dueDate, setDueDate] = useState('');
  const [errors, setErrors] = useState<Errors>({});
  const descriptionRef = useRef<HTMLTextAreaElement>(null);
  const dueRef = useRef<HTMLInputElement>(null);
  const formId = useId();
  const descriptionId = useId();
  const descriptionErrorId = useId();
  const dueId = useId();
  const dueErrorId = useId();

  // Tras un error de validación (local o del servidor) el foco pasa al primer campo inválido: así se anuncia con su descripción.
  useEffect(() => {
    if (errors.description) descriptionRef.current?.focus();
    else if (errors.due_date) dueRef.current?.focus();
  }, [errors]);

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
      const task = await create.mutateAsync({ description: description.trim(), due_date: dueDate || null, tower_id: towerId || null });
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
            ref={descriptionRef}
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
        {towers.length > 0 && (
          <div className={styles.field}>
            <label htmlFor={towerFieldId}>Torre</label>
            <select id={towerFieldId} value={towerId} onChange={(e) => setTowerId(e.target.value)}>
              <option value="">Conjunto / zonas comunes</option>
              {towers.map((t) => (
                <option key={t.tower_id} value={t.tower_id}>
                  {t.name}
                </option>
              ))}
            </select>
          </div>
        )}
        <div className={styles.field}>
          <label htmlFor={dueId}>Fecha de vencimiento (opcional)</label>
          <input
            id={dueId}
            ref={dueRef}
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
