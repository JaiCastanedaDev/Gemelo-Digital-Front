import type { MaintenanceTask } from '@gd/api';
import { MAX_EVIDENCE_BYTES } from '@gd/domain';
import { screen, waitFor, within } from '@testing-library/react';
import userEvent from '@testing-library/user-event';
import { http, HttpResponse } from 'msw';
import { beforeEach, describe, expect, it, vi } from 'vitest';
import { db } from '../../mocks/db';
import { server } from '../../mocks/server';
import { createTestServices, loginAs, renderInApp } from '../../test/renderApp';
import { CompleteTaskDialog } from './CompleteTaskDialog';

const task: MaintenanceTask = { id: 'mt-0002', description: 'Revisar bomba de agua', status: 'PENDING' };
const png = (size = 16, name = 'foto.png') => new File([new Uint8Array(size)], name, { type: 'image/png' });

beforeEach(() => {
  let n = 0;
  URL.createObjectURL = vi.fn(() => `blob:test/${++n}`);
  URL.revokeObjectURL = vi.fn();
});

async function open(onCompleted = vi.fn(), onClose = vi.fn()) {
  const services = createTestServices();
  await loginAs(services, 'admin');
  renderInApp(services, <CompleteTaskDialog task={task} onClose={onClose} onCompleted={onCompleted} />);
  const dialog = await screen.findByRole('dialog', { name: 'Completar tarea' });
  return { dialog: within(dialog), onCompleted, onClose };
}
const fileInput = (dialog: ReturnType<typeof within>) => dialog.getByLabelText(/^Evidencia/);

