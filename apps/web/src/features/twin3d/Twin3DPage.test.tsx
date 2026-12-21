import { act, fireEvent, screen, waitFor, within } from '@testing-library/react';
import userEvent from '@testing-library/user-event';
import { http, HttpResponse } from 'msw';
import { StrictMode } from 'react';
import { afterEach, describe, expect, it, vi } from 'vitest';
import mapping from '../../../public/models/twin-mapping.sample-1.json';
import { resetDb } from '../../mocks/db';
import { emitMockAlert } from '../../mocks/emit';
import { server } from '../../mocks/server';
import { createTestServices, loginAs, renderInApp } from '../../test/renderApp';
import { TwinLoadError } from './model/twinErrors';
import { parseTwinMapping } from './model/twinMapping';
import { createStaticMappingSource } from './model/twinSources';
import Twin3DPage from './Twin3DPage';
import { TwinEnvironmentProvider, defaultTwinEnvironment, type TwinEnvironment, type TwinSources } from './twinEnvironment';
import { createFakeTwinEngine, type FakeEngineOptions, type FakeTwinEngine } from './test/fakeTwinEngine';

const GUID_ACC = '0BWBFhgTRGPaWlSyhVgOes';
const mappingBody = {
  model_version: 'sample-1',
  mappings: [{ sensor_id: 'acc-t1-sotano', ifc_global_id: GUID_ACC, ifc_space: null, zone: 'Sótano Torre 1' }],
};

/** Los tests describen las fuentes con `modelSource`/`mappingSource`; el entorno las entrega vía `sourcesFor`. */
type TwinEnvOverrides = Partial<Omit<TwinEnvironment, 'sourcesFor'>> & Partial<TwinSources>;

function twinEnv(overrides: TwinEnvOverrides = {}, engineOptions: FakeEngineOptions = {}) {
  const engines: FakeTwinEngine[] = [];
  const { modelSource, mappingSource, ...rest } = overrides;
  const sources: TwinSources = {
    modelSource: modelSource ?? { version: 'sample-1', load: async () => new Uint8Array([1, 2, 3]) },
    mappingSource: mappingSource ?? createStaticMappingSource({ url: '/m.json', fetchFn: async () => Response.json(mappingBody) }),
  };
  const env: TwinEnvironment = {
    ...defaultTwinEnvironment,
    webglSupported: () => true,
    engineFactory: async () => {
      const engine = createFakeTwinEngine(engineOptions);
      engines.push(engine);
      return engine;
    },
    sourcesFor: () => sources,
    ...rest,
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
  afterEach(() => vi.unstubAllGlobals());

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
    expect(engines.filter((e) => !e.disposed)).toHaveLength(1);
    unmount();
    await waitFor(() => expect(engines.every((e) => e.disposed)).toBe(true));
    expect(engines.length).toBeGreaterThan(0);
    expect(engines.filter((e) => !e.disposed)).toHaveLength(0);
  });

  it('el aviso de carga es hermano (no hijo) del role="img" para que se anuncie', async () => {
    let release: (bytes: Uint8Array) => void = () => {};
    const { env } = twinEnv({
      modelSource: { version: 'sample-1', load: () => new Promise<Uint8Array>((resolve) => { release = resolve; }) },
    });
    await renderTwin(env);
    const viewport = await screen.findByRole('img', { name: /Modelo 3D de las zonas comunes/ });
    const status = screen.getByRole('status');
    expect(viewport).toHaveAttribute('data-twin-state', 'loading');
    expect(viewport).not.toContainElement(status);
    release(new Uint8Array([1]));
    await waitFor(() => expect(viewport).toHaveAttribute('data-twin-state', 'ready'));
  });

  it('al ensanchar la pantalla otra vez se crea un motor nuevo y el anterior queda liberado', async () => {
    let wide = true;
    const listeners = new Set<() => void>();
    vi.stubGlobal('matchMedia', (query: string) => ({
      get matches() { return wide; },
      media: query,
      addEventListener: (_: string, l: () => void) => listeners.add(l),
      removeEventListener: (_: string, l: () => void) => listeners.delete(l),
    }));
    const { env, engines } = twinEnv();
    await renderTwin(env);
    await waitFor(() => expect(screen.getByRole('img', { name: /Modelo 3D/ })).toHaveAttribute('data-twin-state', 'ready'));
    wide = false;
    act(() => listeners.forEach((l) => l()));
    expect(await screen.findByText('Disponible en tablet o escritorio')).toBeInTheDocument();
    expect(engines[0]?.disposed).toBe(true);
    wide = true;
    act(() => listeners.forEach((l) => l()));
    await waitFor(() => expect(screen.getByRole('img', { name: /Modelo 3D/ })).toHaveAttribute('data-twin-state', 'ready'));
    expect(engines).toHaveLength(2);
    expect(engines[0]?.disposed).toBe(true);
    expect(engines[1]?.disposed).toBe(false);
  });
});

