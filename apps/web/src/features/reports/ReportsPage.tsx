import { DEFAULT_REPORT_DAYS, REPORT_PRESETS, bogotaToday, formatDay, presetRange, reportFileName, validateReportRange, type ReportRangeIssue } from '@gd/domain';
import { useStructuralReport } from '@gd/query';
import { useId, useRef, useState } from 'react';
import { errorMessage } from '../../app/errorMessage';
import { Button } from '../../ui/Button';
import { downloadBlob } from '../../ui/downloadBlob';
import { useMediaQuery } from '../../ui/useMediaQuery';
import { useNow } from '../../ui/useNow';
import styles from './Reports.module.css';

type Mode = (typeof REPORT_PRESETS)[number] | 'custom';

const RANGE_ERROR: Record<ReportRangeIssue, string> = {
  formato: 'Usa fechas válidas.',
  orden: 'La fecha inicial debe ser anterior a la final.',
  futuro: 'La fecha final no puede ser posterior a hoy.',
};

const NOT_PDF = 'El servidor no devolvió un PDF.';

export function ReportsPage() {
  const report = useStructuralReport();
  const now = useNow();
  const wide = useMediaQuery('(min-width: 768px)');
  const baseId = useId();
  const busyRef = useRef(false);
  const [mode, setMode] = useState<Mode>(DEFAULT_REPORT_DAYS);
  const [custom, setCustom] = useState(() => presetRange(DEFAULT_REPORT_DAYS, new Date()));
  const [rangeError, setRangeError] = useState<string | null>(null);
  const [message, setMessage] = useState<{ kind: 'done' | 'error'; text: string } | null>(null);
  const range = mode === 'custom' ? custom : presetRange(mode, now);
  const today = bogotaToday(now);
  const generating = report.isPending;
  const errorId = `${baseId}-range-error`;

  async function generate() {
    if (busyRef.current || report.isPending) return;
    const issue = validateReportRange(range.desde, range.hasta, now);
    if (issue) {
      setRangeError(RANGE_ERROR[issue]);
      return;
    }
    setRangeError(null);
    setMessage(null);
    busyRef.current = true;
    try {
      const blob = await report.mutateAsync(range);
      const type = blob.type.split(';')[0]?.trim().toLowerCase() ?? '';
      if (type && type !== 'application/pdf') {
        setMessage({ kind: 'error', text: NOT_PDF });
        return;
      }
      const name = reportFileName(range.desde, range.hasta);
      downloadBlob(blob, name);
      setMessage({ kind: 'done', text: `Reporte descargado: ${name}` });
    } catch (error) {
      setMessage({ kind: 'error', text: errorMessage(error) });
    } finally {
      busyRef.current = false;
    }
  }

  function choose(next: Mode) {
    setMode(next);
    setRangeError(null);
  }

  const invalid = rangeError ? true : undefined;
  const describedBy = rangeError ? errorId : undefined;

  return (
    <div className={styles.page}>
      <h1>Reportes</h1>
      <section className={styles.card} aria-labelledby={`${baseId}-structural`}>
        <h2 id={`${baseId}-structural`}>Salud estructural</h2>
        <p className={styles.text}>Resumen de vibraciones, inclinación y fisuras medidas en el periodo.</p>
        {wide ? (
          <>
            <fieldset className={styles.fieldset}>
              <legend>Periodo</legend>
              <div className={styles.options}>
                {REPORT_PRESETS.map((days) => (
                  <label key={days} className={styles.option}>
                    <input type="radio" name={`${baseId}-periodo`} checked={mode === days} onChange={() => choose(days)} />
                    Últimos {days} días
                  </label>
                ))}
                <label className={styles.option}>
                  <input type="radio" name={`${baseId}-periodo`} checked={mode === 'custom'} onChange={() => choose('custom')} />
                  Personalizado
                </label>
              </div>
            </fieldset>
            {mode === 'custom' && (
              <div className={styles.dates}>
                <label className={styles.field}>
                  Desde
                  <input
                    type="date"
                    value={custom.desde}
                    max={today}
                    aria-invalid={invalid}
                    aria-describedby={describedBy}
                    onChange={(event) => setCustom({ ...custom, desde: event.target.value })}
                  />
                </label>
                <label className={styles.field}>
                  Hasta
                  <input
                    type="date"
                    value={custom.hasta}
                    max={today}
                    aria-invalid={invalid}
                    aria-describedby={describedBy}
                    onChange={(event) => setCustom({ ...custom, hasta: event.target.value })}
                  />
                </label>
              </div>
            )}
            {rangeError && (
              <p id={errorId} className={styles.error}>
                {rangeError}
              </p>
            )}
            <p className={styles.summary}>
              Del {formatDay(range.desde)} al {formatDay(range.hasta)}
            </p>
            <Button onClick={() => void generate()} disabled={generating}>
              {generating ? 'Generando…' : 'Generar PDF'}
            </Button>
          </>
        ) : (
          <p className={styles.text}>Disponible en tablet o escritorio</p>
        )}
        <p role="status" className={styles.status}>
          {generating ? 'Generando el reporte…' : message?.kind === 'done' ? message.text : ''}
        </p>
        {message?.kind === 'error' && !generating && (
          <div role="alert" className={styles.alert}>
            <p>{message.text}</p>
            <Button variant="secondary" onClick={() => void generate()}>
              Reintentar
            </Button>
          </div>
        )}
      </section>
      <section className={styles.card} aria-labelledby={`${baseId}-consumption`}>
        <h2 id={`${baseId}-consumption`}>Consumo mensual</h2>
        <p className={styles.text}>Comparativo mensual de agua y energía.</p>
        <span className={styles.soon}>Próximamente</span>
      </section>
    </div>
  );
}
