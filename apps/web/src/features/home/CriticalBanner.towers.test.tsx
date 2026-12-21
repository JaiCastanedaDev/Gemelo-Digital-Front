import { screen } from '@testing-library/react';
import { describe, expect, it } from 'vitest';
import { db, resetDb } from '../../mocks/db';
import { createTestServices, loginAs, renderApp } from '../../test/renderApp';
import { alertToast } from '../realtime/alertToast';

describe('banner y toast con torre', () => {
  it('el banner nombra la torre de la alerta crítica aunque haya otra elegida', async () => {
    resetDb('critico');
    const critical = db.alerts.filter((a) => a.level === 'CRITICAL' && !a.acknowledged);
    expect(critical.length).toBeGreaterThan(0);
    const services = createTestServices();
    await loginAs(services, 'admin');
    renderApp(services, '/?torre=tower-1');
    const region = await screen.findByRole('region', { name: 'Alertas críticas sin revisar' });
    expect(region).toHaveTextContent(/Notificación push · (Torre \d|Zonas comunes) · Crítico/);
  });

  it('el toast antepone el nombre de la torre al mensaje', () => {
    const base = { alert_id: 'a1', level: 'CRITICAL', message: 'Fisura creciendo', tower_id: 'tower-2' } as never;
    expect(alertToast(base, (id) => (id === 'tower-2' ? 'Torre 2' : 'Zonas comunes')).message).toBe('Torre 2 · Fisura creciendo');
  });
});
