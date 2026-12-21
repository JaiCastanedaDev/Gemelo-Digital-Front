import { Outlet, useLocation } from 'react-router';
import { TowerProvider } from '../../features/towers/TowerProvider';
import { TowerSelector } from '../../features/towers/TowerSelector';
import { ToastViewport } from '../../ui/toast/ToastProvider';
import { OfflineBanner } from '../connection/OfflineBanner';
import { useConnection } from '../connection/useConnection';
import styles from './AppShell.module.css';
import { Header } from './Header';
import { RouteErrorBoundary } from './RouteErrorBoundary';
import { Sidebar } from './Sidebar';

export function AppShell() {
  const { pathname } = useLocation();
  const connection = useConnection();
  // El conjunto completo no tiene selector en Reportes: el reporte es del conjunto.
  const showTowers = !pathname.startsWith('/reportes');
  return (
    <TowerProvider>
      <div className={styles.shell}>
        <a href="#contenido" className={styles.skip}>
          Saltar al contenido
        </a>
        <Header connection={connection.kind} />
        <Sidebar />
        <main id="contenido" className={styles.main} tabIndex={-1}>
          <OfflineBanner visible={connection.showBanner} />
          {showTowers && <TowerSelector />}
          <RouteErrorBoundary resetKey={pathname}>
            <Outlet />
          </RouteErrorBoundary>
        </main>
        <ToastViewport />
      </div>
    </TowerProvider>
  );
}
