import { fireEvent, screen } from '@testing-library/react';
import { useLocation } from 'react-router';
import { describe, expect, it } from 'vitest';
import { resetDb } from '../../mocks/db';
import { createTestServices, loginAs, renderApp, renderInApp } from '../../test/renderApp';
import { TowerProvider } from './TowerProvider';
import { TowerSelector } from './TowerSelector';

function Search() {
  return <span data-testid="search">{useLocation().search}</span>;
}

async function setup(route = '/', who: 'admin' | 'residente' = 'admin') {
  const services = createTestServices();
  await loginAs(services, who);
  renderInApp(
    services,
    <TowerProvider>
      <TowerSelector />
      <Search />
    </TowerProvider>,
    route,
  );
  return services;
}

describe('TowerSelector', () => {
  it('muestra Conjunto, las torres y las zonas comunes, con el conjunto seleccionado', async () => {
    await setup();
    const group = await screen.findByRole('group', { name: 'Torres del conjunto' });
    expect(group).toBeInTheDocument();
    expect(await screen.findByRole('button', { name: /Torre 1/ })).toHaveAttribute('aria-pressed', 'false');
    expect(screen.getByRole('button', { name: /Torre 2/ })).toBeInTheDocument();
    expect(screen.getByRole('button', { name: /Zonas comunes/ })).toBeInTheDocument();
    expect(screen.getByRole('button', { name: /Conjunto/ })).toHaveAttribute('aria-pressed', 'true');
  });

  it('al pulsar una torre la URL pasa a ?torre= y queda marcada', async () => {
    await setup();
    fireEvent.click(await screen.findByRole('button', { name: /Torre 2/ }));
    expect(screen.getByTestId('search')).toHaveTextContent('?torre=tower-2');
    expect(await screen.findByRole('button', { name: /Torre 2/ })).toHaveAttribute('aria-pressed', 'true');
    fireEvent.click(screen.getByRole('button', { name: /Conjunto/ }));
    expect(screen.getByTestId('search')).toHaveTextContent('');
    expect(screen.getByTestId('search').textContent).toBe('');
  });

  it('muestra "puntaje · nivel" de cada torre', async () => {
    resetDb('critico');
    await setup();
    expect(await screen.findByRole('button', { name: /Torre 1.*Crítico/ })).toBeInTheDocument();
    expect(screen.getByRole('button', { name: /Torre 2.*Advertencia/ })).toBeInTheDocument();
    expect(screen.getByRole('button', { name: /Zonas comunes.*Óptimo/ })).toBeInTheDocument();
  });

  it('una torre que ya no existe vuelve al conjunto con un aviso', async () => {
    await setup('/?torre=no-existe');
    expect(await screen.findByRole('status')).toHaveTextContent('La torre seleccionada ya no existe; se muestra el conjunto.');
    expect(screen.getByTestId('search').textContent).toBe('');
    expect(screen.getByRole('button', { name: /Conjunto/ })).toHaveAttribute('aria-pressed', 'true');
  });

  it('un conjunto sin torres no muestra el selector', async () => {
    resetDb('sin-torres');
    await setup();
    await screen.findByTestId('search');
    // Espera a que carguen las torres antes de afirmar la ausencia.
    await new Promise((r) => setTimeout(r, 50));
    expect(screen.queryByRole('group', { name: 'Torres del conjunto' })).not.toBeInTheDocument();
  });

  it('el residente también ve el selector', async () => {
    await setup('/', 'residente');
    expect(await screen.findByRole('button', { name: /Torre 1/ })).toBeInTheDocument();
  });
});

describe('navegación y layout', () => {
  it('el menú conserva ?torre= al cambiar de sección', async () => {
    const services = createTestServices();
    await loginAs(services, 'admin');
    renderApp(services, '/?torre=tower-1');
    const link = await screen.findByRole('link', { name: 'Alertas' });
    expect(link).toHaveAttribute('href', '/alertas?torre=tower-1');
  });

  it('sin torre elegida el menú no añade parámetros', async () => {
    const services = createTestServices();
    await loginAs(services, 'admin');
    renderApp(services, '/');
    expect(await screen.findByRole('link', { name: 'Alertas' })).toHaveAttribute('href', '/alertas');
  });

  it('el selector aparece en las secciones y no en Reportes', async () => {
    const services = createTestServices();
    await loginAs(services, 'admin');
    const { unmount } = renderApp(services, '/alertas');
    expect(await screen.findByRole('group', { name: 'Torres del conjunto' })).toBeInTheDocument();
    unmount();
    renderApp(services, '/reportes');
    await screen.findByRole('heading', { name: 'Reportes' });
    expect(screen.queryByRole('group', { name: 'Torres del conjunto' })).not.toBeInTheDocument();
  });
});
