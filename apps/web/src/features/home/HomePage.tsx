import { POLL_INTERVALS_MS, useAlerts, useDashboardGeneral, useSensors } from '@gd/query';
import { useSession } from '../../app/session/SessionProvider';
import { DataState } from '../../ui/DataState';
import { useNow } from '../../ui/useNow';
import { useSelectedTower, COMMON_NAME } from '../towers/TowerProvider';
import { ActiveAlerts } from './ActiveAlerts';
import { AlertKpis } from './AlertKpis';
import { CategoryLinks } from './CategoryLinks';
import { CriticalBanner } from './CriticalBanner';
import { HealthScoreCard } from './HealthScoreCard';
import { HomeBuilding } from './HomeBuilding';
import { HomeDensity } from './HomeDensity';
import styles from './Home.module.css';
import { SensorKpis } from './SensorKpis';

export function HomePage() {
  const { session } = useSession();
  const { scope, tower, towers, nameOf } = useSelectedTower();
  const general = useDashboardGeneral(scope);
  const now = useNow();
  const role = session?.claims.role ?? 'RESIDENTE';
  const isAdmin = role === 'ADMIN';
  const alerts = useAlerts(role, { acknowledged: false }, scope);
  const sensors = useSensors({ enabled: isAdmin && session !== null, tower: scope });
  if (!session) return null;

  // Sin torres el título es el de siempre; con torres indica qué se está viendo.
  const label = scope === null ? 'Conjunto' : scope === 'common' ? COMMON_NAME : (tower?.name ?? 'Conjunto');
  const title = towers.length > 0 ? `Estado general · ${label}` : 'Estado general';

  return (
    <div className={styles.page}>
      <h1>{title}</h1>
      <CriticalBanner role={role} />

      <div className={styles.layout}>
        <div className={styles.stack}>
          <section className={styles.card} aria-labelledby="health-title">
            <h2 id="health-title">Salud del edificio</h2>
            <DataState
              label="salud del edificio"
              query={general}
              staleAfterMs={POLL_INTERVALS_MS.dashboardGeneral * 2}
            >
              {(data) => <HealthScoreCard data={data} now={now} isAdmin={isAdmin} />}
            </DataState>
          </section>

          {general.data && (
            <section aria-label="Resumen de alertas y sensores">
              <AlertKpis data={general.data} />
              {isAdmin && (
                <div style={{ marginTop: 'var(--space-4)' }}>
                  <SensorKpis data={general.data} />
                </div>
              )}
            </section>
          )}

          {isAdmin && <HomeDensity tower={scope} />}
          <ActiveAlerts
            alerts={alerts.data?.data ?? []}
            showTower={scope === null && towers.length > 0}
            nameOf={nameOf}
          />
        </div>
        <HomeBuilding alerts={alerts.data?.data ?? []} sensors={sensors.data?.data} isAdmin={isAdmin} />
      </div>

      <CategoryLinks role={role} />

      <p className={styles.disclaimer}>
        El sistema detecta y avisa cambios medibles en las zonas comunes. No reemplaza la inspección de un
        profesional.
      </p>
    </div>
  );
}
