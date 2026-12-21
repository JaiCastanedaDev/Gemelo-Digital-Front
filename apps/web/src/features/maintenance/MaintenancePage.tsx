import type { MaintenanceTask } from '@gd/api';
import { sortTasks } from '@gd/domain';
import { useMaintenance } from '@gd/query';
import { useEffect, useId, useMemo, useRef, useState, type KeyboardEvent } from 'react';
import { Link, useSearchParams } from 'react-router';
import { Button } from '../../ui/Button';
import { DataState } from '../../ui/DataState';
import { useMediaQuery } from '../../ui/useMediaQuery';
import { useNow } from '../../ui/useNow';
import { CompleteTaskDialog } from './CompleteTaskDialog';
import { CreateTaskDialog } from './CreateTaskDialog';
import { EvidenceDialog } from './EvidenceDialog';
import styles from './Maintenance.module.css';
import { TAB_LABEL, TAB_STATUS, TASK_TABS, readMaintenanceView, withMaintenanceView, type TaskTab } from './maintenanceView';
import { TaskList } from './TaskList';
import { useSelectedTower } from '../towers/TowerProvider';

const LIST_LABEL: Record<TaskTab, string> = {
  pendientes: 'Tareas pendientes',
  progreso: 'Tareas en progreso',
  completadas: 'Tareas completadas',
};
const EMPTY_LABEL: Record<TaskTab, string> = {
  pendientes: 'No hay tareas pendientes.',
  progreso: 'No hay tareas en progreso.',
  completadas: 'No hay tareas completadas.',
};

export function MaintenancePage() {
  const [params, setParams] = useSearchParams();
  const view = readMaintenanceView(params);
  const { scope } = useSelectedTower();
  const tasks = useMaintenance(undefined, { tower: scope }); // una sola consulta; las pestañas filtran en el cliente (conteos y cambio instantáneo)
  const now = useNow();
  const wide = useMediaQuery('(min-width: 768px)');
  const baseId = useId();
  const tabId = (tab: TaskTab) => `${baseId}-tab-${tab}`;
  const panelId = `${baseId}-panel`;
  const tabRefs = useRef<Partial<Record<TaskTab, HTMLButtonElement | null>>>({});
  const [completing, setCompleting] = useState<MaintenanceTask | null>(null);
  const [viewing, setViewing] = useState<MaintenanceTask | null>(null);
  const [notice, setNotice] = useState('');
  const focusTimer = useRef<ReturnType<typeof setTimeout>>(undefined);
  useEffect(() => () => clearTimeout(focusTimer.current), []);

  const byTab = useMemo(() => {
    const all = tasks.data ?? [];
    return Object.fromEntries(
      TASK_TABS.map((tab) => [tab, sortTasks(all.filter((t) => t.status === TAB_STATUS[tab]), now)]),
    ) as Record<TaskTab, MaintenanceTask[]>;
  }, [tasks.data, now]);

  const selectTab = (tab: TaskTab) => setParams(withMaintenanceView(params, { tab }), { replace: true });
  const closeForm = () => setParams(withMaintenanceView(params, { creating: false }), { replace: true });

  function onTabKeyDown(event: KeyboardEvent<HTMLButtonElement>, index: number) {
    const last = TASK_TABS.length - 1;
    let target: number;
    if (event.key === 'ArrowRight') target = index === last ? 0 : index + 1;
    else if (event.key === 'ArrowLeft') target = index === 0 ? last : index - 1;
    else if (event.key === 'Home') target = 0;
    else if (event.key === 'End') target = last;
    else return;
    event.preventDefault();
    const next = TASK_TABS[target];
    if (!next) return;
    tabRefs.current[next]?.focus();
    selectTab(next);
  }

  const active = view.tab;

  return (
    <div className={styles.page}>
      <header className={styles.toolbar}>
        <h1>Mantenimiento</h1>
        <Link className={styles.reportLink} to="/reportes">
          Descargar reporte mensual
        </Link>
        {wide ? (
          <Button onClick={() => setParams(withMaintenanceView(params, { creating: true }))}>Nueva tarea</Button>
        ) : (
          <p className={styles.note}>Disponible en tablet o escritorio</p>
        )}
      </header>

      <p role="status" aria-live="polite" className={styles.note}>
        {notice}
      </p>

      <div className={styles.tabs} role="tablist" aria-label="Estado de las tareas">
        {TASK_TABS.map((tab, index) => (
          <button
            key={tab}
            ref={(el) => {
              tabRefs.current[tab] = el;
            }}
            type="button"
            role="tab"
            id={tabId(tab)}
            aria-selected={active === tab}
            aria-controls={active === tab ? panelId : undefined}
            tabIndex={active === tab ? 0 : -1}
            onClick={() => selectTab(tab)}
            onKeyDown={(e) => onTabKeyDown(e, index)}
          >
            {TAB_LABEL[tab]} ({byTab[tab].length})
          </button>
        ))}
      </div>

      <div className={styles.panel} role="tabpanel" id={panelId} aria-labelledby={tabId(active)} tabIndex={0}>
        {active === 'progreso' && (
          <p className={styles.note}>
            Las tareas pasan a &apos;En progreso&apos; desde el sistema del proveedor; aquí puedes completarlas con evidencia.
          </p>
        )}
        <DataState
          label="tareas de mantenimiento"
          query={tasks}
          isEmpty={() => byTab[active].length === 0}
          emptyMessage={EMPTY_LABEL[active]}
        >
          {() => (
            <TaskList
              tasks={byTab[active]}
              now={now}
              label={LIST_LABEL[active]}
              canAct={wide}
              onComplete={(task) => {
                setNotice(''); // se vacía para que el siguiente aviso idéntico vuelva a anunciarse
                setCompleting(task);
              }}
              onViewEvidence={setViewing}
            />
          )}
        </DataState>
      </div>

      {view.creating && wide && (
        <CreateTaskDialog initialDescription={view.description} onClose={closeForm} onCreated={closeForm} />
      )}
      {completing && (
        <CompleteTaskDialog
          task={completing}
          onClose={() => setCompleting(null)}
          onCompleted={() => {
            setCompleting(null);
            setNotice('Tarea completada.');
            // El botón que abrió el diálogo desaparece de la lista: el foco pasa a la pestaña activa
            // (después de que el diálogo devuelva el foco a su origen).
            clearTimeout(focusTimer.current);
            focusTimer.current = setTimeout(() => tabRefs.current[active]?.focus(), 0);
          }}
        />
      )}
      {viewing && <EvidenceDialog task={viewing} onClose={() => setViewing(null)} />}
    </div>
  );
}
