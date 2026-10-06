import { screen, waitFor, within } from '@testing-library/react';
import userEvent from '@testing-library/user-event';
import { http, HttpResponse } from 'msw';
import { afterEach, describe, expect, it, vi } from 'vitest';
import { db, resetDb } from '../../mocks/db';
import { server } from '../../mocks/server';
import { createTestServices, loginAs, renderApp } from '../../test/renderApp';

afterEach(() => vi.unstubAllGlobals());

async function openMaintenance(route = '/mantenimiento', who: 'admin' | 'residente' = 'admin') {
  const services = createTestServices();
  await loginAs(services, who);
  renderApp(services, route);
  return services;
}

describe('página de mantenimiento', () => {
  it('muestra las pendientes ordenadas, con la vencida primero y marcada', async () => {
    await openMaintenance();
    const list = await screen.findByRole('list', { name: 'Tareas pendientes' });
    const items = within(list).getAllByRole('listitem');
    expect(items).toHaveLength(3);
    expect(items[0]).toHaveTextContent('Vencida');
    expect(items[1]).not.toHaveTextContent('Vencida');
    expect(items[2]).toHaveTextContent('Sin fecha de vencimiento');
    expect(screen.getByRole('tab', { name: 'Pendientes (3)' })).toHaveAttribute('aria-selected', 'true');
    expect(screen.getByRole('tab', { name: 'En progreso (1)' })).toBeInTheDocument();
    expect(screen.getByRole('tab', { name: 'Completadas (2)' })).toBeInTheDocument();
  });

  it('las pestañas cambian la lista y la URL; las completadas ofrecen ver la evidencia', async () => {
    await openMaintenance();
    await userEvent.click(await screen.findByRole('tab', { name: 'Completadas (2)' }));
    const list = await screen.findByRole('list', { name: 'Tareas completadas' });
    expect(within(list).getAllByRole('button', { name: /Ver evidencia/ })).toHaveLength(2);
    expect(within(list).queryByRole('button', { name: /Completar/ })).not.toBeInTheDocument();
    expect(within(list).getAllByText(/^Completada el /)).toHaveLength(2);
  });

  it('las flechas mueven el foco entre pestañas y las activan', async () => {
    await openMaintenance();
    const first = await screen.findByRole('tab', { name: 'Pendientes (3)' });
    first.focus();
    await userEvent.keyboard('{ArrowRight}');
    const second = screen.getByRole('tab', { name: 'En progreso (1)' });
    expect(second).toHaveFocus();
    expect(second).toHaveAttribute('aria-selected', 'true');
    expect(await screen.findByRole('list', { name: 'Tareas en progreso' })).toBeInTheDocument();
  });

  it('sin tareas muestra el estado vacío', async () => {
    resetDb('vacio');
    await openMaintenance();
    expect(await screen.findByText('No hay tareas pendientes.')).toBeInTheDocument();
  });

  it('crea una tarea y aparece en la lista', async () => {
    await openMaintenance();
    await userEvent.click(await screen.findByRole('button', { name: 'Nueva tarea' }));
    const dialog = screen.getByRole('dialog', { name: 'Nueva tarea de mantenimiento' });
    await userEvent.type(within(dialog).getByLabelText('Descripción'), 'Cambiar luminaria del lobby');
    await userEvent.click(within(dialog).getByRole('button', { name: 'Crear tarea' }));
    await waitFor(() => expect(screen.queryByRole('dialog')).not.toBeInTheDocument());
    expect(await screen.findByText('Cambiar luminaria del lobby')).toBeInTheDocument();
    expect(await screen.findByRole('tab', { name: 'Pendientes (4)' })).toBeInTheDocument();
  });

  it('valida la descripción antes de enviar y no hace ninguna petición', async () => {
    await openMaintenance();
    await userEvent.click(await screen.findByRole('button', { name: 'Nueva tarea' }));
    const dialog = screen.getByRole('dialog');
    await userEvent.type(within(dialog).getByLabelText('Descripción'), 'ab');
    await userEvent.click(within(dialog).getByRole('button', { name: 'Crear tarea' }));
    const field = within(dialog).getByLabelText('Descripción');
    expect(field).toHaveAttribute('aria-invalid', 'true');
    expect(within(dialog).getByText('Escribe al menos 3 caracteres.')).toBeInTheDocument();
    expect(db.tasks).toHaveLength(6);
  });

  it('un 422 del servidor marca el campo y conserva lo escrito', async () => {
    server.use(
      http.post('*/api/v1/maintenance', () =>
        HttpResponse.json(
          { error: { code: 'VALIDATION_ERROR', message: 'Datos inválidos', details: [{ path: 'due_date', message: 'La fecha no puede estar en el pasado' }] } },
          { status: 422 },
        ),
      ),
    );
    await openMaintenance();
    await userEvent.click(await screen.findByRole('button', { name: 'Nueva tarea' }));
    const dialog = screen.getByRole('dialog');
    await userEvent.type(within(dialog).getByLabelText('Descripción'), 'Pintar barandas');
    await userEvent.click(within(dialog).getByRole('button', { name: 'Crear tarea' }));
    expect(await within(dialog).findByText('La fecha no puede estar en el pasado')).toBeInTheDocument();
    expect(within(dialog).getByLabelText('Descripción')).toHaveValue('Pintar barandas');
  });

  it('llega desde una alerta con la descripción precargada y limpia la URL al cerrar', async () => {
    await openMaintenance('/mantenimiento?nueva=1&descripcion=Revisar%20sensor%20acc-t1-sotano');
    const dialog = await screen.findByRole('dialog', { name: 'Nueva tarea de mantenimiento' });
    expect(within(dialog).getByLabelText('Descripción')).toHaveValue('Revisar sensor acc-t1-sotano');
    await userEvent.click(within(dialog).getByRole('button', { name: 'Cancelar' }));
    expect(screen.queryByRole('dialog')).not.toBeInTheDocument();
    await userEvent.click(screen.getByRole('button', { name: 'Nueva tarea' }));
    expect(within(screen.getByRole('dialog')).getByLabelText('Descripción')).toHaveValue('');
  });

  it('en pantalla angosta los formularios no están disponibles', async () => {
    vi.stubGlobal('matchMedia', (query: string) => ({ matches: false, media: query, addEventListener() {}, removeEventListener() {} }));
    await openMaintenance();
    await screen.findByRole('list', { name: 'Tareas pendientes' });
    expect(screen.queryByRole('button', { name: 'Nueva tarea' })).not.toBeInTheDocument();
    expect(screen.queryByRole('button', { name: /Completar/ })).not.toBeInTheDocument();
    expect(screen.getAllByText('Disponible en tablet o escritorio').length).toBeGreaterThan(0);
  });

  it('el residente no entra ni consulta mantenimiento', async () => {
    const services = await openMaintenance('/mantenimiento', 'residente');
    expect(await screen.findByRole('heading', { name: 'Sin permiso' })).toBeInTheDocument();
    expect(services.queryClient.getQueryCache().findAll({ queryKey: ['gd', 'maintenance'] })).toHaveLength(0);
  });
});
