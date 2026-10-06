import { describe, expect, it } from 'vitest';
import { EMPTY_VALUE, formatAxisTick, formatDate, formatDateTime, formatDay, formatDue, formatNumber, formatRelative, formatTime } from './format';

/** Intl usa espacios especiales (U+00A0, U+202F); se normalizan para comparar. */
const n = (s: string) => s.replace(/\s/g, ' ');
const NOW = new Date('2026-10-02T20:45:00Z');

describe('formatNumber', () => {
  it('usa punto de miles y coma decimal', () => {
    expect(n(formatNumber(12345.67))).toBe('12.345,7');
  });
  it('respeta los decimales pedidos', () => {
    expect(n(formatNumber(0.3456, 2))).toBe('0,35');
  });
  it('muestra guion para valores ausentes o no finitos', () => {
    expect(formatNumber(null)).toBe(EMPTY_VALUE);
    expect(formatNumber(undefined)).toBe(EMPTY_VALUE);
    expect(formatNumber(Number.NaN)).toBe(EMPTY_VALUE);
  });
});

describe('formatDateTime / formatTime', () => {
  it('convierte UTC a hora de Bogotá (UTC−5)', () => {
    expect(n(formatDateTime('2026-10-02T20:45:00Z'))).toMatch(/2 (de )?oct\.? (de )?2026,? 3:45 p\. ?m\./);
    expect(n(formatTime('2026-10-02T20:45:00Z'))).toMatch(/^3:45 p\. ?m\.$/);
  });
  it('cruza el día correctamente (UTC 03:00 = 10:00 p. m. del día anterior)', () => {
    expect(n(formatDateTime('2026-10-03T03:00:00Z'))).toMatch(/^2 (de )?oct/);
  });
  it('muestra guion para fechas inválidas', () => {
    expect(formatDateTime('x')).toBe(EMPTY_VALUE);
    expect(formatTime(null)).toBe(EMPTY_VALUE);
  });
});

describe('formatRelative', () => {
  it('"justo ahora" por debajo de un minuto o en el futuro', () => {
    expect(formatRelative('2026-10-02T20:44:30Z', NOW)).toBe('justo ahora');
    expect(formatRelative('2026-10-02T20:50:00Z', NOW)).toBe('justo ahora');
  });
  it('minutos, horas y días', () => {
    expect(n(formatRelative('2026-10-02T20:40:00Z', NOW))).toMatch(/^hace 5 min/);
    expect(n(formatRelative('2026-10-02T18:45:00Z', NOW))).toMatch(/^hace 2 h/);
    expect(n(formatRelative('2026-09-29T20:45:00Z', NOW))).toMatch(/^hace 3 d/);
  });
  it('guion para fechas inválidas', () => {
    expect(formatRelative(null, NOW)).toBe(EMPTY_VALUE);
  });
});

describe('formatDate / formatAxisTick', () => {
  const n = (s: string) => s.replace(/\s/g, ' ');
  it('fecha corta en Bogotá', () => {
    expect(n(formatDate('2026-10-03T03:00:00Z'))).toMatch(/^2 (de )?oct\.? (de )?2026$/);
    expect(formatDate(null)).toBe('—');
  });
  it('hora para tramos cortos y día para tramos largos', () => {
    const ms = Date.parse('2026-10-02T20:45:00Z');
    expect(n(formatAxisTick(ms, 3_600_000))).toMatch(/^3:45 p\. ?m\.$/);
    expect(n(formatAxisTick(ms, 7 * 86_400_000))).toMatch(/^2 (de )?oct\.?$/);
  });
});

describe('formatDay', () => {
  it('muestra el día de calendario sin desplazarlo por zona horaria', () => {
    expect(n(formatDay('2026-10-06'))).toMatch(/^6 (de )?oct\.? (de )?2026$/);
    expect(n(formatDay('2026-01-01'))).toMatch(/^1 (de )?ene\.? (de )?2026$/);
    expect(n(formatDay('2026-12-31'))).toMatch(/^31 (de )?dic\.? (de )?2026$/);
  });
  it('devuelve el valor vacío con entradas que no son un día válido', () => {
    expect(formatDay('2026-02-31')).toBe(EMPTY_VALUE);
    expect(formatDay('2026-10-06T10:00:00Z')).toBe(EMPTY_VALUE);
    expect(formatDay('hoy')).toBe(EMPTY_VALUE);
    expect(formatDay(null)).toBe(EMPTY_VALUE);
    expect(formatDay(undefined)).toBe(EMPTY_VALUE);
  });
});

describe('formatDue', () => {
  it('formatea un día sin hora tal cual', () => {
    expect(n(formatDue('2026-10-06'))).toMatch(/^6 (de )?oct.? (de )?2026$/);
  });
  it('formatea un instante ISO como fecha de Bogotá', () => {
    expect(n(formatDue('2026-10-07T02:00:00Z'))).toMatch(/^6 (de )?oct.? (de )?2026$/);
  });
  it('devuelve el valor vacío con nulo, vacío o basura', () => {
    expect(formatDue(null)).toBe(EMPTY_VALUE);
    expect(formatDue('')).toBe(EMPTY_VALUE);
    expect(formatDue('pronto')).toBe(EMPTY_VALUE);
  });
});
