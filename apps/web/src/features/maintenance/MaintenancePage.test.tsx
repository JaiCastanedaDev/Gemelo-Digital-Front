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

  it('la fecha de cada tarea queda en su propia columna de tipo <time>', async () => {
    await openMaintenance();
    const list = await screen.findByRole('list', { name: 'Tareas pendientes' });
    const times = within(list).getAllByRole('listitem').map((item) => item.querySelector('time'));
    expect(times.every((t) => t !== null)).toBe(true);
    expect(times.some((t) => t!.textContent === 'Sin fecha de vencimiento')).toBe(true);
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

  it('Home y End saltan a la primera y última pestaña; las flechas dan la vuelta', async () => {
    await openMaintenance();
    const first = await screen.findByRole('tab', { name: 'Pendientes (3)' });
    first.focus();
    await userEvent.keyboard('{End}');
    expect(screen.getByRole('tab', { name: 'Completadas (2)' })).toHaveFocus();
    expect(screen.getByRole('tab', { name: 'Completadas (2)' })).toHaveAttribute('aria-selected', 'true');
    await userEvent.keyboard('{ArrowRight}');
    expect(screen.getByRole('tab', { name: 'Pendientes (3)' })).toHaveFocus();
    await userEvent.keyboard('{ArrowLeft}');
    expect(screen.getByRole('tab', { name: 'Completadas (2)' })).toHaveFocus();
    await userEvent.keyboard('{Home}');
    expect(screen.getByRole('tab', { name: 'Pendientes (3)' })).toHaveFocus();
    expect(screen.getByRole('tab', { name: 'Pendientes (3)' })).toHaveAttribute('aria-selected', 'true');
  });

  it('la pestaña activa apunta a un panel existente, enfocable', async () => {
    await openMaintenance();
    const tab = await screen.findByRole('tab', { name: 'Pendientes (3)' });
    const panel = screen.getByRole('tabpanel');
    expect(tab.getAttribute('aria-controls')).toBe(panel.id);
    expect(panel).toHaveAttribute('tabindex', '0');
    expect(panel).toHaveAccessibleName('Pendientes (3)');
    for (const other of screen.getAllByRole('tab')) {
      if (other !== tab) expect(other.hasAttribute('aria-controls')).toBe(false);
    }
  });

  it('muestra el vencimiento como día de calendario, sin correrlo por zona horaria', async () => {
    resetDb('vacio');
    db.tasks.push({ id: 'mt-9999', description: 'Revisar extintores', status: 'PENDING', due_date: '2026-10-06' });
    await openMaintenance();
    expect(await screen.findByText(/^Vence el 6 (de )?oct\.? (de )?2026$/)).toBeInTheDocument();
  });

  it('muestra el vencimiento cuando el backend lo envía como instante ISO', async () => {
    resetDb('vacio');
    db.tasks.push({ id: 'mt-9998', description: 'Limpiar tanque', status: 'PENDING', due_date: '2026-10-07T02:00:00Z' });
    await openMaintenance();
    expect(await screen.findByText(/^Vence el 6 (de )?oct.? (de )?2026$/)).toBeInTheDocument();
  });

  it('al cerrar el diálogo el foco vuelve a "Nueva tarea"', async () => {
    await openMaintenance();
    const button = await screen.findByRole('button', { name: 'Nueva tarea' });
    await userEvent.click(button);
    await userEvent.click(within(screen.getByRole('dialog')).getByRole('button', { name: 'Cancelar' }));
    await waitFor(() => expect(button).toHaveFocus());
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
    expect(field).toHaveFocus();
    expect(field).toHaveAccessibleDescription('Escribe al menos 3 caracteres.');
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
    const due = within(dialog).getByLabelText('Fecha de vencimiento (opcional)');
    expect(due).toHaveFocus();
    expect(due).toHaveAccessibleDescription('La fecha no puede estar en el pasado');
  });

  it('un error del servidor sin campos se anuncia con role="alert"', async () => {
    server.use(http.post('*/api/v1/maintenance', () => HttpResponse.json({ error: { code: 'X', message: 'x' } }, { status: 500 })));
    await openMaintenance();
    await userEvent.click(await screen.findByRole('button', { name: 'Nueva tarea' }));
    const dialog = screen.getByRole('dialog');
    await userEvent.type(within(dialog).getByLabelText('Descripción'), 'Pintar barandas');
    await userEvent.click(within(dialog).getByRole('button', { name: 'Crear tarea' }));
    expect(await within(dialog).findByRole('alert')).toHaveTextContent('El servidor tuvo un problema');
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
    vi.stubGlobal('matchMedia', (query: string) => ({ matches: false, media: query, onchange: null, addEventListener() {}, removeEventListener() {}, addListener() {}, removeListener() {}, dispatchEvent: () => false }));
    await openMaintenance();
    await screen.findByRole('list', { name: 'Tareas pendientes' });
    expect(screen.queryByRole('button', { name: 'Nueva tarea' })).not.toBeInTheDocument();
    expect(screen.queryByRole('button', { name: /Completar/ })).not.toBeInTheDocument();
    expect(screen.getAllByText('Disponible en tablet o escritorio').length).toBeGreaterThan(0);
  });

  it('completar una tarea la mueve a "Completadas" y deja ver su evidencia', async () => {
    URL.createObjectURL = vi.fn(() => 'blob:test/1');
    URL.revokeObjectURL = vi.fn();
    await openMaintenance();
    const list = await screen.findByRole('list', { name: 'Tareas pendientes' });
    await userEvent.click(within(list).getAllByRole('button', { name: /^Completar: / })[1]!);
    const dialog = within(screen.getByRole('dialog', { name: 'Completar tarea' }));
    await userEvent.upload(dialog.getByLabelText(/^Evidencia/), new File([new Uint8Array(8)], 'foto.png', { type: 'image/png' }));
    await userEvent.click(dialog.getByRole('button', { name: 'Completar tarea' }));
    await waitFor(() => expect(screen.queryByRole('dialog')).not.toBeInTheDocument());
    expect(await screen.findByText('Tarea completada.')).toBeInTheDocument();
    expect(await screen.findByRole('tab', { name: 'Completadas (3)' })).toBeInTheDocument();
    await userEvent.click(screen.getByRole('tab', { name: 'Completadas (3)' }));
    const done = await screen.findByRole('list', { name: 'Tareas completadas' });
    await userEvent.click(within(done).getAllByRole('button', { name: /^Ver evidencia: / })[0]!);
    const evidence = within(await screen.findByRole('dialog', { name: 'Evidencia' }));
    expect(await evidence.findByRole('img')).toHaveAttribute('src', 'blob:test/1');
  });

  it('al completar el foco pasa a la pestaña activa y un segundo aviso se vuelve a anunciar', async () => {
    URL.createObjectURL = vi.fn(() => 'blob:test/1');
    URL.revokeObjectURL = vi.fn();
    await openMaintenance();
    await screen.findByRole('list', { name: 'Tareas pendientes' });
    const status = within(screen.getByRole('heading', { name: 'Mantenimiento' }).closest('div')!).getByRole('status');
    const openFirst = async () => {
      const list = await screen.findByRole('list', { name: 'Tareas pendientes' });
      await userEvent.click(within(list).getAllByRole('button', { name: /^Completar: / })[0]!);
      return within(screen.getByRole('dialog', { name: 'Completar tarea' }));
    };
    const complete = async (dialog: ReturnType<typeof within>) => {
      await userEvent.upload(dialog.getByLabelText(/^Evidencia/), new File([new Uint8Array(8)], 'foto.png', { type: 'image/png' }));
      await userEvent.click(dialog.getByRole('button', { name: 'Completar tarea' }));
      await waitFor(() => expect(screen.queryByRole('dialog')).not.toBeInTheDocument());
    };
    await complete(await openFirst());
    await waitFor(() => expect(status).toHaveTextContent('Tarea completada.'));
    await waitFor(() => expect(screen.getByRole('tab', { selected: true })).toHaveFocus());
    const second = await openFirst();
    expect(status).toBeEmptyDOMElement(); // se vació al empezar otra: el siguiente aviso es un cambio real
    await complete(second);
    await waitFor(() => expect(status).toHaveTextContent('Tarea completada.'));
    await waitFor(() => expect(screen.getByRole('tab', { selected: true })).toHaveFocus());
  });

  it('el residente no entra ni consulta mantenimiento', async () => {
    const services = await openMaintenance('/mantenimiento', 'residente');
    expect(await screen.findByRole('heading', { name: 'Sin permiso' })).toBeInTheDocument();
    expect(services.queryClient.getQueryCache().findAll({ queryKey: ['gd', 'maintenance'] })).toHaveLength(0);
  });
});
