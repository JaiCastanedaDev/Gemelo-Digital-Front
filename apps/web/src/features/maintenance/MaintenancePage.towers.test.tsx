import { screen, waitFor, within } from '@testing-library/react';
import userEvent from '@testing-library/user-event';
import { describe, expect, it } from 'vitest';
import { db, resetDb } from '../../mocks/db';
import { createTestServices, loginAs, renderApp } from '../../test/renderApp';

async function open(route: string) {
  const services = createTestServices();
  await loginAs(services, 'admin');
  renderApp(services, route);
}

describe('mantenimiento por torre', () => {
  it('con una torre elegida solo cuenta sus tareas', async () => {
    resetDb();
    await open('/mantenimiento?torre=tower-2');
    const expected = db.tasks.filter((t) => t.status === 'PENDING' && t.tower_id === 'tower-2').length;
    expect(await screen.findByRole('tab', { name: `Pendientes (${expected})` })).toBeInTheDocument();
  });

  it('crear una tarea con la torre Torre 2 la deja con tower_id tower-2', async () => {
    resetDb();
    const user = userEvent.setup();
    await open('/mantenimiento?nueva=1');
    const dialog = await screen.findByRole('dialog');
    await user.type(within(dialog).getByLabelText('Descripción'), 'Revisar bombas del sótano');
    await user.selectOptions(within(dialog).getByLabelText('Torre'), 'Torre 2');
    await user.click(within(dialog).getByRole('button', { name: 'Crear tarea' }));
    await waitFor(() => expect(db.tasks.some((t) => t.description === 'Revisar bombas del sótano')).toBe(true));
    expect(db.tasks.find((t) => t.description === 'Revisar bombas del sótano')?.tower_id).toBe('tower-2');
  });

  it('el campo Torre parte de la torre elegida y "Conjunto / zonas comunes" envía null', async () => {
    resetDb();
    const user = userEvent.setup();
    await open('/mantenimiento?nueva=1&torre=tower-1');
    const dialog = await screen.findByRole('dialog');
    const select = await within(dialog).findByLabelText('Torre');
    expect(select).toHaveDisplayValue('Torre 1');
    await user.selectOptions(select, 'Conjunto / zonas comunes');
    await user.type(within(dialog).getByLabelText('Descripción'), 'Revisar portería');
    await user.click(within(dialog).getByRole('button', { name: 'Crear tarea' }));
    await waitFor(() => expect(db.tasks.some((t) => t.description === 'Revisar portería')).toBe(true));
    expect(db.tasks.find((t) => t.description === 'Revisar portería')?.tower_id).toBeNull();
  });
});
