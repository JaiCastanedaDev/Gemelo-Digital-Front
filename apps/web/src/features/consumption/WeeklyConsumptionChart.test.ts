import { describe, expect, it } from 'vitest';
import { describeWeeklyInsight } from './WeeklyConsumptionChart';

describe('describeWeeklyInsight', () => {
  it('sin línea base dice que no hay suficientes lecturas (medidor nuevo o idle)', () => {
    expect(describeWeeklyInsight('Medidor X', 5, null, 'OK')).toBe(
      'No hay suficientes lecturas esta semana para comparar el consumo.',
    );
  });

  it('con línea base pero sin lectura de hoy lo dice de forma distinta (no inventa un porcentaje)', () => {
    expect(describeWeeklyInsight('Medidor X', null, 5, 'OK')).toBe(
      'Aún no hay lecturas de hoy para comparar con su promedio habitual.',
    );
  });

  it('nivel OK: texto "dentro de lo esperado", nunca "posible anomalía"', () => {
    const text = describeWeeklyInsight('Medidor X', 6, 5, 'OK');
    expect(text).toContain('dentro de lo esperado');
    expect(text).not.toContain('posible anomalía');
  });

  it('nivel WARNING o CRITICAL: siempre dice "posible anomalía", nunca "dentro de lo esperado" (coherente con el color de la barra)', () => {
    expect(describeWeeklyInsight('Medidor X', 14, 10, 'WARNING')).toContain('posible anomalía');
    expect(describeWeeklyInsight('Medidor X', 21, 10, 'CRITICAL')).toContain('posible anomalía');
  });
});
