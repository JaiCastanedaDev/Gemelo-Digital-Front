import { Outlet, useLocation } from 'react-router';
import { TowerProvider } from '../../features/towers/TowerProvider';
import { TowerSelector } from '../../features/towers/TowerSelector';
import { ToastViewport } from '../../ui/toast/ToastProvider';
import { OfflineBanner } from '../connection/OfflineBanner';
import { useConnection } from '../connection/useConnection';
import styles from './AppShell.module.css';
import { Header } from './Header';
import { RouteErrorBoundary } from './RouteErrorBoundary';
import { TopTabs } from './TopTabs';
import { ViewRoleProvider, useViewRole } from './ViewRole';
import { CriticalBanner } from '../../features/home/CriticalBanner';

function ShellBody() {
  const { role } = useViewRole();
  const { pathname } = useLocation();
  const connection = useConnection();
  // El conjunto completo no tiene selector en Reportes: el reporte es del conjunto.
  const showTowers = !pathname.startsWith('/reportes');
  return (
      <div className={styles.shell}>
        <a href="#contenido" className={styles.skip}>
          Saltar al contenido
        </a>
        <Header connection={connection.kind} />
        <main id="contenido" className={styles.main} tabIndex={-1}>
          <OfflineBanner visible={connection.showBanner} />
          <CriticalBanner role={role} />
          {showTowers && <TowerSelector />}
          <TopTabs />
          <RouteErrorBoundary resetKey={pathname}>
            <Outlet />
          </RouteErrorBoundary>
        </main>
        <ToastViewport />
      </div>
  );
}

export function AppShell() {
  return (
    <TowerProvider>
      <ViewRoleProvider>
        <ShellBody />
      </ViewRoleProvider>
    </TowerProvider>
  );
}
