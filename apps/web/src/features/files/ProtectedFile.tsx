import { ApiError } from '@gd/api';
import { isImageType } from '@gd/domain';
import { useProtectedFile } from '@gd/query';
import { errorMessage } from '../../app/errorMessage';
import { Button } from '../../ui/Button';
import { downloadBlob } from '../../ui/downloadBlob';
import { useObjectUrl } from '../../ui/useObjectUrl';
import styles from './Files.module.css';

function fileNameOf(url: string): string {
  const last = url.split(/[/?#]/).filter(Boolean).pop() ?? 'evidencia';
  return last.replace(/[^A-Za-z0-9._-]+/g, '-');
}

/** Evidencia protegida: se descarga con Bearer y se muestra desde una URL `blob:` que se revoca al salir. */
export function ProtectedFile({ url, label }: { url: string; label: string }) {
  const file = useProtectedFile(url);
  const objectUrl = useObjectUrl(file.data);

  if (file.isPending) return <p role="status">Cargando evidencia…</p>;
  if (file.isError || !file.data) {
    const unsafe = file.error instanceof ApiError && file.error.code === 'UNSAFE_URL';
    return (
      <div role="alert" className={styles.error}>
        <p>{errorMessage(file.error)}</p>
        {!unsafe && (
          <Button variant="secondary" onClick={() => void file.refetch()}>
            Reintentar
          </Button>
        )}
      </div>
    );
  }
  if (!objectUrl) return <p role="status">Cargando evidencia…</p>;
  if (isImageType(file.data.type)) return <img className={styles.image} src={objectUrl} alt={label} />;
  const blob = file.data;
  return (
    <div className={styles.document}>
      <p>{label} (documento)</p>
      <div className={styles.actions}>
        <a href={objectUrl} target="_blank" rel="noopener noreferrer">
          Abrir en una pestaña nueva
        </a>
        <Button variant="secondary" onClick={() => downloadBlob(blob, fileNameOf(url))}>
          Descargar
        </Button>
      </div>
    </div>
  );
}
