import { screen } from '@testing-library/react';
import { describe, expect, it, vi } from 'vitest';
import { createTestServices, loginAs, renderApp } from '../test/renderApp';

const gate = vi.hoisted(() => {
  let open: () => void = () => undefined;
  const promise = new Promise<void>((resolve) => {
    open = resolve;
  });
  return { promise, open: () => open() };
});

// El chunk de la sección queda retenido hasta que la prueba lo libera: así el fallback es determinista.
vi.mock('../features/structural/StructuralPage', async () => {
  await gate.promise;
  return { StructuralPage: () => <h1>Estructural (cargada)</h1> };
});

describe('secciones diferidas', () => {
  it('muestran "Cargando la sección…" mientras llega el chunk y luego su contenido', async () => {
    const services = createTestServices();
    await loginAs(services, 'admin');
    renderApp(services, '/estructural');
    const fallback = await screen.findByText('Cargando la sección…');
    expect(fallback).toHaveAttribute('role', 'status');
    expect(screen.queryByRole('heading', { name: 'Estructural (cargada)' })).not.toBeInTheDocument();
    gate.open();
    expect(await screen.findByRole('heading', { name: 'Estructural (cargada)', level: 1 })).toBeInTheDocument();
    expect(screen.queryByText('Cargando la sección…')).not.toBeInTheDocument();
  });
});