const fullEnv = (engineOptions: FakeEngineOptions = {}) =>
  twinEnv({ mappingSource: { load: async () => parseTwinMapping(mapping) } }, engineOptions);
const guidOf = (sensorId: string) => mapping.mappings.find((m) => m.sensor_id === sensorId)?.ifc_global_id ?? '';

type Snapshot = Map<string, string>;
const statusCalls = (engine: FakeTwinEngine | undefined) => engine?.calls.filter((c) => c.method === 'setStatuses') ?? [];
const lastStatuses = (engine: FakeTwinEngine | undefined) => engine?.last<Snapshot>('setStatuses');
/** Último pintado ya definitivo: sensores ubicados y ninguno en UNKNOWN (alertas cargadas). */
const settled = (engine: FakeTwinEngine | undefined) => {
  const last = lastStatuses(engine);
  expect(last?.size).toBe(22);
  expect([...(last?.values() ?? [])]).not.toContain('UNKNOWN');
  return last as Snapshot;
};

describe('Gemelo 3D — estados en el modelo', () => {
  it('colorea cada sensor según su estado (escenario crítico)', async () => {
    resetDb('critico');
    const { env, engines } = fullEnv();
    await renderTwin(env);
    await waitFor(() => {
      const entries = settled(engines[0]);
      expect(entries.get(guidOf('acc-t1-sotano'))).toBe('CRITICAL');
      expect(entries.get(guidOf('crack-t2-cubierta'))).toBe('WARNING');
      expect(entries.get(guidOf('incl-t2-sotano'))).toBe('OFFLINE');
      expect(entries.get(guidOf('co2-gym'))).toBe('INFO');
      expect(entries.get(guidOf('water-main'))).toBe('OK');
    });
    const viewport = screen.getByRole('img', { name: /Modelo 3D/ });
    await waitFor(() =>
      expect(JSON.parse(viewport.getAttribute('data-status-counts') ?? '{}')).toEqual({
        CRITICAL: 1, WARNING: 1, INFO: 2, OK: 17, OFFLINE: 1, UNKNOWN: 0,
      }),
    );
    expect(viewport).toHaveAttribute('data-located-sensors', '22');
  });

  it('con las alertas caídas nada se pinta como Normal: UNKNOWN y OFFLINE, con aviso', async () => {
    resetDb('critico');
    server.use(http.get('*/api/v1/alerts', () => HttpResponse.json({ error: 'x' }, { status: 500 })));
    const { env, engines } = fullEnv();
    await renderTwin(env);
    expect(await screen.findByRole('alert', undefined, { timeout: 5000 })).toHaveTextContent('No pudimos cargar las alertas');
    await waitFor(() => expect(lastStatuses(engines[0])?.size).toBe(22));
    const entries = lastStatuses(engines[0])!;
    expect([...entries.values()].filter((k) => k === 'OK')).toHaveLength(0);
    expect(entries.get(guidOf('incl-t2-sotano'))).toBe('OFFLINE');
    expect(entries.get(guidOf('acc-t1-sotano'))).toBe('UNKNOWN');
    expect(screen.getByRole('list', { name: 'Leyenda' })).toHaveTextContent('Estado no disponible');
  });

  it('se recolorea al llegar una alerta, sin recargar el modelo', async () => {
    resetDb('sano');
    const { env, engines } = fullEnv();
    await renderTwin(env);
    await waitFor(() => expect([...settled(engines[0]).values()]).not.toContain('CRITICAL'));
    const loads = engines[0]!.calls.filter((c) => c.method === 'load').length;
    emitMockAlert({ level: 'CRITICAL' });
    await waitFor(() => expect([...settled(engines[0]).values()]).toContain('CRITICAL'));
    expect(engines[0]!.calls.filter((c) => c.method === 'load')).toHaveLength(loads);
  });

  it('no vuelve a pintar si el estado no cambió (el tick de 30 s no reaplica colores)', async () => {
    vi.useFakeTimers({ toFake: ['setInterval', 'clearInterval', 'Date'] });
    try {
      resetDb('sano');
      const { env, engines } = fullEnv();
      await renderTwin(env);
      await vi.waitFor(() => settled(engines[0]));
      const before = statusCalls(engines[0]).length;
      await vi.advanceTimersByTimeAsync(65_000);
      expect(statusCalls(engines[0])).toHaveLength(before);
    } finally {
      vi.useRealTimers();
    }
  });
});

