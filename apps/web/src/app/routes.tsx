import { Suspense, lazy } from 'react';
import { Route, Routes } from 'react-router';
import { AlertsPage } from '../features/alerts/AlertsPage';
import { LoginPage } from '../features/auth/LoginPage';
import { ComfortPage } from '../features/comfort/ComfortPage';
import { ConsumptionPage } from '../features/consumption/ConsumptionPage';
import { HomePage } from '../features/home/HomePage';
import { MaintenancePage } from '../features/maintenance/MaintenancePage';
import { SensorsPage } from '../features/sensors/SensorsPage';
import { StructuralPage } from '../features/structural/StructuralPage';
import { RequireAuth } from './guards/RequireAuth';
import { RequireRole } from './guards/RequireRole';
import { AppShell } from './layout/AppShell';
import { NotFoundPage } from './pages/NotFoundPage';
import { PendingSection } from './pages/PendingSection';

const Twin3DPage = lazy(() => import('../features/twin3d/Twin3DPage'));

export function AppRoutes() {
  return (
    <Routes>
      <Route path="/login" element={<LoginPage />} />
      <Route
        element={
          <RequireAuth>
            <AppShell />
          </RequireAuth>
        }
      >
        <Route index element={<HomePage />} />
        <Route path="alertas" element={<AlertsPage />} />
        <Route path="aire" element={<ComfortPage />} />
        <Route element={<RequireRole roles={['ADMIN']} />}>
          <Route path="estructural" element={<StructuralPage />} />
          <Route path="consumos" element={<ConsumptionPage />} />
          <Route
            path="gemelo"
            element={
              <Suspense fallback={<p role="status">Cargando el gemelo 3D…</p>}>
                <Twin3DPage />
              </Suspense>
            }
          />
          <Route path="sensores" element={<SensorsPage />} />
          <Route path="mantenimiento" element={<MaintenancePage />} />
          <Route path="reportes" element={<PendingSection title="Reportes" />} />
        </Route>
        <Route path="*" element={<NotFoundPage />} />
      </Route>
    </Routes>
  );
}
