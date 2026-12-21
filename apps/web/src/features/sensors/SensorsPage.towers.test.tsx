import { screen } from '@testing-library/react';
import { describe, expect, it } from 'vitest';
import { db, resetDb } from '../../mocks/db';
import { createTestServices, loginAs, renderApp } from '../../test/renderApp';

const PAGES = ['/sensores', '/consumos', '/aire', '/estructural'];

describe('secciones con ?torre=', () => {
  it.each(PAGES)('%s con torre 2 no muestra sensores de la torre 1', async (path) => {
    resetDb();
    const t1 = db.sensors.find((s) => s.tower_id === 'tower-1');
    const t2 = db.sensors.find((s) => s.tower_id === 'tower-2');
    expect(t1 && t2).toBeTruthy();
    const services = createTestServices();
    await loginAs(services, 'admin');
    renderApp(services, `${path}?torre=tower-2`);
    await screen.findByRole('heading', { level: 1 });
    await new Promise((r) => setTimeout(r, 300));
    expect(screen.queryAllByText(new RegExp(t1!.name)).length).toBe(0);
  });
});