describe('Gemelo 3D — interacciones', () => {
  afterEach(() => vi.unstubAllGlobals());
  type Vis = { storeyId: string | null; hiddenGuids: Set<string> };
  const focusCall = (engine: FakeTwinEngine | undefined) => engine?.calls.find((c) => c.method === 'focus' && c.args[0] !== null);

  it('aislar un piso lo pasa al motor y lo refleja en la URL', async () => {
    const { env, engines } = fullEnv();
    await renderTwin(env);
    await waitFor(() => expect(engines[0]?.last('setVisibility')).toBeDefined());
    const toolbar = screen.getByRole('group', { name: 'Piso' });
    expect(within(toolbar).getByRole('button', { name: 'Todos los pisos' })).toHaveAttribute('aria-pressed', 'true');
    await userEvent.click(within(toolbar).getByRole('button', { name: 'Piso 1' }));
    await waitFor(() => expect(engines[0]?.last<Vis>('setVisibility')?.storeyId).toBe('piso-1'));
    expect(within(toolbar).getByRole('button', { name: 'Piso 1' })).toHaveAttribute('aria-pressed', 'true');
    await userEvent.click(within(toolbar).getByRole('button', { name: 'Todos los pisos' }));
    await waitFor(() => expect(engines[0]?.last<Vis>('setVisibility')?.storeyId).toBeNull());
  });

  it('un ?piso= que no existe en el modelo se ignora', async () => {
    const { env, engines } = fullEnv();
    await renderTwin(env, '/gemelo?piso=torre-9');
    await waitFor(() => expect(engines[0]?.last('setVisibility')).toBeDefined());
    expect(engines[0]?.last<Vis>('setVisibility')?.storeyId).toBeNull();
  });

  it('filtrar por categoría oculta los sensores de las demás', async () => {
    const { env, engines } = fullEnv();
    await renderTwin(env);
    await waitFor(() => expect(engines[0]?.last('setVisibility')).toBeDefined());
    await userEvent.selectOptions(screen.getByRole('combobox', { name: 'Categoría' }), 'comfort');
    await waitFor(() => {
      const visibility = engines[0]!.last<Vis>('setVisibility')!;
      expect(visibility.hiddenGuids.size).toBe(17); // 12 estructurales + 5 de consumo
      expect(visibility.hiddenGuids.has(guidOf('co2-gym'))).toBe(false);
      expect(visibility.hiddenGuids.has(guidOf('water-main'))).toBe(true);
    });
  });

  it('?sensor= enfoca la cámara en el sensor, con pulso, y abre su panel', async () => {
    const { env, engines } = fullEnv();
    await renderTwin(env, '/gemelo?sensor=acc-t1-sotano');
    const panel = await screen.findByRole('complementary', { name: 'Detalle del sensor' });
    expect(await within(panel).findByRole('heading', { name: 'Acelerómetro Sótano Torre 1' })).toBeInTheDocument();
    await waitFor(() => expect(focusCall(engines[0])?.args).toEqual([guidOf('acc-t1-sotano'), { pulse: true, animate: true }]));
  });

  it('con prefers-reduced-motion no hay pulso ni animación de cámara', async () => {
    vi.stubGlobal('matchMedia', (query: string) => ({
      matches: query.includes('prefers-reduced-motion') || query.includes('min-width'),
      media: query,
      addEventListener() {},
      removeEventListener() {},
    }));
    const { env, engines } = fullEnv();
    await renderTwin(env, '/gemelo?sensor=acc-t1-sotano');
    await waitFor(() => expect(focusCall(engines[0])?.args[1]).toEqual({ pulse: false, animate: false }));
  });

  it('un sensor real sin ubicación en el modelo avisa y abre el panel igual', async () => {
    const partial = parseTwinMapping({ model_version: 'sample-1', mappings: mapping.mappings.filter((m) => m.sensor_id !== 'water-main') });
    const { env, engines } = twinEnv({ mappingSource: { load: async () => partial } });
    await renderTwin(env, '/gemelo?sensor=water-main');
    expect(await screen.findByText('Este sensor no tiene ubicación en el modelo 3D.')).toBeInTheDocument();
    expect(await screen.findByRole('complementary', { name: 'Detalle del sensor' })).toBeInTheDocument();
    expect(focusCall(engines[0])).toBeUndefined();
  });

  it('un ?sensor= malicioso no rompe el visor', async () => {
    const { env } = fullEnv();
    await renderTwin(env, '/gemelo?sensor=%3Cscript%3E');
    await waitFor(() => expect(screen.getByRole('img', { name: /Modelo 3D/ })).toHaveAttribute('data-twin-state', 'ready'));
    expect(screen.queryByRole('complementary', { name: 'Detalle del sensor' })).not.toBeInTheDocument();
  });

  it('un ?sensor= inexistente muestra "No encontramos este sensor."', async () => {
    const { env } = fullEnv();
    await renderTwin(env, '/gemelo?sensor=no-existe');
    expect(await screen.findByText('No encontramos este sensor.')).toBeInTheDocument();
  });

  it('un clic sobre un sensor en el 3D abre su panel; un arrastre no selecciona', async () => {
    const { env, engines } = fullEnv({ pickResult: guidOf('co2-gym') });
    await renderTwin(env);
    const viewport = await screen.findByRole('img', { name: /Modelo 3D/ });
    await waitFor(() => expect(viewport).toHaveAttribute('data-twin-state', 'ready'));
    fireEvent.pointerDown(viewport, { clientX: 10, clientY: 10, button: 0 });
    fireEvent.pointerUp(viewport, { clientX: 80, clientY: 10, button: 0 });
    expect(engines[0]?.calls.some((c) => c.method === 'pick')).toBe(false);
    fireEvent.pointerDown(viewport, { clientX: 100, clientY: 120, button: 0 });
    fireEvent.pointerUp(viewport, { clientX: 101, clientY: 121, button: 0 });
    await waitFor(() => expect(engines[0]?.calls.find((c) => c.method === 'pick')?.args).toEqual([101, 121]));
    const panel = await screen.findByRole('complementary', { name: 'Detalle del sensor' });
    expect(await within(panel).findByRole('heading', { name: 'CO₂ Gimnasio' })).toBeInTheDocument();
  });

  it('cambiar de piso en ráfaga deja el último pedido (sin carreras)', async () => {
    const { env, engines } = fullEnv();
    await renderTwin(env);
    await waitFor(() => expect(engines[0]?.last('setVisibility')).toBeDefined());
    const toolbar = screen.getByRole('group', { name: 'Piso' });
    await userEvent.click(within(toolbar).getByRole('button', { name: 'Sótano' }));
    await userEvent.click(within(toolbar).getByRole('button', { name: 'Cubierta' }));
    await userEvent.click(within(toolbar).getByRole('button', { name: 'Piso 1' }));
    await waitFor(() => expect(engines[0]?.last<Vis>('setVisibility')?.storeyId).toBe('piso-1'));
  });
});

