import { describe, expect, it } from 'vitest';
import {
  MAX_EVIDENCE_BYTES,
  cleanDescription,
  dueInstant,
  isImageType,
  isOverdue,
  sortTasks,
  validateDescription,
  validateEvidence,
} from './maintenance';

describe('validateEvidence', () => {
  it('acepta imagen o PDF de hasta 5 MB exactos', () => {
    expect(validateEvidence({ size: MAX_EVIDENCE_BYTES, type: 'image/jpeg' })).toBeNull();
    expect(validateEvidence({ size: 1, type: 'application/pdf' })).toBeNull();
  });
  it('rechaza vacío, tamaño excedido y tipo no permitido (en ese orden)', () => {
    expect(validateEvidence({ size: 0, type: 'image/png' })).toBe('vacio');
    expect(validateEvidence({ size: MAX_EVIDENCE_BYTES + 1, type: 'image/png' })).toBe('tamano');
    expect(validateEvidence({ size: 10, type: 'application/zip' })).toBe('tipo');
    expect(validateEvidence({ size: 10, type: '' })).toBe('tipo');
    expect(validateEvidence({ size: MAX_EVIDENCE_BYTES + 1, type: 'video/mp4' })).toBe('tamano');
  });
  it('distingue imágenes de PDF', () => {
    expect(isImageType('image/webp')).toBe(true);
    expect(isImageType('application/pdf')).toBe(false);
  });
});

describe('vencimiento', () => {
  it('una fecha sin hora vence al terminar ese día en Bogotá (05:00Z del día siguiente)', () => {
    expect(dueInstant('2026-10-06')).toBe(Date.parse('2026-10-07T05:00:00Z'));
    expect(dueInstant('2026-10-06T15:00:00Z')).toBe(Date.parse('2026-10-06T15:00:00Z'));
    expect(dueInstant(null)).toBeNull();
    expect(dueInstant('ayer')).toBeNull();
  });
  it('no está vencida durante su día en Bogotá aunque en UTC ya sea el siguiente', () => {
    const task = { id: 't', status: 'PENDING' as const, due_date: '2026-10-06' };
    expect(isOverdue(task, new Date('2026-10-07T03:00:00Z'))).toBe(false); // 6 oct, 10 p. m. en Bogotá
    expect(isOverdue(task, new Date('2026-10-07T05:00:01Z'))).toBe(true);
  });
  it('una tarea completada o sin fecha nunca está vencida', () => {
    const now = new Date('2026-12-01T00:00:00Z');
    expect(isOverdue({ id: 't', status: 'DONE', due_date: '2026-10-06' }, now)).toBe(false);
    expect(isOverdue({ id: 't', status: 'PENDING', due_date: null }, now)).toBe(false);
    expect(isOverdue({ id: 't', status: 'IN_PROGRESS', due_date: '2026-10-06' }, now)).toBe(true);
  });
});

describe('sortTasks', () => {
  const now = new Date('2026-10-06T15:00:00Z');
  it('vencidas primero, luego por fecha de vencimiento, sin fecha al final', () => {
    const tasks = [
      { id: 'sin-fecha', status: 'PENDING' as const, due_date: null },
      { id: 'futura', status: 'PENDING' as const, due_date: '2026-10-20' },
      { id: 'vencida', status: 'PENDING' as const, due_date: '2026-10-01' },
      { id: 'pronto', status: 'PENDING' as const, due_date: '2026-10-08' },
    ];
    expect(sortTasks(tasks, now).map((t) => t.id)).toEqual(['vencida', 'pronto', 'futura', 'sin-fecha']);
  });
  it('las completadas van de la más reciente a la más antigua y no muta la entrada', () => {
    const tasks = [
      { id: 'a', status: 'DONE' as const, completed_at: '2026-10-01T10:00:00Z' },
      { id: 'b', status: 'DONE' as const, completed_at: '2026-10-05T10:00:00Z' },
    ];
    expect(sortTasks(tasks, now).map((t) => t.id)).toEqual(['b', 'a']);
    expect(tasks.map((t) => t.id)).toEqual(['a', 'b']);
  });
});

describe('descripción', () => {
  it('exige al menos 3 caracteres útiles y como máximo 500', () => {
    expect(validateDescription('  ab ')).toBe('corta');
    expect(validateDescription('abc')).toBeNull();
    expect(validateDescription('x'.repeat(501))).toBe('larga');
  });
  it('limpia caracteres de control y recorta', () => {
    expect(cleanDescription('  Revisar\u0000 bomba\n\t ')).toBe('Revisar bomba');
    expect(cleanDescription('x'.repeat(600))).toHaveLength(500);
  });
  it('quita controles C1, espacios de ancho cero y marcas bidi', () => {
    expect(cleanDescription('Revisar​ bom‮ba⁦ ﻿lobby')).toBe('Re visar bomba lobby');
    expect(cleanDescription('ab')).toBe('a b');
  });
  it('al acotar no parte un par sustituto y respeta el limite que valida validateDescription', () => {
    const out = cleanDescription('x'.repeat(499) + '😀😀');
    expect(out).toBe('x'.repeat(499));
    expect(validateDescription(cleanDescription('😀'.repeat(400)))).toBeNull();
  });
});
