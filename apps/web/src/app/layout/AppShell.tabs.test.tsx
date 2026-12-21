import { fireEvent, screen, within } from '@testing-library/react';
import { describe, expect, it } from 'vitest';
import { resetDb } from '../../mocks/db';
import { createTestServices, loginAs, renderApp } from '../../test/renderApp';

async function open(who: 'admin' | 'residente', route = '/') {
  const services = createTestServices();
  await loginAs(services, who);
  renderApp(services, route);
  return await screen.findByRole('navigation', { name: 'Secciones' });
}

describe('marco con pestañas', () => {
  it('el admin ve las cinco pestañas del prototipo y el menú Más', async () => {
    const nav = await open('admin');
    for (const name of ['Resumen', 'Gemelo 3D', 'Consumos', 'Alertas', 'Mantenimiento']) {
      expect(within(nav).getByRole('link', { name })).toBeInTheDocument();
    }
    expect(within(nav).getByText('Más')).toBeInTheDocument();
    expect(await screen.findByText('Conjunto Los Cerezos')).toBeInTheDocument();
  });

  it('el residente no ve Mantenimiento ni el interruptor de rol', async () => {
    const nav = await open('residente');
    expect(within(nav).queryByRole('link', { name: 'Mantenimiento' })).not.toBeInTheDocument();
    expect(screen.queryByRole('group', { name: 'Rol' })).not.toBeInTheDocument();
  });

  it('el interruptor de rol del admin es vista previa: oculta Mantenimiento', async () => {
    const nav = await open('admin');
    fireEvent.click(screen.getByRole('button', { name: 'Residente' }));
    expect(within(nav).queryByRole('link', { name: 'Mantenimiento' })).not.toBeInTheDocument();
    fireEvent.click(screen.getByRole('button', { name: 'Administrador' }));
    expect(within(nav).getByRole('link', { name: 'Mantenimiento' })).toBeInTheDocument();
  });

  it('el banner push con la crítica está en cualquier pestaña', async () => {
    resetDb('critico');
    await open('admin', '/alertas');
    expect(await screen.findByText(/Notificación push · .* · Crítico/)).toBeInTheDocument();
  });

  it('la torre elegida acompaña al cambiar de pestaña', async () => {
    const nav = await open('admin', '/?torre=tower-2');
    expect(await within(nav).findByRole('link', { name: 'Alertas' })).toHaveAttribute('href', '/alertas?torre=tower-2');
  });
});