describe('Gemelo 3D — equivalente accesible y robustez', () => {
  it('la lista de sensores es el equivalente por teclado: abre el detalle y respeta la categoría', async () => {
    resetDb('critico');
    const { env } = fullEnv();
    await renderTwin(env);
    const list = await screen.findByRole('list', { name: 'Sensores en el modelo' });
    await waitFor(() => expect(within(list).getAllByRole('listitem')).toHaveLength(22));
    await userEvent.click(within(list).getByRole('button', { name: /Acelerómetro Sótano Torre 1/ }));
    expect(await screen.findByRole('complementary', { name: 'Detalle del sensor' })).toBeInTheDocument();
    await userEvent.selectOptions(screen.getByRole('combobox', { name: 'Categoría' }), 'comfort');
    await waitFor(() => expect(within(list).getAllByRole('listitem')).toHaveLength(5));
  });

  it('lista los sensores sin ubicación con su motivo', async () => {
    const partial = parseTwinMapping({
      model_version: 'sample-1',
      mappings: mapping.mappings.filter((m) => m.sensor_id !== 'water-main'),
    });
    const { env } = twinEnv({ mappingSource: { load: async () => partial } });
    await renderTwin(env);
    await userEvent.click(await screen.findByText('Sin ubicación en el modelo (1)'));
    expect(screen.getByRole('button', { name: /Medidor acueducto principal/ })).toBeInTheDocument();
    expect(screen.getByText('Sin entrada en el mapa')).toBeInTheDocument();
  });

  it('un GlobalId que no existe en el modelo cae en "Sin ubicación" con el motivo correcto', async () => {
    const { env } = fullEnv({ foundGuids: new Set([guidOf('co2-gym')]) });
    await renderTwin(env);
    const summary = await screen.findByText('Sin ubicación en el modelo (21)');
    await userEvent.click(summary);
    expect(screen.getAllByText('El elemento no existe en el modelo').length).toBeGreaterThan(0);
  });

  it('un mapa de otra versión del modelo avisa y no ubica ninguno', async () => {
    const other = parseTwinMapping({ ...mapping, model_version: 'sample-9' });
    const { env, engines } = twinEnv({ mappingSource: { load: async () => other } });
    await renderTwin(env);
    expect(await screen.findByText('El mapa de sensores no corresponde a esta versión del modelo 3D.')).toBeInTheDocument();
    await waitFor(() => expect(engines[0]?.calls.some((c) => c.method === 'load')).toBe(true));
    expect(screen.getByRole('img', { name: /Modelo 3D/ })).toHaveAttribute('data-located-sensors', '0');
  });

  it('si se pierde el contexto WebGL aparece el error con "Reintentar" y el visor se reconstruye', async () => {
    const { env, engines } = fullEnv();
    await renderTwin(env);
    await waitFor(() => expect(screen.getByRole('img', { name: /Modelo 3D/ })).toHaveAttribute('data-twin-state', 'ready'));
    act(() => engines[0]?.loseContext());
    expect(await screen.findByRole('alert')).toHaveTextContent('Se perdió el contexto gráfico del visor 3D.');
    expect(engines[0]?.disposed).toBe(true); // liberado en cuanto aparece el error, antes de Reintentar
    await userEvent.click(screen.getByRole('button', { name: 'Reintentar' }));
    await waitFor(() => expect(engines).toHaveLength(2));
    expect(engines[0]?.disposed).toBe(true);
  });
});

