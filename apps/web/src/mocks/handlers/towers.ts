import { HttpResponse, http } from 'msw';
import { authenticate } from '../auth';
import { db, getSensors } from '../db';
import { healthSummary } from '../health';
import { inScope } from '../towerScope';

export const towerHandlers = [
  http.get('*/api/v1/towers', ({ request }) => {
    const auth = authenticate(request);
    if (auth instanceof Response) return auth;
    const towers = [...db.towers]
      .sort((a, b) => a.order - b.order)
      .map((t) => {
        const { health_score, level, alerts_summary } = healthSummary(t.tower_id);
        return { ...t, health_score, level, alerts_summary };
      });
    const commonSensors = getSensors().filter((s) => inScope(s.tower_id, null)).length;
    const common =
      commonSensors === 0
        ? null
        : (({ health_score, level, alerts_summary }) => ({ health_score, level, alerts_summary, sensors: commonSensors }))(
            healthSummary(null),
          );
    return HttpResponse.json({ building_id: 'bld-demo-01', towers, common });
  }),
];
