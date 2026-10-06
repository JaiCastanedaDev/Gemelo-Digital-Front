import { render, screen } from '@testing-library/react';
import userEvent from '@testing-library/user-event';
import { StrictMode, useState } from 'react';
import { describe, expect, it, vi } from 'vitest';
import { Dialog } from './Dialog';

function Harness({ busy = false, onClose = () => {} }: { busy?: boolean; onClose?: () => void }) {
  const [open, setOpen] = useState(false);
  return (
    <>
      <button onClick={() => setOpen(true)}>Abrir</button>
      {open && (
        <Dialog
          title="Nueva tarea"
          busy={busy}
          onClose={() => {
            onClose();
            setOpen(false);
          }}
          footer={<button>Guardar</button>}
        >
          <label>
            Descripción
            <textarea />
          </label>
        </Dialog>
      )}
    </>
  );
}

describe('Dialog', () => {
  it('es modal, con nombre, y enfoca el primer campo', async () => {
    render(<Harness />);
    await userEvent.click(screen.getByRole('button', { name: 'Abrir' }));
    const dialog = screen.getByRole('dialog', { name: 'Nueva tarea' });
    expect(dialog).toHaveAttribute('aria-modal', 'true');
    expect(screen.getByLabelText('Descripción')).toHaveFocus();
  });
  it('atrapa el foco con Tab y Shift+Tab', async () => {
    render(<Harness />);
    await userEvent.click(screen.getByRole('button', { name: 'Abrir' }));
    await userEvent.tab();
    expect(screen.getByRole('button', { name: 'Guardar' })).toHaveFocus();
    await userEvent.tab();
    expect(screen.getByRole('button', { name: 'Cerrar' })).toHaveFocus();
    await userEvent.tab();
    expect(screen.getByLabelText('Descripción')).toHaveFocus();
    await userEvent.tab({ shift: true });
    expect(screen.getByRole('button', { name: 'Cerrar' })).toHaveFocus();
  });
  it('Escape cierra y devuelve el foco a quien lo abrió', async () => {
    const onClose = vi.fn();
    render(<Harness onClose={onClose} />);
    const opener = screen.getByRole('button', { name: 'Abrir' });
    await userEvent.click(opener);
    await userEvent.keyboard('{Escape}');
    expect(onClose).toHaveBeenCalledTimes(1);
    expect(screen.queryByRole('dialog')).not.toBeInTheDocument();
    expect(opener).toHaveFocus();
  });
  it('con StrictMode devuelve el foco una sola vez y mantiene la trampa de Tab', async () => {
    const onClose = vi.fn();
    render(
      <StrictMode>
        <Harness onClose={onClose} />
      </StrictMode>,
    );
    const opener = screen.getByRole('button', { name: 'Abrir' });
    await userEvent.click(opener);
    expect(screen.getByLabelText('Descripción')).toHaveFocus();
    await userEvent.tab();
    await userEvent.tab();
    await userEvent.tab();
    expect(screen.getByLabelText('Descripción')).toHaveFocus();
    await userEvent.keyboard('{Escape}');
    expect(onClose).toHaveBeenCalledTimes(1);
    expect(opener).toHaveFocus();
  });
  it('Escape estando ocupado no mueve el foco', async () => {
    render(<Harness busy />);
    await userEvent.click(screen.getByRole('button', { name: 'Abrir' }));
    await userEvent.keyboard('{Escape}');
    expect(screen.getByLabelText('Descripción')).toHaveFocus();
  });
  it('mientras está ocupado no se cierra con Escape ni con "Cerrar"', async () => {
    const onClose = vi.fn();
    render(<Harness busy onClose={onClose} />);
    await userEvent.click(screen.getByRole('button', { name: 'Abrir' }));
    await userEvent.keyboard('{Escape}');
    expect(screen.getByRole('button', { name: 'Cerrar' })).toBeDisabled();
    expect(onClose).not.toHaveBeenCalled();
  });

  it('si el foco cae al body, Tab y Mayús+Tab vuelven al diálogo', async () => {
    render(<Harness />);
    await userEvent.click(screen.getByRole('button', { name: 'Abrir' }));
    const dialog = screen.getByRole('dialog');
    (document.activeElement as HTMLElement).blur();
    expect(document.body).toHaveFocus();
    await userEvent.tab();
    expect(dialog.contains(document.activeElement)).toBe(true);
    (document.activeElement as HTMLElement).blur();
    await userEvent.tab({ shift: true });
    expect(dialog.contains(document.activeElement)).toBe(true);
  });

  it('no intercepta Tab dentro de otro modal apilado encima', async () => {
    render(
      <>
        <Harness />
        <div role="dialog" aria-modal="true" aria-label="Sesión expirada">
          <input aria-label="Correo" />
          <input aria-label="Contraseña" />
        </div>
      </>,
    );
    await userEvent.click(screen.getByRole('button', { name: 'Abrir' }));
    const correo = screen.getByLabelText('Correo');
    const clave = screen.getByLabelText('Contraseña');
    correo.focus();
    await userEvent.tab();
    expect(clave).toHaveFocus();
    await userEvent.tab({ shift: true });
    expect(correo).toHaveFocus();
    (document.activeElement as HTMLElement).blur();
    await userEvent.tab(); // foco perdido con otro modal encima: manda el modal superior, este no actúa
    expect(screen.getByRole('dialog', { name: 'Nueva tarea' }).contains(document.activeElement)).toBe(false);
  });

  it('Escape con modales apilados cierra solo el de arriba', async () => {
    const closeBottom = vi.fn();
    const closeTop = vi.fn();
    render(
      <>
        <Dialog title="Debajo" onClose={closeBottom}>
          <input aria-label="Uno" />
        </Dialog>
        <Dialog title="Encima" onClose={closeTop}>
          <input aria-label="Dos" />
        </Dialog>
      </>,
    );
    await userEvent.keyboard('{Escape}');
    expect(closeTop).toHaveBeenCalledTimes(1);
    expect(closeBottom).not.toHaveBeenCalled();
  });

  it('Escape no cierra el diálogo si encima hay otro modal que no es un Dialog', async () => {
    const onClose = vi.fn();
    render(
      <>
        <Dialog title="Debajo" onClose={onClose}>
          <input aria-label="Uno" />
        </Dialog>
        <div role="dialog" aria-modal="true" aria-label="Sesión expirada" />
      </>,
    );
    await userEvent.keyboard('{Escape}');
    expect(onClose).not.toHaveBeenCalled();
  });
});