describe('Gemelo 3D — sensores, visibilidad y mapa (ronda final)', () => {
  const ready = () => waitFor(() => expect(screen.getByRole('img', { name: /Modelo 3D/ })).toHaveAttribute('data-twin-state', 'ready'));

  it('si GET /sensors falla avisa con alerta y Reintentar, sin lista vacía', async () => {
    server.use(http.get('*/api/v1/sensors', () => HttpResponse.json({}, { status: 500 })));
    const { env } = fullEnv();
    await renderTwin(env);
    await ready();
    expect(await screen.findByText('No pudimos cargar los sensores.', undefined, { timeout: 8000 })).toBeInTheDocument();
    expect(screen.queryByRole('list', { name: 'Sensores en el modelo' })).not.toBeInTheDocument();
    expect(screen.getByRole('button', { name: 'Reintentar' })).toBeInTheDocument();
  });

  it('mientras los sensores cargan dice "Cargando sensores…" y no muestra la lista', async () => {
    let release: () => void = () => {};
    const gate = new Promise<void>((resolve) => { release = resolve; });
    server.use(
      http.get('*/api/v1/sensors', async () => {
        await gate;
        return HttpResponse.json({ data: [], next_cursor: null });
      }),
    );
    const { env } = fullEnv();
    await renderTwin(env);
    await ready();
    expect(await screen.findByRole('status', { name: 'Estado de la carga de sensores' })).toHaveTextContent('Cargando sensores…');
    expect(screen.queryByRole('list', { name: 'Sensores en el modelo' })).not.toBeInTheDocument();
    release();
  });

  it('expone cuántos elementos quedan visibles al aislar un piso y al volver a todos', async () => {
    const { env } = fullEnv({ totalItems: 90 });
    await renderTwin(env);
    const viewport = await screen.findByRole('img', { name: /Modelo 3D/ });
    await waitFor(() => expect(viewport).toHaveAttribute('data-total-items', '90'));
    expect(viewport).toHaveAttribute('data-visible-items', '90');
    const toolbar = screen.getByRole('group', { name: 'Piso' });
    await userEvent.click(within(toolbar).getByRole('button', { name: 'Piso 1' }));
    await waitFor(() => expect(viewport).toHaveAttribute('data-visible-items', '30'));
    await userEvent.click(within(toolbar).getByRole('button', { name: 'Todos los pisos' }));
    await waitFor(() => expect(viewport).toHaveAttribute('data-visible-items', '90'));
  });

  it('una entrada del mapa sin GlobalId dice "Sin elemento asignado en el mapa"', async () => {
    const nulled = parseTwinMapping({
      model_version: 'sample-1',
      mappings: mapping.mappings.map((m) => (m.sensor_id === 'water-main' ? { ...m, ifc_global_id: null } : m)),
    });
    const { env } = twinEnv({ mappingSource: { load: async () => nulled } });
    await renderTwin(env);
    await userEvent.click(await screen.findByText('Sin ubicación en el modelo (1)'));
    expect(screen.getAllByText('Sin elemento asignado en el mapa')).toHaveLength(1);
  });

  it('un filtro de categoría sin sensores muestra "Sin sensores en esta categoría."', async () => {
    const onlyStructural = parseTwinMapping({
      model_version: 'sample-1',
      mappings: mapping.mappings.filter((m) => m.sensor_id === 'acc-t1-sotano'),
    });
    const { env } = twinEnv({ mappingSource: { load: async () => onlyStructural } });
    await renderTwin(env);
    await ready();
    await userEvent.selectOptions(await screen.findByRole('combobox', { name: 'Categoría' }), 'comfort');
    expect(await screen.findByText('Sin sensores en esta categoría.')).toBeInTheDocument();
  });
});
