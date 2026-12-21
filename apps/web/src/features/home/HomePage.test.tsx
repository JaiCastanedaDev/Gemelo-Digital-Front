import { fireEvent, screen, within } from '@testing-library/react';
import { HttpResponse, http } from 'msw';
import { describe, expect, it } from 'vitest';
import { resetDb } from '../../mocks/db';
import { server } from '../../mocks/server';
import { createTestServices, loginAs, renderApp } from '../../test/renderApp';

async function scoreRegion() {
  return within(await screen.findByRole('region', { name: 'Salud del edificio' }));
}

describe('HomePage', () => {
  it('escenario sano: puntaje, banda y desglose', async () => {
    const services = createTestServices();
    await loginAs(services, 'admin');
    renderApp(services, '/');
    const region = await scoreRegion();
    expect(await region.findByText('96')).toBeInTheDocument();
    expect(region.getByText('Buen estado')).toBeInTheDocument();
    expect(region.getByText('−4 · 2 alertas informativas')).toBeInTheDocument();
    expect(screen.queryByRole('region', { name: 'Alertas críticas sin revisar' })).not.toBeInTheDocument();
  });

  it('escenario crítico: banner con enlace directo a la alerta', async () => {
    resetDb('critico');
    const services = createTestServices();
    await loginAs(services, 'admin');
    renderApp(services, '/');
    const banner = await screen.findByRole('region', { name: 'Alertas críticas sin revisar' });
    expect(within(banner).getByText('1 alerta crítica sin revisar')).toBeInTheDocument();
    expect(within(banner).getByRole('link', { name: 'Ver alerta' })).toHaveAttribute(
      'href',
      expect.stringMatching(/^\/alertas\?alerta=alrt-\d{8}-00004$/),
    );
    const icon = banner.querySelector('[data-severity]');
    expect(icon).toHaveAttribute('data-severity', 'CRITICAL');
    const region = await scoreRegion();
    expect(await region.findByText('56')).toBeInTheDocument();
    expect(region.getByText('Requiere atención')).toBeInTheDocument();
  });

  it('el administrador ve sensores en línea y sin datos; el residente no', async () => {
    resetDb('critico');
    const admin = createTestServices();
    await loginAs(admin, 'admin');
    const { unmount } = renderApp(admin, '/');
    expect(await screen.findByText('Sensores sin datos')).toBeInTheDocument();
    unmount();

    const residente = createTestServices();
    await loginAs(residente, 'residente');
    renderApp(residente, '/');
    await scoreRegion();
    expect(await screen.findByText('Alertas críticas')).toBeInTheDocument();
    expect(screen.queryByText('Sensores sin datos')).not.toBeInTheDocument();
  });

  it('el residente no ve el conteo ni los puntos de sensores sin datos en el desglose', async () => {
    resetDb('critico');
    const services = createTestServices();
    await loginAs(services, 'residente');
    renderApp(services, '/');
    const region = await scoreRegion();
    expect(await region.findByText('sensores sin datos')).toBeInTheDocument();
    const text = screen.getByRole('region', { name: 'Salud del edificio' }).textContent ?? '';
    expect(text).not.toMatch(/\d+\s+sensor(es)?\s+sin datos/);
    expect(text).not.toContain('−5 · ');
  });

  it('el residente no ve cuántos sensores están caídos en el escenario caído', async () => {
    resetDb('caido');
    const services = createTestServices();
    await loginAs(services, 'residente');
    renderApp(services, '/');
    const region = await scoreRegion();
    expect(await region.findByText('sensores sin datos')).toBeInTheDocument();
    const text = screen.getByRole('region', { name: 'Salud del edificio' }).textContent ?? '';
    expect(text).not.toContain('−30');
    expect(text).not.toContain('6 sensores');
  });

  it('el administrador sigue viendo el conteo y los puntos de sensores sin datos', async () => {
    resetDb('caido');
    const services = createTestServices();
    await loginAs(services, 'admin');
    renderApp(services, '/');
    const region = await scoreRegion();
    expect(await region.findByText('−30 · 6 sensores sin datos')).toBeInTheDocument();
  });

  it('la tarjeta "Sensores en línea" no se pinta como normal si hay sensores sin datos', async () => {
    resetDb('caido');
    const services = createTestServices();
    await loginAs(services, 'admin');
    renderApp(services, '/');
    const label = await screen.findByText('Sensores en línea');
    expect(label.closest('[data-tone]')).toHaveAttribute('data-tone', 'WARNING');
  });

  it('la tarjeta "Sensores en línea" es normal cuando todos reportan', async () => {
    const services = createTestServices();
    await loginAs(services, 'admin');
    renderApp(services, '/');
    const label = await screen.findByText('Sensores en línea');
    expect(label.closest('[data-tone]')).toHaveAttribute('data-tone', 'OK');
  });

  it('acota un puntaje inválido del backend', async () => {
    server.use(
      http.get('*/api/v1/dashboard/general', () =>
        HttpResponse.json({
          health_score: -20,
          alerts_summary: { CRITICAL: 5, WARNING: 0, INFO: 0, total: 5 },
          sensors: { total: 1, online: 1, offline: 0 },
          generated_at: new Date().toISOString(),
        }),
      ),
    );
    const services = createTestServices();
    await loginAs(services, 'admin');
    renderApp(services, '/');
    const region = await scoreRegion();
    expect(await region.findByText('0')).toBeInTheDocument();
    expect(region.getByText('Atención prioritaria')).toBeInTheDocument();
  });

  it('con varias alertas críticas sin revisar el título va en plural y conserva el color de severidad', async () => {
    resetDb('critico');
    server.use(
      http.get('*/api/v1/alerts', () =>
        HttpResponse.json({
          count: 2,
          data: [
            {
              alert_id: 'alrt-20261101-00001',
              building_id: 'edificio-1',
              sensor_id: 'acc-t1-sotano',
              level: 'CRITICAL',
              category: 'structural',
              message: 'Primera alerta crítica',
              timestamp: new Date().toISOString(),
              acknowledged: false,
              value_triggered: null,
              threshold_configured: null,
              occurrence_count: 1,
              acknowledged_by: null,
              acknowledged_at: null,
            },
            {
              alert_id: 'alrt-20261101-00002',
              building_id: 'edificio-1',
              sensor_id: 'water-main',
              level: 'CRITICAL',
              category: 'consumption',
              message: 'Segunda alerta crítica',
              timestamp: new Date().toISOString(),
              acknowledged: false,
              value_triggered: null,
              threshold_configured: null,
              occurrence_count: 1,
              acknowledged_by: null,
              acknowledged_at: null,
            },
          ],
        }),
      ),
    );
    const services = createTestServices();
    await loginAs(services, 'admin');
    renderApp(services, '/');
    const banner = await screen.findByRole('region', { name: 'Alertas críticas sin revisar' });
    expect(within(banner).getByText('2 alertas críticas sin revisar')).toBeInTheDocument();
    expect(within(banner).getByRole('link', { name: 'Ver alertas' })).toHaveAttribute(
      'href',
      '/alertas?nivel=CRITICAL&acusada=false',
    );
    const icon = banner.querySelector('[data-severity]');
    expect(icon).toHaveAttribute('data-severity', 'CRITICAL');
  });

  it('el anillo de salud refleja el puntaje en su stroke-dashoffset', async () => {
    const services = createTestServices();
    await loginAs(services, 'admin');
    renderApp(services, '/');
    const region = await scoreRegion();
    await region.findByText('96');
    const regionEl = screen.getByRole('region', { name: 'Salud del edificio' });
    const ring = regionEl.querySelector('circle[data-ring="value"]');
    expect(ring).not.toBeNull();
    // puntaje 96/100 sobre una circunferencia de 314: offset = 314 * (1 - 96/100) ≈ 12.56
    expect(Number(ring!.getAttribute('stroke-dashoffset'))).toBeCloseTo(314 * (1 - 96 / 100), 1);
  });

  it('marca el puntaje como desactualizado si generated_at es antiguo', async () => {
    server.use(
      http.get('*/api/v1/dashboard/general', () =>
        HttpResponse.json({
          health_score: 100,
          alerts_summary: { CRITICAL: 0, WARNING: 0, INFO: 0, total: 0 },
          sensors: { total: 1, online: 1, offline: 0 },
          generated_at: new Date(Date.now() - 10 * 60_000).toISOString(),
        }),
      ),
    );
    const services = createTestServices();
    await loginAs(services, 'admin');
    renderApp(services, '/');
    const region = await scoreRegion();
    expect(await region.findByText('Dato desactualizado')).toBeInTheDocument();
  });
});

