import { fireEvent, screen, waitFor, within } from '@testing-library/react';
import { describe, expect, it, vi } from 'vitest';
import { resetDb } from '../../mocks/db';
import { createTestServices, loginAs, renderInApp } from '../../test/renderApp';
import { TowerProvider } from '../towers/TowerProvider';
import { createStaticMappingSource } from './model/twinSources';
import Twin3DPage from './Twin3DPage';
import { TwinEnvironmentProvider, defaultTwinEnvironment, type TwinEnvironment, type TwinSources } from './twinEnvironment';
import { createFakeTwinEngine, type FakeTwinEngine } from './test/fakeTwinEngine';

const GUID_T1 = '0BWBFhgTRGPaWlSyhVgOes';
const GUID_T2 = '1CXCGihUSHQbXmTziWhPft';
const mappingBody = {
  model_version: 'sample-1',
  mappings: [
    { sensor_id: 'acc-t1-sotano', ifc_global_id: GUID_T1, ifc_space: null, zone: 'Sótano' },
    { sensor_id: 'acc-t2-sotano', ifc_global_id: GUID_T2, ifc_space: null, zone: 'Sótano' },
  ],
};

function setup(overrides: Partial<TwinEnvironment> = {}) {
  const engines: FakeTwinEngine[] = [];
  const sources: TwinSources = {
    modelSource: { version: 'sample-1', load: async () => new Uint8Array([1, 2, 3]) },
    mappingSource: createStaticMappingSource({ url: '/m.json', fetchFn: async () => Response.json(mappingBody) }),
  };
  const sourcesFor = vi.fn<(key: string) => TwinSources>(() => sources);
  const env: TwinEnvironment = {
    ...defaultTwinEnvironment,
    webglSupported: () => true,
    engineFactory: async () => {
      const engine = createFakeTwinEngine();
      engines.push(engine);
      return engine;
    },
    sourcesFor,
    ...overrides,
  };
  return { env, engines, sourcesFor };
}

async function render(env: TwinEnvironment, route: string) {
  const services = createTestServices();
  await loginAs(services, 'admin');
  renderInApp(
    services,
    <TwinEnvironmentProvider value={env}>
      <TowerProvider>
        <Twin3DPage />
      </TowerProvider>
    </TwinEnvironmentProvider>,
    route,
  );
}

describe('Gemelo 3D por torre', () => {
  it('una torre con modelo monta el visor con su model_key y solo ubica los sensores de esa torre', async () => {
    const { env, engines, sourcesFor } = setup();
    await render(env, '/gemelo?torre=tower-1');
    const viewport = await screen.findByRole('img', { name: /Modelo 3D/ });
    await waitFor(() => expect(viewport).toHaveAttribute('data-twin-state', 'ready'));
    expect(sourcesFor).toHaveBeenCalledWith('sample-1');
    expect(engines).toHaveLength(1);
    await waitFor(() => expect(viewport).toHaveAttribute('data-located-sensors', '1'));
  });

  it('una torre sin modelo muestra el edificio por pisos y no crea el motor 3D', async () => {
    const { env, engines } = setup();
    await render(env, '/gemelo?torre=tower-2');
    const building = await screen.findByRole('group', { name: 'Torre 2 por pisos' });
    expect(within(building).getAllByRole('button')).toHaveLength(7);
    expect(await screen.findByRole('heading', { name: 'Sensores de la torre' })).toBeInTheDocument();
    expect(await screen.findByText(/Acelerómetro Sótano Torre 2/)).toBeInTheDocument();
    expect(screen.queryByText(/Acelerómetro Sótano Torre 1/)).not.toBeInTheDocument();
    expect(engines).toHaveLength(0);
    expect(screen.queryByRole('img', { name: /Modelo 3D/ })).not.toBeInTheDocument();
  });

  it('el edificio por pisos no necesita WebGL', async () => {
    const { env } = setup({ webglSupported: () => false });
    await render(env, '/gemelo?torre=tower-2');
    expect(await screen.findByRole('group', { name: 'Torre 2 por pisos' })).toBeInTheDocument();
  });

  it('el visor 3D sí avisa si no hay WebGL', async () => {
    const { env } = setup({ webglSupported: () => false });
    await render(env, '/gemelo?torre=tower-1');
    expect(await screen.findByText('El visor 3D no está disponible en este dispositivo')).toBeInTheDocument();
  });

  it('en el conjunto ofrece las torres para elegir y al elegir una con modelo abre el visor', async () => {
    const { env, engines } = setup();
    await render(env, '/gemelo');
    expect(await screen.findByRole('button', { name: 'Ver Torre 2' })).toBeInTheDocument();
    expect(engines).toHaveLength(0);
    fireEvent.click(screen.getByRole('button', { name: 'Ver Torre 1' }));
    await waitFor(() => expect(engines).toHaveLength(1));
  });

  it('zonas comunes lista sus sensores y no dibuja edificio ni visor', async () => {
    const { env, engines } = setup();
    await render(env, '/gemelo?torre=common');
    expect(await screen.findByText(/Medidor acueducto principal/)).toBeInTheDocument();
    expect(screen.queryByText(/Acelerómetro Sótano Torre 1/)).not.toBeInTheDocument();
    expect(screen.queryByRole('group', { name: /por pisos/ })).not.toBeInTheDocument();
    expect(engines).toHaveLength(0);
  });

  it('un conjunto sin torres usa el modelo por defecto', async () => {
    resetDb('sin-torres');
    const { env, sourcesFor } = setup({ defaultModelKey: 'building-v01' });
    await render(env, '/gemelo');
    const viewport = await screen.findByRole('img', { name: /Modelo 3D/ });
    await waitFor(() => expect(viewport).toHaveAttribute('data-twin-state', 'ready'));
    expect(sourcesFor).toHaveBeenCalledWith('building-v01');
  });
});
