import { X } from 'lucide-react';
import { useEffect, useId, useRef, useState, type KeyboardEvent, type ReactNode } from 'react';
import styles from './Dialog.module.css';

const FOCUSABLE =
  'a[href], button:not([disabled]), input:not([disabled]):not([type="hidden"]), select:not([disabled]), textarea:not([disabled]), [tabindex]:not([tabindex="-1"])';
const FIELDS = 'input:not([disabled]):not([type="hidden"]), select:not([disabled]), textarea:not([disabled])';

/** El modal más reciente del DOM es el de arriba. */
function isTopmostModal(dialog: HTMLElement | null): boolean {
  const modals = document.querySelectorAll('[aria-modal="true"]');
  return dialog !== null && modals[modals.length - 1] === dialog;
}

interface DialogProps {
  title: string;
  onClose: () => void;
  /** Con una operación en curso (p. ej. una subida) no se puede cerrar. */
  busy?: boolean;
  children: ReactNode;
  footer?: ReactNode;
  size?: 'normal' | 'wide';
}

export function Dialog({ title, onClose, busy = false, children, footer, size = 'normal' }: DialogProps) {
  const titleId = useId();
  const dialogRef = useRef<HTMLDivElement>(null);
  const [opener] = useState<Element | null>(() => document.activeElement);
  const closeRef = useRef(onClose);
  const busyRef = useRef(busy);
  useEffect(() => {
    closeRef.current = onClose;
    busyRef.current = busy;
  }, [onClose, busy]);

  useEffect(() => {
    const onKeyDown = (event: globalThis.KeyboardEvent) => {
      if (event.key !== 'Escape' || busyRef.current) return;
      // Con modales apilados (p. ej. ReloginModal sobre este diálogo) Escape solo actúa en el de más arriba.
      if (!isTopmostModal(dialogRef.current)) return;
      event.preventDefault();
      closeRef.current();
    };
    document.addEventListener('keydown', onKeyDown);
    return () => document.removeEventListener('keydown', onKeyDown);
  }, []);

  // Mismo patrón que ConfirmDialog: seguro con StrictMode (montar → desmontar → montar).
  const mountedRef = useRef(false);
  useEffect(() => {
    mountedRef.current = true;
    const dialog = dialogRef.current;
    if (dialog && !dialog.contains(document.activeElement)) {
      (dialog.querySelector<HTMLElement>(FIELDS) ?? dialog.querySelector<HTMLElement>('h2'))?.focus();
    }
    return () => {
      mountedRef.current = false;
      queueMicrotask(() => {
        if (mountedRef.current) return;
        if (opener instanceof HTMLElement && opener !== document.body && opener.isConnected) opener.focus();
      });
    };
  }, [opener]);

  // Si el foco cae al <body> (p. ej. al deshabilitarse el botón enfocado), el Tab no pasa por el diálogo:
  // se captura a nivel de documento para que nunca escape a la página de detrás.
  useEffect(() => {
    const onDocumentTab = (event: globalThis.KeyboardEvent) => {
      const dialog = dialogRef.current;
      if (event.key !== 'Tab' || !dialog) return;
      // Solo cuando el foco se perdió (body/null). Con el foco en cualquier otro sitio (p. ej. otro modal apilado
      // como ReloginModal o ConfirmDialog) no se interviene, y si hay un modal posterior en el DOM, ese manda.
      const active = document.activeElement;
      if (active && active !== document.body) return;
      if (!isTopmostModal(dialog)) return;
      const focusable = Array.from(dialog.querySelectorAll<HTMLElement>(FOCUSABLE));
      const target = event.shiftKey ? focusable[focusable.length - 1] : focusable[0];
      if (!target) return;
      event.preventDefault();
      target.focus();
    };
    document.addEventListener('keydown', onDocumentTab);
    return () => document.removeEventListener('keydown', onDocumentTab);
  }, []);

  function trapTab(event: KeyboardEvent<HTMLDivElement>) {
    if (event.key !== 'Tab') return;
    const focusable = Array.from(dialogRef.current?.querySelectorAll<HTMLElement>(FOCUSABLE) ?? []);
    const first = focusable[0];
    const last = focusable[focusable.length - 1];
    if (!first || !last) return;
    const active = document.activeElement;
    const outside = !dialogRef.current?.contains(active);
    if (event.shiftKey && (active === first || outside)) {
      event.preventDefault();
      last.focus();
    } else if (!event.shiftKey && (active === last || outside)) {
      event.preventDefault();
      first.focus();
    }
  }

  return (
    <div className={styles.backdrop}>
      <div
        ref={dialogRef}
        className={styles.dialog}
        data-size={size}
        role="dialog"
        aria-modal="true"
        aria-labelledby={titleId}
        onKeyDown={trapTab}
      >
        <h2 id={titleId} tabIndex={-1}>
          {title}
        </h2>
        <div className={styles.body}>{children}</div>
        <div className={styles.footer}>
          {footer}
          <button type="button" className={styles.close} disabled={busy} onClick={onClose} aria-label="Cerrar">
            <X aria-hidden="true" size={20} />
          </button>
        </div>
      </div>
    </div>
  );
}