describe('CompleteTaskDialog', () => {
  it('sin archivo no se puede completar', async () => {
    const { dialog } = await open();
    expect(dialog.getByText('Revisar bomba de agua')).toBeInTheDocument();
    expect(dialog.getByRole('button', { name: 'Completar tarea' })).toBeDisabled();
  });

  it('muestra la vista previa de una imagen y completa la tarea', async () => {
    const { dialog, onCompleted } = await open();
    await userEvent.upload(fileInput(dialog), png());
    expect(dialog.getByRole('img', { name: 'Vista previa de foto.png' })).toHaveAttribute('src', 'blob:test/1');
    await userEvent.click(dialog.getByRole('button', { name: 'Completar tarea' }));
    await waitFor(() => expect(onCompleted).toHaveBeenCalledWith(expect.objectContaining({ id: 'mt-0002', status: 'DONE' })));
    expect(db.tasks.find((t) => t.id === 'mt-0002')?.evidence_url).toMatch(/foto\.png$/);
  });

  it('un PDF muestra nombre y tamaño en lugar de imagen', async () => {
    const { dialog } = await open();
    await userEvent.upload(fileInput(dialog), new File([new Uint8Array(2048)], 'informe.pdf', { type: 'application/pdf' }));
    expect(dialog.getByText(/informe\.pdf/)).toBeInTheDocument();
    expect(dialog.getByText(/\b2\s?kB/)).toBeInTheDocument();
    expect(dialog.queryByRole('img')).not.toBeInTheDocument();
  });

  it('rechaza en el cliente un archivo de más de 5 MB sin subir nada', async () => {
    let uploads = 0;
    server.use(http.post('*/api/v1/maintenance/:id/complete', () => { uploads += 1; return HttpResponse.json({}); }));
    const { dialog } = await open();
    await userEvent.upload(fileInput(dialog), png(MAX_EVIDENCE_BYTES + 1, 'grande.png'));
    expect(dialog.getByRole('alert')).toHaveTextContent('El archivo supera 5 MB.');
    expect(dialog.getByRole('button', { name: 'Completar tarea' })).toBeDisabled();
    expect(uploads).toBe(0);
  });

  it('rechaza un tipo no permitido y un archivo vacío', async () => {
    const { dialog } = await open();
    const user = userEvent.setup({ applyAccept: false });
    await user.upload(fileInput(dialog), new File([new Uint8Array(8)], 'datos.zip', { type: 'application/zip' }));
    expect(dialog.getByRole('alert')).toHaveTextContent('Formato no permitido. Usa JPG, PNG, WebP o PDF.');
    await user.upload(fileInput(dialog), new File([], 'vacio.png', { type: 'image/png' }));
    expect(dialog.getByRole('alert')).toHaveTextContent('El archivo está vacío.');
  });

  it('si el servidor responde 413 lo dice y deja reintentar con el mismo archivo', async () => {
    server.use(
      http.post('*/api/v1/maintenance/:id/complete', () => HttpResponse.json({ error: { code: 'UPLOAD_TOO_LARGE', message: 'x' } }, { status: 413 }), { once: true }),
    );
    const { dialog, onCompleted } = await open();
    await userEvent.upload(fileInput(dialog), png());
    await userEvent.click(dialog.getByRole('button', { name: 'Completar tarea' }));
    expect(await dialog.findByRole('alert')).toHaveTextContent('El archivo supera 5 MB.');
    expect(dialog.getByRole('img', { name: 'Vista previa de foto.png' })).toBeInTheDocument();
    await userEvent.click(dialog.getByRole('button', { name: 'Completar tarea' }));
    await waitFor(() => expect(onCompleted).toHaveBeenCalled());
  });

  it('durante la subida muestra el progreso, bloquea el cierre y un doble clic no sube dos veces', async () => {
    let uploads = 0;
    let release: () => void = () => {};
    server.use(
      http.post('*/api/v1/maintenance/:id/complete', async () => {
        uploads += 1;
        await new Promise<void>((resolve) => { release = resolve; });
        return HttpResponse.json({ ...task, status: 'DONE', evidence_url: '/api/v1/uploads/x.png' });
      }),
    );
    const { dialog, onCompleted, onClose } = await open();
    await userEvent.upload(fileInput(dialog), png());
    const submit = dialog.getByRole('button', { name: 'Completar tarea' });
    await userEvent.dblClick(submit);
    expect(await dialog.findByRole('progressbar', { name: 'Progreso de la subida' })).toBeInTheDocument();
    expect(dialog.getByRole('button', { name: 'Cerrar' })).toBeDisabled();
    await userEvent.keyboard('{Escape}');
    expect(onClose).not.toHaveBeenCalled();
    await waitFor(() => expect(uploads).toBe(1));
    release();
    await waitFor(() => expect(onCompleted).toHaveBeenCalledTimes(1));
    expect(uploads).toBe(1);
  });

  it('cancelar la subida no completa la tarea ni muestra un error', async () => {
    server.use(http.post('*/api/v1/maintenance/:id/complete', async () => { await new Promise(() => {}); return HttpResponse.json({}); }));
    const { dialog, onCompleted } = await open();
    await userEvent.upload(fileInput(dialog), png());
    await userEvent.click(dialog.getByRole('button', { name: 'Completar tarea' }));
    await userEvent.click(await dialog.findByRole('button', { name: 'Cancelar subida' }));
    await waitFor(() => expect(dialog.queryByRole('progressbar')).not.toBeInTheDocument());
    expect(dialog.queryByRole('alert')).not.toBeInTheDocument();
    expect(onCompleted).not.toHaveBeenCalled();
    expect(dialog.getByRole('button', { name: 'Completar tarea' })).toBeEnabled();
  });

  it('si la sesión expira durante la subida se renueva y se sube una sola vez más', async () => {
    let calls = 0;
    let posts = 0;
    const onStart = ({ request }: { request: Request }) => {
      if (request.method === 'POST' && /\/maintenance\/[^/]+\/complete$/.test(new URL(request.url).pathname)) posts += 1;
    };
    server.events.on('request:start', onStart);
    try {
    server.use(
      http.post('*/api/v1/maintenance/:id/complete', () => {
        calls += 1;
        return HttpResponse.json({ error: { code: 'UNAUTHORIZED', message: 'x' } }, { status: 401 });
      }, { once: true }),
    );
    const { dialog, onCompleted } = await open();
    await userEvent.upload(fileInput(dialog), png());
    await userEvent.click(dialog.getByRole('button', { name: 'Completar tarea' }));
    await waitFor(() => expect(onCompleted).toHaveBeenCalledWith(expect.objectContaining({ status: 'DONE' })));
    expect(calls).toBe(1);
    expect(posts).toBe(2); // el 401 y el reenvío, nada más
    expect(db.tasks.find((t) => t.id === 'mt-0002')?.status).toBe('DONE');
    } finally {
      server.events.removeListener('request:start', onStart);
    }
  });

  describe('foco', () => {
    const hang = () =>
      server.use(http.post('*/api/v1/maintenance/:id/complete', async () => { await new Promise(() => {}); return HttpResponse.json({}); }));

    it('al empezar la subida el foco queda dentro del diálogo, en "Cancelar subida"', async () => {
      hang();
      const { dialog } = await open();
      await userEvent.upload(fileInput(dialog), png());
      await userEvent.click(dialog.getByRole('button', { name: 'Completar tarea' }));
      const cancel = await dialog.findByRole('button', { name: 'Cancelar subida' });
      await waitFor(() => expect(cancel).toHaveFocus());
      expect(screen.getByRole('dialog').contains(document.activeElement)).toBe(true);
    });

    it('al cancelar el foco vuelve a "Completar tarea"', async () => {
      hang();
      const { dialog } = await open();
      await userEvent.upload(fileInput(dialog), png());
      await userEvent.click(dialog.getByRole('button', { name: 'Completar tarea' }));
      await userEvent.click(await dialog.findByRole('button', { name: 'Cancelar subida' }));
      await waitFor(() => expect(dialog.getByRole('button', { name: 'Completar tarea' })).toHaveFocus());
      expect(screen.getByRole('dialog').contains(document.activeElement)).toBe(true);
    });

    it('tras un error 413 el foco vuelve a "Completar tarea" dentro del diálogo', async () => {
      server.use(
        http.post('*/api/v1/maintenance/:id/complete', () => HttpResponse.json({ error: { code: 'UPLOAD_TOO_LARGE', message: 'x' } }, { status: 413 }), { once: true }),
      );
      const { dialog } = await open();
      await userEvent.upload(fileInput(dialog), png());
      await userEvent.click(dialog.getByRole('button', { name: 'Completar tarea' }));
      await dialog.findByRole('alert');
      await waitFor(() => expect(dialog.getByRole('button', { name: 'Completar tarea' })).toHaveFocus());
      expect(screen.getByRole('dialog').contains(document.activeElement)).toBe(true);
    });
  });
});
