import { alertHandlers } from './alerts';
import { authHandlers } from './auth';
import { dashboardHandlers } from './dashboard';
import { maintenanceHandlers } from './maintenance';
import { reportHandlers } from './reports';
import { sensorHandlers } from './sensors';
import { towerHandlers } from './towers';

export const handlers = [
  ...authHandlers,
  ...dashboardHandlers,
  ...alertHandlers,
  ...sensorHandlers,
  ...maintenanceHandlers,
  ...reportHandlers,
  ...towerHandlers,
];
