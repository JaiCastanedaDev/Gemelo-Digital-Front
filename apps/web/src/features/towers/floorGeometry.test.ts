import { describe, expect, it } from 'vitest';
import { floorGeometry, floorShades } from './floorGeometry';

describe('floorGeometry', () => {
  it('con 7 pisos reproduce el viewBox del prototipo', () => {
    const g = floorGeometry(7);
    expect(g.viewBox).toBe('0 0 400 315');
    expect(g.floors).toHaveLength(7);
    expect(g.floors[0]?.y).toBe(262);
  });

  it.each([1, 3, 12, 30])('con %i pisos todos caben dentro del viewBox y suben', (count) => {
    const g = floorGeometry(count);
    const height = Number(g.viewBox.split(' ')[3]);
    expect(g.floors).toHaveLength(count);
    for (const f of g.floors) {
      expect(f.y - 32).toBeGreaterThanOrEqual(0); // la cara superior del piso
      expect(f.y + 32).toBeLessThanOrEqual(height);
    }
    const ys = g.floors.map((f) => f.y);
    expect([...ys].sort((a, b) => b - a)).toEqual(ys); // cada piso queda más arriba que el anterior
  });

  it('sin pisos devuelve un viewBox válido y ninguna fila', () => {
    const g = floorGeometry(0);
    expect(g.floors).toEqual([]);
    expect(g.viewBox).toMatch(/^0 0 400 \d+$/);
  });
});

describe('floorShades', () => {
  it('oscurece el lateral y aclara el techo respecto al frente', () => {
    const { front, side, top } = floorShades('OK');
    const sum = (rgb: string) => (rgb.match(/\d+/g) ?? []).map(Number).reduce((a, b) => a + b, 0);
    expect(sum(side)).toBeLessThan(sum(front));
    expect(sum(top)).toBeGreaterThan(sum(front));
  });

  it('usa un color distinto por nivel', () => {
    expect(new Set([floorShades('OK').front, floorShades('WARNING').front, floorShades('CRITICAL').front]).size).toBe(3);
  });
});
