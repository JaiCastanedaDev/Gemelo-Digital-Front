import { describe, expect, it } from 'vitest';
import { addDays, bogotaToday, presetRange, reportFileName, validateReportRange } from './reports';

const NOW = new Date('2026-10-07T03:30:00Z'); // 6 oct, 10:30 p. m. en Bogotá

describe('fechas de Bogotá', () => {
  it('hoy es el día de Bogotá, no el de UTC', () => {
    expect(bogotaToday(NOW)).toBe('2026-10-06');
  });
  it('suma y resta días cruzando meses y años', () => {
    expect(addDays('2026-10-06', -30)).toBe('2026-09-06');
    expect(addDays('2026-12-31', 1)).toBe('2027-01-01');
    expect(addDays('2026-02-30', 1)).toBeNull();
  });
});

describe('rangos de reporte', () => {
  it('el preset de 30 días termina hoy', () => {
    expect(presetRange(30, NOW)).toEqual({ desde: '2026-09-06', hasta: '2026-10-06' });
    expect(presetRange(7, NOW)).toEqual({ desde: '2026-09-29', hasta: '2026-10-06' });
  });
  it('valida formato, orden y que no pase de hoy', () => {
    expect(validateReportRange('2026-09-06', '2026-10-06', NOW)).toBeNull();
    expect(validateReportRange('06/09/2026', '2026-10-06', NOW)).toBe('formato');
    expect(validateReportRange('2026-10-06', '2026-10-06', NOW)).toBe('orden');
    expect(validateReportRange('2026-10-07', '2026-10-01', NOW)).toBe('orden');
    expect(validateReportRange('2026-10-01', '2026-10-07', NOW)).toBe('futuro');
  });
  it('nombre del archivo', () => {
    expect(reportFileName('2026-09-06', '2026-10-06')).toBe('salud-estructural_2026-09-06_2026-10-06.pdf');
  });
});
