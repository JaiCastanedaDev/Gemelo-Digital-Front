import { POLL_INTERVALS_MS, useAlerts, useDashboardConsumption, useDashboardGeneral, useSensors } from '@gd/query';
import { useViewRole } from '../../app/layout/ViewRole';
import { useSession } from '../../app/session/SessionProvider';
import { DataState } from '../../ui/DataState';
import { useNow } from '../../ui/useNow';
import { COMMON_NAME, useSelectedTower } from '../towers/TowerProvider';
import { HomeBuilding } from './HomeBuilding';
import styles from './Home.module.css';
import { LiveAlerts } from './LiveAlerts';
import { SummaryCard } from './SummaryCard';
import { SummaryKpis, airKpi, consumptionKpi, tiltKpi } from './SummaryKpis';

/** Resumen del prototipo: anillo e indicadores + alertas en tiempo real a la izquierda, edificio por pisos a la derecha. */
export function HomePage() {
  const { session } = useSession();
  const { role } = useViewRole();
  const { scope, tower, towers, nameOf } = useSelectedTower();
  const general = useDashboardGeneral(scope);
  const consumption = useDashboardConsumption(scope);
  const now = useNow();
  const isAdmin = role === 'ADMIN';
  const alerts = useAlerts(role, { acknowledged: false }, scope);
  const sensors = useSensors({ enabled: isAdmin && session !== null, tower: scope });
  if (!session) return null;

  // Sin torres el título es el de siempre; con torres indica qué se está viendo.
  const label = scope === null ? 'Conjunto' : scope === 'common' ? COMMON_NAME : (tower?.name ?? 'Conjunto');
  const title = towers.length > 0 ? `Estado general · ${label}` : 'Estado general';
  const sensorList = sensors.data?.data ?? [];

  return (
    <div className={styles.page}>
      <div className={styles.layout}>
        <div className={styles.stack}>
          <DataState label="estado general" query={general} staleAfterMs={POLL_INTERVALS_MS.dashboardGeneral * 2}>
            {(data) => (
              <SummaryCard title={title} data={data} now={now}>
                <SummaryKpis
                  kpis={[
                    consumptionKpi('Energía zonas comunes', 'kWh', consumption.data),
                    consumptionKpi('Agua zonas comunes', 'm³', consumption.data),
                    ...(isAdmin ? [airKpi(sensorList), tiltKpi(sensorList)] : []),
                  ]}
                />
              </SummaryCard>
            )}
          </DataState>
          <LiveAlerts
            alerts={alerts.data?.data ?? []}
            showTower={scope === null && towers.length > 0}
            canAct={isAdmin}
            nameOf={nameOf}
          />
        </div>
        <HomeBuilding alerts={alerts.data?.data ?? []} sensors={sensors.data?.data} isAdmin={isAdmin} />
      </div>
      <p className={styles.disclaimer}>
        El sistema detecta y avisa cambios medibles en las zonas comunes. No reemplaza la inspección de un profesional.
      </p>
    </div>
  );
}
