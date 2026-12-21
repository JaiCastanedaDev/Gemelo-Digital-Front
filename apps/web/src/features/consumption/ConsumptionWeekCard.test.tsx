import { fireEvent, screen, within } from '@testing-library/react';
import { describe, expect, it } from 'vitest';
import { resetDb } from '../../mocks/db';
import { createTestServices, loginAs, renderApp } from '../../test/renderApp';

async function open(who: 'admin' | 'residente', route: string) {
  const services = createTestServices();
  await loginAs(services, who);
  renderApp(services, route);
  return within(await screen.findByRole('region', { name: /^Consumo de zonas comunes/ }));
}

describe('consumo de los últimos 7 días', () => {
  it('titula con la torre elegida y empieza en Energía', async () => {
    const card = await open('admin', '/consumos?torre=tower-2');
    expect(card.getByRole('heading', { name: 'Consumo de zonas comunes · Torre 2' })).toBeInTheDocument();
    expect(card.getByRole('button', { name: 'Energía' })).toHaveAttribute('aria-pressed', 'true');
    expect(await card.findByText(/Últimos 7 días · kWh/)).toBeInTheDocument();
  });

  it('el agua en el escenario crítico se marca como posible anomalía', async () => {
    resetDb('critico');
    const card = await open('admin', '/consumos');
    fireEvent.click(card.getByRole('button', { name: 'Agua' }));
    expect(await card.findByText(/posible anomalía/)).toBeInTheDocument();
    expect(card.getByText(/Últimos 7 días · m³/)).toBeInTheDocument();
  });

  it('con energía estable dice que está dentro de lo esperado, y el residente también la ve', async () => {
    const card = await open('residente', '/consumos');
    expect(await card.findByText(/dentro de lo esperado/)).toBeInTheDocument();
  });
});
