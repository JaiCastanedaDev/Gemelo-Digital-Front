import type { MaintenanceTask } from '@gd/api';
import { EVIDENCE_ACCEPT, formatNumber, isImageType, validateEvidence, type EvidenceIssue } from '@gd/domain';
import { useCompleteTask } from '@gd/query';
import { useEffect, useId, useRef, useState, type ChangeEvent, type FormEvent } from 'react';
import { errorMessage } from '../../app/errorMessage';
import { Button } from '../../ui/Button';
import { Dialog } from '../../ui/Dialog';
import { useObjectUrl } from '../../ui/useObjectUrl';
import styles from './Maintenance.module.css';

const ISSUE_TEXT: Record<EvidenceIssue, string> = {
  vacio: 'El archivo está vacío.',
  tamano: 'El archivo supera 5 MB.',
  tipo: 'Formato no permitido. Usa JPG, PNG, WebP o PDF.',
};

function isAbort(error: unknown): boolean {
  return typeof error === 'object' && error !== null && (error as { name?: unknown }).name === 'AbortError';
}

export function CompleteTaskDialog({
  task,
  onClose,
  onCompleted,
}: {
  task: MaintenanceTask;
  onClose: () => void;
  onCompleted: (task: MaintenanceTask) => void;
}) {
  const complete = useCompleteTask();
  const [file, setFile] = useState<File | null>(null);
  const [problem, setProblem] = useState<string | null>(null);
  const [progress, setProgress] = useState<number | null>(null);
  const controllerRef = useRef<AbortController | null>(null);
  const unmountedRef = useRef(false);
  const submitRef = useRef<HTMLButtonElement>(null);
  const cancelUploadRef = useRef<HTMLButtonElement>(null);
  const wasUploading = useRef(false);
  const preview = useObjectUrl(file && isImageType(file.type) ? file : null);
  const formId = useId();
  const inputId = useId();
  const uploading = complete.isPending;

  // Al cerrar el diálogo (o desmontar) la subida en curso se cancela y no se actualiza más estado.
  useEffect(() => {
    unmountedRef.current = false;
    return () => {
      unmountedRef.current = true;
      controllerRef.current?.abort();
    };
  }, []);

  // El botón enfocado se deshabilita al subir: el foco se mueve a "Cancelar subida" y, si la subida termina
  // sin éxito (cancelada o con error), vuelve al botón de completar para reintentar.
  useEffect(() => {
    if (uploading) cancelUploadRef.current?.focus();
    else if (wasUploading.current && !unmountedRef.current) submitRef.current?.focus();
    wasUploading.current = uploading;
  }, [uploading]);

  function choose(event: ChangeEvent<HTMLInputElement>) {
    const picked = event.target.files?.[0] ?? null;
    if (!picked) {
      setFile(null);
      setProblem(null);
      return;
    }
    const issue = validateEvidence(picked);
    setProblem(issue ? ISSUE_TEXT[issue] : null);
    setFile(issue ? null : picked);
  }

  async function submit(event: FormEvent) {
    event.preventDefault();
    if (!file || uploading || controllerRef.current) return; // un doble clic no sube dos veces
    const controller = new AbortController();
    controllerRef.current = controller;
    setProblem(null);
    setProgress(0);
    try {
      const done = await complete.mutateAsync({
        id: task.id,
        file,
        fileName: file.name,
        onProgress: (value) => {
          if (!unmountedRef.current) setProgress(value);
        },
        signal: controller.signal,
      });
      if (!unmountedRef.current) onCompleted(done);
    } catch (error) {
      if (!unmountedRef.current && !isAbort(error)) setProblem(errorMessage(error));
    } finally {
      controllerRef.current = null;
      if (!unmountedRef.current) setProgress(null);
    }
  }

  return (
    <Dialog
      title="Completar tarea"
      busy={uploading}
      onClose={onClose}
      footer={
        <>
          {uploading ? (
            <Button ref={cancelUploadRef} variant="secondary" onClick={() => controllerRef.current?.abort()}>
              Cancelar subida
            </Button>
          ) : (
            <Button variant="secondary" onClick={onClose}>
              Cancelar
            </Button>
          )}
          <Button ref={submitRef} type="submit" form={formId} disabled={!file || uploading}>
            Completar tarea
          </Button>
        </>
      }
    >
      <p className={styles.taskText}>{task.description}</p>
      <form id={formId} onSubmit={submit} noValidate className={styles.field}>
        <label htmlFor={inputId}>Evidencia (imagen o PDF, máximo 5 MB)</label>
        <input id={inputId} type="file" accept={EVIDENCE_ACCEPT} onChange={choose} disabled={uploading} />
      </form>
      {problem && (
        <p role="alert" className={styles.fieldError}>
          {problem}
        </p>
      )}
      {file && preview && <img className={styles.preview} src={preview} alt={`Vista previa de ${file.name}`} />}
      {file && !isImageType(file.type) && (
        <p className={styles.meta}>
          {file.name} · {formatNumber(file.size / 1024, 0)} kB
        </p>
      )}
      {uploading && progress !== null && (
        <div className={styles.upload}>
          <progress max={1} value={progress} aria-label="Progreso de la subida" />
          <span>Subiendo… {formatNumber(progress * 100, 0)} %</span>
        </div>
      )}
    </Dialog>
  );
}
