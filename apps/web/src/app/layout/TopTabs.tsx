import { NavLink, useLocation, useSearchParams } from 'react-router';
import { TOWER_PARAM } from '../../features/towers/TowerProvider';
import styles from './AppShell.module.css';
import { moreFor, tabsFor } from './navItems';
import { useViewRole } from './ViewRole';

/** Pestañas del prototipo (`#tabs`) más el menú "Más" con las secciones que el prototipo no incluye. */
export function TopTabs() {
  const { role } = useViewRole();
  const { pathname } = useLocation();
  const [params] = useSearchParams();
  const torre = params.get(TOWER_PARAM);
  // La torre elegida acompaña al usuario al cambiar de sección.
  const search = torre ? `?${TOWER_PARAM}=${encodeURIComponent(torre)}` : '';
  const more = moreFor(role);
  const moreActive = more.some((i) => pathname.startsWith(i.to));
  return (
    <nav className={styles.tabs} aria-label="Secciones">
      {tabsFor(role).map(({ to, label }) => (
        <NavLink key={to} to={{ pathname: to, search }} end={to === '/'} className={styles.tab}>
          {label}
        </NavLink>
      ))}
      {more.length > 0 && (
        <details className={styles.more} data-active={moreActive || undefined}>
          <summary className={styles.tab}>Más</summary>
          <ul>
            {more.map(({ to, label }) => (
              <li key={to}>
                <NavLink to={{ pathname: to, search }} className={styles.moreLink}>
                  {label}
                </NavLink>
              </li>
            ))}
          </ul>
        </details>
      )}
    </nav>
  );
}
