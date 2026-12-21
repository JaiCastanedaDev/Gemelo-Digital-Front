import type { Role } from '@gd/api';
import { createContext, useContext, useMemo, useState, type ReactNode } from 'react';
import { useSession } from '../session/SessionProvider';

interface ViewRoleValue {
  /** Rol con el que se pinta la interfaz: el real, o "Residente" si un ADMIN activó la vista previa. */
  role: Role;
  /** Solo un ADMIN puede alternar; es una vista previa, no cambia permisos del API. */
  canSwitch: boolean;
  setRole(role: Role): void;
}

const ViewRoleContext = createContext<ViewRoleValue | null>(null);

export function ViewRoleProvider({ children }: { children: ReactNode }) {
  const { session } = useSession();
  const real: Role = session?.claims.role ?? 'RESIDENTE';
  const [preview, setPreview] = useState<Role>('ADMIN');
  const value = useMemo<ViewRoleValue>(
    () => ({ role: real === 'ADMIN' ? preview : real, canSwitch: real === 'ADMIN', setRole: setPreview }),
    [real, preview],
  );
  return <ViewRoleContext.Provider value={value}>{children}</ViewRoleContext.Provider>;
}

/** Sin proveedor (paneles sueltos) se usa el rol real de la sesión. */
export function useViewRole(): ViewRoleValue {
  const context = useContext(ViewRoleContext);
  const { session } = useSession();
  if (context) return context;
  return { role: session?.claims.role ?? 'RESIDENTE', canSwitch: false, setRole: () => undefined };
}
