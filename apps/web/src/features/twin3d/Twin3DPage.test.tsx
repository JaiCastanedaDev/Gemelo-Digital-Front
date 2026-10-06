import { screen, waitFor } from '@testing-library/react';
import userEvent from '@testing-library/user-event';
import { StrictMode } from 'react';
import { describe, expect, it, vi } from 'vitest';
import { createTestServices, loginAs, renderInApp } from '../../test/renderApp';
import { TwinLoadError } from './model/twinErrors';
import { createStaticMappingSource } from './model/twinSources';
import Twin3DPage from './Twin3DPage';
import { TwinEnvironmentProvider, defaultTwinEnvironment, type TwinEnvironment } from './twinEnvironment';
import { createFakeTwinEngine, type FakeEngineOptions, type FakeTwinEngine } from './test/fakeTwinEngine';

const GUID_ACC = '0BWBFhgTRGPaWlSyhVgOes';
const mappingBody = {
  model_version: 'sample-1',
  mappings: [{ sensor_id: 'acc-t1-sotano', ifc_global_id: GUID_ACC, ifc_space: null, zone: 'Sótano Torre 1' }],
};

function twinEnv(overrides: Partial<TwinEnvironment> = {}, engineOptions: FakeEngineOptions = {}) {
  const engines: FakeTwinEngine[] = [];
  const env: TwinEnvironment = {
    ...defaultTwinEnvironment,
    webglSupported: () => true,
    engineFactory: async () => {
      const engine = createFakeTwinEngine(engineOptions);
      engines.push(engine);
      return engine;
    },
    modelSource: { version: 'sample-1', load: async () => new Uint8Array([1, 2, 3]) },
    mappingSource: createStaticMappingSource({ url: '/m.json', fetchFn: async () => Response.json(mappingBody) }),
    ...overrides,
  };
  return { env, engines };
}

async function renderTwin(env: TwinEnvironment, route = '/gemelo', who: 'admin' | 'residente' = 'admin') {
  const services = createTestServices();
  await loginAs(services, who);
  renderInApp(
    services,
    <TwinEnvironmentProvider value={env}>
      <Twin3DPage />
    </TwinEnvironmentProvider>,
    route,
  );
  return services;
}

describe('Gemelo 3D — carga y fallbacks', () => {
  it('carga el modelo, ubica los sensores y queda listo', async () => {
    const { env, engines } = twinEnv();
    await renderTwin(env);
    expect(screen.getByRole('heading', { name: 'Gemelo 3D', level: 1 })).toBeInTheDocument();
    const viewport = await screen.findByRole('img', { name: /Modelo 3D de las zonas comunes/ });
    await waitFor(() => expect(viewport).toHaveAttribute('data-twin-state', 'ready'));
    expect(engines).toHaveLength(1);
    expect(engines[0]?.calls.map((c) => c.method)).toEqual(expect.arrayContaining(['load', 'resolveElements']));
    expect(engines[0]?.last<string[]>('resolveElements')).toEqual([GUID_ACC]);
  });

  it('sin WebGL muestra el plan B con enlace a la tabla y no descarga nada', async () => {
    const modelLoad = vi.fn(async () => new Uint8Array());
    const { env, engines } = twinEnv({ webglSupported: () => false, modelSource: { version: 'sample-1', load: modelLoad } });
    await renderTwin(env);
    expect(await screen.findByText('El visor 3D no está disponible en este dispositivo')).toBeInTheDocument();
    expect(screen.getByRole('link', { name: 'Ver la tabla de sensores' })).toHaveAttribute('href', '/sensores');
    expect(modelLoad).not.toHaveBeenCalled();
    expect(engines).toHaveLength(0);
  });

  it('en pantalla angosta dice "Disponible en tablet o escritorio" y no descarga nada', async () => {
    vi.stubGlobal('matchMedia', (query: string) => ({ matches: false, media: query, addEventListener() {}, removeEventListener() {} }));
    const modelLoad = vi.fn(async () => new Uint8Array());
    const { env } = twinEnv({ modelSource: { version: 'sample-1', load: modelLoad } });
    await renderTwin(env);
    expect(await screen.findByText('Disponible en tablet o escritorio')).toBeInTheDocument();
    expect(modelLoad).not.toHaveBeenCalled();
    vi.unstubAllGlobals();
  });

  it('si falla la descarga muestra el error y "Reintentar" vuelve a cargar', async () => {
    let attempts = 0;
    const { env } = twinEnv({
      modelSource: {
        version: 'sample-1',
        load: async () => {
          attempts += 1;
          if (attempts === 1) throw new TwinLoadError('descarga', 'No se pudo descargar el modelo 3D.');
          return new Uint8Array([1]);
        },
      },
    });
    await renderTwin(env);
    expect(await screen.findByRole('alert')).toHaveTextContent('No se pudo descargar el modelo 3D.');
    expect(screen.getByRole('link', { name: 'Ver la tabla de sensores' })).toBeInTheDocument();
    await userEvent.click(screen.getByRole('button', { name: 'Reintentar' }));
    await waitFor(() => expect(screen.getByRole('img', { name: /Modelo 3D/ })).toHaveAttribute('data-twin-state', 'ready'));
    expect(attempts).toBe(2);
  });

  it('un IFC que el motor no puede procesar es un error de modelo, no una pantalla en blanco', async () => {
    const { env, engines } = twinEnv({}, { failLoad: true });
    await renderTwin(env);
    expect(await screen.findByRole('alert')).toHaveTextContent('El archivo del modelo 3D no se pudo procesar.');
    expect(engines[0]?.disposed).toBe(true);
  });

  it('si el mapa falla, el modelo se muestra igual y se avisa', async () => {
    const { env } = twinEnv({ mappingSource: { load: async () => { throw new TwinLoadError('mapa', 'x'); } } });
    await renderTwin(env);
    await waitFor(() => expect(screen.getByRole('img', { name: /Modelo 3D/ })).toHaveAttribute('data-twin-state', 'ready'));
    expect(screen.getByText(/No se pudo cargar el mapa de sensores/)).toBeInTheDocument();
  });

  it('desmontar libera el motor (también con StrictMode)', async () => {
    const { env, engines } = twinEnv();
    const services = createTestServices();
    await loginAs(services, 'admin');
    const { unmount } = renderInApp(
      services,
      <StrictMode>
        <TwinEnvironmentProvider value={env}>
          <Twin3DPage />
        </TwinEnvironmentProvider>
      </StrictMode>,
      '/gemelo',
    );
    await waitFor(() => expect(screen.getByRole('img', { name: /Modelo 3D/ })).toHaveAttribute('data-twin-state', 'ready'));
    unmount();
    await waitFor(() => expect(engines.every((e) => e.disposed)).toBe(true));
  });
});
