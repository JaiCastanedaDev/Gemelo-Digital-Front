import { fireEvent, screen, waitFor, within } from '@testing-library/react';
import { describe, expect, it } from 'vitest';
import { db, resetDb } from '../../mocks/db';
import { createTestServices, loginAs, renderApp } from '../../test/renderApp';

async function open(who: 'admin' | 'residente', route = '/') {
  const services = createTestServices();
  await loginAs(services, who);
  renderApp(services, route);
}

describe('Resumen como el prototipo', () => {
  it('muestra el anillo de puntaje con cuatro indicadores de la torre', async () => {
    await open('admin', '/?torre=tower-1');
    expect(await screen.findByRole('heading', { level: 1, name: 'Estado general · Torre 1' })).toBeInTheDocument();
    expect(await screen.findByText('Índice de salud de 0 a 100')).toBeInTheDocument();
    for (const label of ['Energía zonas comunes', 'Agua zonas comunes', 'Inclinación']) {
      expect(await screen.findByText(label)).toBeInTheDocument();
    }
  });

  it('el residente solo ve energía y agua', async () => {
    await open('residente');
    expect(await screen.findByText('Energía zonas comunes')).toBeInTheDocument();
    expect(screen.queryByText('Inclinación')).not.toBeInTheDocument();
  });

  it('"Atender ahora" en la crítica y "Marcar atendida" en la advertencia reconocen la alerta', async () => {
    resetDb('critico');
    await open('admin');
    const card = await screen.findByRole('region', { name: 'Alertas en tiempo real' });
    expect(await within(card).findByRole('button', { name: /Atender ahora/ })).toBeInTheDocument();
    const warn = await within(card).findAllByRole('button', { name: /Marcar atendida/ });
    const before = db.alerts.filter((a) => !a.acknowledged).length;
    fireEvent.click(warn[0] as HTMLElement);
    await waitFor(() => expect(db.alerts.filter((a) => !a.acknowledged).length).toBe(before - 1));
  });

  it('con la vista previa de residente desaparecen los botones', async () => {
    resetDb('critico');
    await open('admin');
    const card = await screen.findByRole('region', { name: 'Alertas en tiempo real' });
    await within(card).findByRole('button', { name: /Atender ahora/ });
    fireEvent.click(screen.getByRole('button', { name: 'Residente' }));
    await waitFor(() => expect(within(card).queryByRole('button', { name: /Atender ahora/ })).not.toBeInTheDocument());
  });

  it('el residente no ve botones de atención', async () => {
    resetDb('critico');
    await open('residente');
    const card = await screen.findByRole('region', { name: 'Alertas en tiempo real' });
    await within(card).findAllByText(/.+/);
    expect(within(card).queryByRole('button')).not.toBeInTheDocument();
  });
});
