import type { Role } from '@gd/api';
import styles from './AppShell.module.css';
import { useViewRole } from './ViewRole';

const OPTIONS: Array<{ role: Role; label: string }> = [
  { role: 'ADMIN', label: 'Administrador' },
  { role: 'RESIDENTE', label: 'Residente' },
];

/** Interruptor de rol del prototipo: solo vista previa para el ADMIN. */
export function RoleToggle() {
  const { role, canSwitch, setRole } = useViewRole();
  if (!canSwitch) return null;
  return (
    <div className={styles.seg} role="group" aria-label="Rol">
      {OPTIONS.map((o) => (
        <button key={o.role} type="button" aria-pressed={role === o.role} onClick={() => setRole(o.role)}>
          {o.label}
        </button>
      ))}
    </div>
  );
}