describe('HomePage por torre', () => {
  it('en el conjunto muestra una miniatura por torre y al pulsarla selecciona esa torre', async () => {
    const services = createTestServices();
    await loginAs(services, 'admin');
    renderApp(services, '/');
    expect(await screen.findByRole('heading', { name: 'Estado general · Conjunto' })).toBeInTheDocument();
    const mini = await screen.findByRole('button', { name: 'Ver Torre 2' });
    expect(screen.getByRole('button', { name: 'Ver Torre 1' })).toBeInTheDocument();
    fireEvent.click(mini);
    expect(await screen.findByRole('heading', { name: 'Estado general · Torre 2' })).toBeInTheDocument();
  });

  it('con una torre elegida dibuja sus 7 pisos y el puntaje de esa torre', async () => {
    resetDb('critico');
    const services = createTestServices();
    await loginAs(services, 'admin');
    renderApp(services, '/?torre=tower-2');
    expect(await screen.findByRole('heading', { name: 'Estado general · Torre 2' })).toBeInTheDocument();
    const building = await screen.findByRole('group', { name: 'Torre 2 por pisos' });
    expect(within(building).getAllByRole('button')).toHaveLength(7);
    expect(within(building).getByRole('button', { name: 'Cubierta: Advertencia' })).toBeInTheDocument();
    const region = await scoreRegion();
    // 100 − 10 (una advertencia) − 5 (un sensor sin datos) en la Torre 2.
    expect(await region.findByText('85')).toBeInTheDocument();
  });

  it('el residente también ve el edificio de la torre', async () => {
    const services = createTestServices();
    await loginAs(services, 'residente');
    renderApp(services, '/?torre=tower-1');
    expect(await screen.findByRole('group', { name: 'Torre 1 por pisos' })).toBeInTheDocument();
    expect(screen.queryByText('Sensores en línea')).not.toBeInTheDocument();
  });

  it('en zonas comunes no hay edificio sino la descripción de las zonas', async () => {
    const services = createTestServices();
    await loginAs(services, 'admin');
    renderApp(services, '/?torre=common');
    expect(await screen.findByRole('heading', { name: 'Estado general · Zonas comunes' })).toBeInTheDocument();
    expect(await screen.findByText('Zonas comunes del conjunto')).toBeInTheDocument();
    expect(screen.queryByRole('group', { name: /por pisos/ })).not.toBeInTheDocument();
  });

  it('lista las alertas activas de la selección con su torre', async () => {
    resetDb('critico');
    const services = createTestServices();
    await loginAs(services, 'admin');
    renderApp(services, '/');
    const section = await screen.findByRole('region', { name: 'Alertas activas' });
    expect(await within(section).findByText(/Aceleración superior al umbral/)).toBeInTheDocument();
    expect(within(section).getAllByText('Torre 1').length).toBeGreaterThan(0);
  });

  it('un conjunto sin torres conserva el título y no dibuja edificio', async () => {
    resetDb('sin-torres');
    const services = createTestServices();
    await loginAs(services, 'admin');
    renderApp(services, '/');
    expect(await screen.findByRole('heading', { name: 'Estado general' })).toBeInTheDocument();
    expect(screen.queryByRole('button', { name: /^Ver Torre/ })).not.toBeInTheDocument();
  });
});
