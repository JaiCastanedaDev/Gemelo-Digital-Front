import { screen, waitFor, within } from '@testing-library/react';
import userEvent from '@testing-library/user-event';
import { http, HttpResponse } from 'msw';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { server } from '../../mocks/server';
import { createTestServices, loginAs, renderApp } from '../../test/renderApp';

const downloads: Array<{ name: string; type: string }> = [];
vi.mock('../../ui/downloadBlob', () => ({
  downloadBlob: (blob: Blob, name: string) => downloads.push({ name, type: blob.type }),
}));

beforeEach(() => {
  downloads.length = 0;
  vi.useFakeTimers({ toFake: ['Date'] });
  vi.setSystemTime(new Date('2026-10-07T03:30:00Z')); // 6 oct en Bogotá
});
afterEach(() => {
  vi.useRealTimers();
  vi.unstubAllGlobals();
});

async function openReports(who: 'admin' | 'residente' = 'admin') {
  const services = createTestServices();
  await loginAs(services, who);
  renderApp(services, '/reportes');
  return services;
}

describe('página de reportes', () => {
  it('por defecto propone los últimos 30 días y descarga el PDF con su nombre', async () => {
    const requested: string[] = [];
    server.use(
      http.get('*/api/v1/reports/structural_health', ({ request }) => {
        requested.push(new URL(request.url).search);
        return new HttpResponse('%PDF-1.4 x', { headers: { 'Content-Type': 'application/pdf' } });
      }),
    );
    await openReports();
    const card = within(await screen.findByRole('region', { name: 'Salud estructural' }));
    expect(card.getByRole('radio', { name: 'Últimos 30 días' })).toBeChecked();
    await userEvent.click(card.getByRole('button', { name: 'Generar PDF' }));
    await waitFor(() => expect(downloads).toEqual([{ name: 'salud-estructural_2026-09-06_2026-10-06.pdf', type: 'application/pdf' }]));
    expect(requested).toEqual(['?desde=2026-09-06&hasta=2026-10-06']);
    expect(card.getByRole('status')).toHaveTextContent('Reporte descargado: salud-estructural_2026-09-06_2026-10-06.pdf');
  });

  it('mientras genera deshabilita el botón y no permite un segundo envío', async () => {
    let calls = 0;
    let release: () => void = () => {};
    server.use(
      http.get('*/api/v1/reports/structural_health', async () => {
        calls += 1;
        await new Promise<void>((resolve) => { release = resolve; });
        return new HttpResponse('%PDF-1.4 x', { headers: { 'Content-Type': 'application/pdf' } });
      }),
    );
    await openReports();
    const card = within(await screen.findByRole('region', { name: 'Salud estructural' }));
    await userEvent.dblClick(card.getByRole('button', { name: 'Generar PDF' }));
    const busy = await card.findByRole('button', { name: 'Generando…' });
    expect(busy).toBeDisabled();
    expect(card.getByRole('status')).toHaveTextContent('Generando el reporte…');
    release();
    await waitFor(() => expect(downloads).toHaveLength(1));
    expect(calls).toBe(1);
  });

  it('valida el rango personalizado: orden y que no pase de hoy', async () => {
    await openReports();
    const card = within(await screen.findByRole('region', { name: 'Salud estructural' }));
    await userEvent.click(card.getByRole('radio', { name: 'Personalizado' }));
    const desde = card.getByLabelText('Desde');
    const hasta = card.getByLabelText('Hasta');
    expect(hasta).toHaveAttribute('max', '2026-10-06');
    await userEvent.clear(desde);
    await userEvent.type(desde, '2026-10-05');
    await userEvent.clear(hasta);
    await userEvent.type(hasta, '2026-10-01');
    await userEvent.click(card.getByRole('button', { name: 'Generar PDF' }));
    expect(card.getByText('La fecha inicial debe ser anterior a la final.')).toBeInTheDocument();
    expect(hasta).toHaveAttribute('aria-invalid', 'true');
    await userEvent.clear(hasta);
    await userEvent.type(hasta, '2026-10-09');
    await userEvent.click(card.getByRole('button', { name: 'Generar PDF' }));
    expect(card.getByText('La fecha final no puede ser posterior a hoy.')).toBeInTheDocument();
    expect(downloads).toHaveLength(0);
  });

  it('si el servidor falla lo dice y se puede reintentar', async () => {
    server.use(http.get('*/api/v1/reports/structural_health', () => HttpResponse.json({ error: { code: 'X', message: 'x' } }, { status: 500 }), { once: true }));
    await openReports();
    const card = within(await screen.findByRole('region', { name: 'Salud estructural' }));
    await userEvent.click(card.getByRole('button', { name: 'Generar PDF' }));
    expect(await card.findByRole('alert')).toHaveTextContent('El servidor tuvo un problema');
    await userEvent.click(card.getByRole('button', { name: 'Reintentar' }));
    await waitFor(() => expect(downloads).toHaveLength(1));
  });

  it('si la respuesta no es un PDF no descarga nada', async () => {
    server.use(http.get('*/api/v1/reports/structural_health', () => HttpResponse.text('<html>')));
    await openReports();
    const card = within(await screen.findByRole('region', { name: 'Salud estructural' }));
    await userEvent.click(card.getByRole('button', { name: 'Generar PDF' }));
    expect(await card.findByRole('alert')).toHaveTextContent('El servidor no devolvió un PDF.');
    expect(downloads).toHaveLength(0);
  });

  it('acepta un tipo PDF con parámetros', async () => {
    server.use(
      http.get('*/api/v1/reports/structural_health', () => new HttpResponse('%PDF-1.4 x', { headers: { 'Content-Type': 'application/pdf; charset=binary' } })),
    );
    await openReports();
    const card = within(await screen.findByRole('region', { name: 'Salud estructural' }));
    await userEvent.click(card.getByRole('button', { name: 'Generar PDF' }));
    await waitFor(() => expect(downloads).toHaveLength(1));
  });

  it('el resumen muestra los días correctos de Bogotá (sin desfase)', async () => {
    await openReports();
    const card = within(await screen.findByRole('region', { name: 'Salud estructural' }));
    expect(card.getByText(/^Del 6 (?:de )?sep\w*\.? (?:de )?2026 al 6 (?:de )?oct\w*\.? (?:de )?2026$/i)).toBeInTheDocument();
  });

  it('el consumo mensual aparece como "Próximamente" sin controles activos', async () => {
    await openReports();
    const card = within(await screen.findByRole('region', { name: 'Consumo mensual' }));
    expect(card.getByText('Próximamente')).toBeInTheDocument();
    expect(card.queryByRole('button')).not.toBeInTheDocument();
  });

  it('en pantalla angosta el formulario no está disponible', async () => {
    vi.stubGlobal('matchMedia', (query: string) => ({ matches: false, media: query, addEventListener() {}, removeEventListener() {} }));
    await openReports();
    expect(await screen.findByText('Disponible en tablet o escritorio')).toBeInTheDocument();
    expect(screen.queryByRole('button', { name: 'Generar PDF' })).not.toBeInTheDocument();
  });

  it('el residente ve "Sin permiso" y no hace ninguna petición a /reports', async () => {
    let hits = 0;
    server.use(
      http.get('*/api/v1/reports/structural_health', () => {
        hits += 1;
        return new HttpResponse('%PDF');
      }),
    );
    await openReports('residente');
    expect(await screen.findByRole('heading', { name: 'Sin permiso' })).toBeInTheDocument();
    expect(hits).toBe(0);
  });
});
