import { NavLink, useSearchParams } from 'react-router';
import { TOWER_PARAM } from '../../features/towers/TowerProvider';
import { useSession } from '../session/SessionProvider';
import styles from './AppShell.module.css';
import { navItemsFor } from './navItems';

export function Sidebar() {
  const { session } = useSession();
  const [params] = useSearchParams();
  if (!session) return null;
  // La torre elegida acompaña al usuario al cambiar de sección.
  const torre = params.get(TOWER_PARAM);
  const search = torre ? `?${TOWER_PARAM}=${encodeURIComponent(torre)}` : '';
  return (
    <nav className={styles.nav} aria-label="Secciones">
      <ul>
        {navItemsFor(session.claims.role).map(({ to, label, Icon }) => (
          <li key={to}>
            <NavLink to={{ pathname: to, search }} end={to === '/'} className={styles.link} title={label}>
              <Icon aria-hidden="true" size={20} />
              <span className={styles.label}>{label}</span>
            </NavLink>
          </li>
        ))}
      </ul>
    </nav>
  );
}
