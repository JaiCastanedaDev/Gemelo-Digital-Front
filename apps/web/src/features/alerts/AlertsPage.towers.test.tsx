import { screen, waitFor, within } from '@testing-library/react';
import { describe, expect, it } from 'vitest';
import { db, resetDb } from '../../mocks/db';
import { createTestServices, loginAs, renderApp } from '../../test/renderApp';

async function rows(route: string) {
  const services = createTestServices();
  await loginAs(services, 'admin');
  renderApp(services, route);
  const list = within(await screen.findByRole('list', { name: 'Alertas' }));
  return list.getAllByRole('link');
}

describe('alertas por torre', () => {
  it('en el conjunto cada alerta muestra su torre', async () => {
    resetDb('critico');
    const all = await rows('/alertas');
    for (const row of all) expect(row.textContent).toMatch(/Torre 1|Torre 2|Zonas comunes/);
    expect(all.some((r) => /Torre 2/.test(r.textContent ?? ''))).toBe(true);
  });

  it('con ?torre= solo hay alertas de esa torre y sin rótulo de torre', async () => {
    resetDb('critico');
    const total = db.alerts.length;
    const byTower = (id: string | null) => db.alerts.filter((a) => a.tower_id === id).length;
    const pick = ['tower-1', 'tower-2'].find((id) => byTower(id) > 0 && byTower(id) < total);
    expect(pick).toBeDefined();
    await rows(`/alertas?torre=${pick}`);
    // Las torres cargan primero; luego la lista pasa a la torre elegida.
    await waitFor(() => expect(within(screen.getByRole('list', { name: 'Alertas' })).getAllByRole('link')).toHaveLength(byTower(pick as string)));
    const scoped = within(screen.getByRole('list', { name: 'Alertas' })).getAllByRole('link');
    for (const row of scoped) expect(row.textContent).not.toMatch(/Torre \d|Zonas comunes/);
  });
});
