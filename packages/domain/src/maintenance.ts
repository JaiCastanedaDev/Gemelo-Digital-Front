import { parseTimestamp } from './time';
import { DAY_MS, bogotaDayStart } from './timeRange';

/** Tope de la evidencia: 5 MB (contrato del backend). */
export const MAX_EVIDENCE_BYTES = 5 * 1024 * 1024;
export const EVIDENCE_TYPES = ['image/jpeg', 'image/png', 'image/webp', 'application/pdf'] as const;
export const EVIDENCE_ACCEPT = EVIDENCE_TYPES.join(',');

export type EvidenceIssue = 'vacio' | 'tamano' | 'tipo';

export function validateEvidence(file: { size: number; type: string }): EvidenceIssue | null {
  if (file.size <= 0) return 'vacio';
  if (file.size > MAX_EVIDENCE_BYTES) return 'tamano';
  if (!(EVIDENCE_TYPES as readonly string[]).includes(file.type)) return 'tipo';
  return null;
}

export function isImageType(type: string): boolean {
  return type.startsWith('image/');
}

export type TaskStatus = 'PENDING' | 'IN_PROGRESS' | 'DONE';

export interface TaskLike {
  id: string;
  status: TaskStatus;
  due_date?: string | null;
  completed_at?: string | null;
}

const DATE_ONLY = /^\d{4}-\d{2}-\d{2}$/;

/** Una fecha sin hora vence al terminar ese día en Bogotá. */
export function dueInstant(dueDate: string | null | undefined): number | null {
  if (!dueDate) return null;
  if (DATE_ONLY.test(dueDate)) {
    const start = bogotaDayStart(dueDate);
    return start === null ? null : start + DAY_MS;
  }
  return parseTimestamp(dueDate)?.getTime() ?? null;
}

export function isOverdue(task: TaskLike, now: Date): boolean {
  if (task.status === 'DONE') return false;
  const due = dueInstant(task.due_date);
  return due !== null && now.getTime() >= due;
}

/** Vencidas primero; luego por vencimiento (sin fecha al final). Las completadas, de la más reciente a la más antigua. */
export function sortTasks<T extends TaskLike>(tasks: readonly T[], now: Date): T[] {
  const completedAt = (task: T) => parseTimestamp(task.completed_at)?.getTime() ?? 0;
  const due = (task: T) => dueInstant(task.due_date) ?? Number.POSITIVE_INFINITY;
  return [...tasks].sort((a, b) => {
    if (a.status === 'DONE' || b.status === 'DONE') {
      if (a.status !== b.status) return a.status === 'DONE' ? 1 : -1;
      return completedAt(b) - completedAt(a);
    }
    const overdue = Number(isOverdue(b, now)) - Number(isOverdue(a, now));
    return overdue || due(a) - due(b);
  });
}

export const DESCRIPTION_MIN = 3;
export const DESCRIPTION_MAX = 500;
export type DescriptionIssue = 'corta' | 'larga';

export function validateDescription(text: string): DescriptionIssue | null {
  const trimmed = text.trim();
  if (trimmed.length < DESCRIPTION_MIN) return 'corta';
  if (trimmed.length > DESCRIPTION_MAX) return 'larga';
  return null;
}

/** Caracteres invisibles que no aportan texto: guion blando, espacios de ancho cero, marcas direccionales y de aislamiento (bidi). */
const INVISIBLE = /[­​-‏‪-‮⁠-⁤⁦-⁯﻿]/gu;

/**
 * Texto que llega por URL (`?descripcion=`): sin caracteres de control (C0 y C1) ni invisibles/bidi, recortado y
 * acotado. El límite cuenta como `validateDescription` (unidades UTF-16) pero nunca parte un par sustituto.
 */
export function cleanDescription(raw: string): string {
  let out = '';
  for (const char of raw.replace(INVISIBLE, '')) {
    const code = char.codePointAt(0) ?? 0;
    out += code < 32 || (code >= 127 && code <= 159) ? ' ' : char;
  }
  let result = '';
  for (const char of out.replace(/\s+/g, ' ').trim()) {
    if (result.length + char.length > DESCRIPTION_MAX) break;
    result += char;
  }
  return result.trimEnd();
}
