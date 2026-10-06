import '@testing-library/jest-dom/vitest';
import { onlineManager } from '@tanstack/react-query';
import { cleanup, configure } from '@testing-library/react';
import { afterAll, afterEach, beforeAll, vi } from 'vitest';
import { resetDb } from '../mocks/db';
import { realtimeBus } from '../mocks/realtimeBus';
import { server } from '../mocks/server';
import { installXhrFormData } from './xhrFormData';

// Causa de los tests intermitentes: el primer render de cada página carga su chunk con `import()` perezoso y, con
// varios workers en paralelo (CI de 2 vCPU), Vite tarda más del 1 s por defecto de findBy*/waitFor en transformarlo.
// Solo se alarga la espera: las aserciones no cambian y un fallo real sigue fallando.
configure({ asyncUtilTimeout: 5000 });

// jsdom no dibuja canvas: en tests el cargador de ECharts nunca resuelve y se verifican opciones y alternativas de texto.
vi.mock('../ui/chart/echartsLoader', () => ({ loadECharts: () => new Promise(() => {}) }));

beforeAll(() => {
  server.listen({ onUnhandledRequest: 'error' });
  installXhrFormData(); // después de listen(): MSW sustituye XMLHttpRequest al arrancar
});
afterEach(() => {
  cleanup();
  // El onlineManager de TanStack es global: un test que dispara `offline` no debe contagiar a los siguientes.
  onlineManager.setOnline(true);
  server.resetHandlers();
  resetDb();
  realtimeBus.reset();
  window.sessionStorage.clear();
});
afterAll(() => server.close());
