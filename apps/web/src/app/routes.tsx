import { Suspense, lazy, type ComponentType, type ReactNode } from 'react';
import { Route, Routes } from 'react-router';
import { AlertsPage } from '../features/alerts/AlertsPage';
import { LoginPage } from '../features/auth/LoginPage';
import { HomePage } from '../features/home/HomePage';
import { RequireAuth } from './guards/RequireAuth';
import { RequireRole } from './guards/RequireRole';
import { AppShell } from './layout/AppShell';
import { NotFoundPage } from './pages/NotFoundPage';

/** Carga diferida de una página que exporta su componente con nombre. */
function lazyPage<K extends string>(load: () => Promise<Record<K, ComponentType>>, name: K) {
  return lazy(async () => ({ default: (await load())[name] }));
}

const SensorsPage = lazyPage(() => import('../features/sensors/SensorsPage'), 'SensorsPage');
const StructuralPage = lazyPage(() => import('../features/structural/StructuralPage'), 'StructuralPage');
const ConsumptionPage = lazyPage(() => import('../features/consumption/ConsumptionPage'), 'ConsumptionPage');
const ComfortPage = lazyPage(() => import('../features/comfort/ComfortPage'), 'ComfortPage');
const MaintenancePage = lazyPage(() => import('../features/maintenance/MaintenancePage'), 'MaintenancePage');
const ReportsPage = lazyPage(() => import('../features/reports/ReportsPage'), 'ReportsPage');
const Twin3DPage = lazy(() => import('../features/twin3d/Twin3DPage'));

function Section({ children }: { children: ReactNode }) {
  return <Suspense fallback={<p role="status">Cargando la sección…</p>}>{children}</Suspense>;
}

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
        <Route
          path="aire"
          element={
            <Section>
              <ComfortPage />
            </Section>
          }
        />
        <Route element={<RequireRole roles={['ADMIN']} />}>
          <Route
            path="estructural"
            element={
              <Section>
                <StructuralPage />
              </Section>
            }
          />
          <Route
            path="consumos"
            element={
              <Section>
                <ConsumptionPage />
              </Section>
            }
          />
          <Route
            path="gemelo"
            element={
              <Section>
                <Twin3DPage />
              </Section>
            }
          />
          <Route
            path="sensores"
            element={
              <Section>
                <SensorsPage />
              </Section>
            }
          />
          <Route
            path="mantenimiento"
            element={
              <Section>
                <MaintenancePage />
              </Section>
            }
          />
          <Route
            path="reportes"
            element={
              <Section>
                <ReportsPage />
              </Section>
            }
          />
        </Route>
        <Route path="*" element={<NotFoundPage />} />
      </Route>
    </Routes>
  );
}
