import { screen } from '@testing-library/react';
import userEvent from '@testing-library/user-event';
import { http, HttpResponse } from 'msw';
import { beforeEach, describe, expect, it, vi } from 'vitest';
import { server } from '../../mocks/server';
import { createTestServices, loginAs, renderInApp } from '../../test/renderApp';
import { ProtectedFile } from './ProtectedFile';

beforeEach(() => {
  let n = 0;
  URL.createObjectURL = vi.fn(() => `blob:test/${++n}`);
  URL.revokeObjectURL = vi.fn();
});

async function show(url: string) {
  const services = createTestServices();
  await loginAs(services, 'admin');
  return renderInApp(services, <ProtectedFile url={url} label="Evidencia de la tarea" />);
}

describe('ProtectedFile', () => {
  it('muestra la imagen desde una URL de objeto, nunca desde la URL protegida', async () => {
    await show('/api/v1/uploads/mt-0005-evidencia.png');
    expect(screen.getByRole('status')).toHaveTextContent('Cargando evidencia…');
    const image = await screen.findByRole('img', { name: 'Evidencia de la tarea' });
    expect(image).toHaveAttribute('src', 'blob:test/1');
    expect(document.body.innerHTML).not.toContain('/api/v1/uploads/');
  });
  it('un PDF se ofrece para abrir en otra pestaña y para descargar', async () => {
    await show('/api/v1/uploads/mt-0006-informe.pdf');
    expect(await screen.findByRole('link', { name: 'Abrir en una pestaña nueva' })).toHaveAttribute('href', 'blob:test/1');
    expect(screen.getByRole('link', { name: 'Abrir en una pestaña nueva' })).toHaveAttribute('rel', 'noopener noreferrer');
    expect(screen.getByRole('button', { name: 'Descargar' })).toBeInTheDocument();
  });
  it('revoca la URL de objeto al desmontar', async () => {
    const { unmount } = await show('/api/v1/uploads/mt-0005-evidencia.png');
    await screen.findByRole('img', { name: 'Evidencia de la tarea' });
    unmount();
    expect(URL.revokeObjectURL).toHaveBeenCalledWith('blob:test/1');
  });
  it('una URL fuera del backend no se pide: avisa sin "Reintentar"', async () => {
    let requested = false;
    server.use(http.get('https://evil.test/*', () => { requested = true; return HttpResponse.text('x'); }));
    await show('https://evil.test/api/v1/uploads/a.png');
    expect(await screen.findByRole('alert')).toHaveTextContent('No se puede abrir la evidencia.');
    expect(screen.queryByRole('button', { name: 'Reintentar' })).not.toBeInTheDocument();
    expect(requested).toBe(false);
  });
  it('si la descarga falla se puede reintentar', async () => {
    server.use(http.get('*/api/v1/uploads/:name', () => HttpResponse.json({ error: { code: 'X', message: 'x' } }, { status: 500 }), { once: true }));
    await show('/api/v1/uploads/mt-0005-evidencia.png');
    await userEvent.click(await screen.findByRole('button', { name: 'Reintentar' }));
    expect(await screen.findByRole('img', { name: 'Evidencia de la tarea' })).toBeInTheDocument();
  });
  it('un tipo no PDF (text/html) solo se ofrece para descargar, nunca para abrir', async () => {
    server.use(http.get('*/api/v1/uploads/:name', () => new HttpResponse('<script>1</script>', { headers: { 'Content-Type': 'text/html' } })));
    await show('/api/v1/uploads/x.html');
    expect(await screen.findByRole('button', { name: 'Descargar' })).toBeInTheDocument();
    expect(screen.queryByRole('link', { name: 'Abrir en una pestaña nueva' })).not.toBeInTheDocument();
  });
  it('un SVG con parámetros en el tipo tampoco se pinta como imagen', async () => {
    server.use(http.get('*/api/v1/uploads/:name', () => new HttpResponse('<svg xmlns="http://www.w3.org/2000/svg"/>', { headers: { 'Content-Type': 'image/svg+xml; charset=utf-8' } })));
    await show('/api/v1/uploads/y.svg');
    expect(await screen.findByRole('button', { name: 'Descargar' })).toBeInTheDocument();
    expect(screen.queryByRole('img')).not.toBeInTheDocument();
  });
  it('un PDF con parámetros en el tipo se ofrece para abrir', async () => {
    server.use(http.get('*/api/v1/uploads/:name', () => new HttpResponse('%PDF-1.4 x', { headers: { 'Content-Type': 'Application/PDF; charset=binary' } })));
    await show('/api/v1/uploads/z.pdf');
    expect(await screen.findByRole('link', { name: 'Abrir en una pestaña nueva' })).toBeInTheDocument();
  });
  it('una imagen con parámetros en el tipo se muestra', async () => {
    server.use(http.get('*/api/v1/uploads/:name', () => new HttpResponse('x', { headers: { 'Content-Type': 'Image/PNG; foo=bar' } })));
    await show('/api/v1/uploads/w.png');
    expect(await screen.findByRole('img', { name: 'Evidencia de la tarea' })).toBeInTheDocument();
  });
  it('un SVG no se pinta como imagen: solo descarga', async () => {
    server.use(http.get('*/api/v1/uploads/:name', () => new HttpResponse('<svg xmlns="http://www.w3.org/2000/svg"/>', { headers: { 'Content-Type': 'image/svg+xml' } })));
    await show('/api/v1/uploads/x.svg');
    expect(await screen.findByRole('button', { name: 'Descargar' })).toBeInTheDocument();
    expect(screen.queryByRole('img')).not.toBeInTheDocument();
    expect(screen.queryByRole('link', { name: 'Abrir en una pestaña nueva' })).not.toBeInTheDocument();
  });
});
