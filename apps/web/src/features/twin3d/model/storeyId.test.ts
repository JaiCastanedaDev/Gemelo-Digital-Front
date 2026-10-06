import { describe, expect, it } from 'vitest';
import { slugify, uniqueStoreyIds } from './storeyId';
import { readTwinView, withTwinView } from './twinView';

describe('slugify', () => {
  it('quita tildes, minúsculas y separa con guiones', () => {
    expect(slugify('Sótano')).toBe('sotano');
    expect(slugify('Piso 1')).toBe('piso-1');
    expect(slugify('  Cubierta  Torre 2 ')).toBe('cubierta-torre-2');
    expect(slugify('Ñandú!!')).toBe('nandu');
  });
  it('un nombre sin caracteres útiles da cadena vacía', () => {
    expect(slugify('---')).toBe('');
  });
});

describe('uniqueStoreyIds', () => {
  it('nombres distintos mantienen su slug y el orden', () => {
    expect(uniqueStoreyIds(['Sótano', 'Piso 1', 'Cubierta'])).toEqual(['sotano', 'piso-1', 'cubierta']);
  });
  it('nombres repetidos reciben sufijo numérico', () => {
    expect(uniqueStoreyIds(['Piso 1', 'Piso 1', 'Piso 1'])).toEqual(['piso-1', 'piso-1-2', 'piso-1-3']);
  });
  it('un slug vacío usa piso-N y también se deduplica', () => {
    expect(uniqueStoreyIds(['---', '!!', 'Piso 2'])).toEqual(['piso-1', 'piso-2', 'piso-2-2']);
  });
});

describe('uniqueStoreyIds — largo máximo', () => {
  const roundTrip = (id: string) => readTwinView(withTwinView(new URLSearchParams(), { storeyId: id })).storeyId;
  it('un nombre largo se recorta y viaja por la URL sin perderse', () => {
    const [id] = uniqueStoreyIds(['Nivel de parqueaderos y cuartos técnicos de la torre norte']);
    expect(id!.length).toBeLessThanOrEqual(24);
    expect(id).not.toMatch(/-$/);
    expect(roundTrip(id!)).toBe(id);
  });
  it('dos nombres largos que comparten los primeros 24 caracteres siguen siendo únicos y válidos', () => {
    const ids = uniqueStoreyIds([
      'Nivel de parqueaderos torre norte',
      'Nivel de parqueaderos torre sur',
      'Nivel de parqueaderos torre este',
    ]);
    expect(new Set(ids).size).toBe(3);
    for (const id of ids) {
      expect(id.length).toBeLessThanOrEqual(32);
      expect(roundTrip(id)).toBe(id);
    }
  });
  it('colisión natural: "Piso 1", "Piso 1" y "Piso 1 2" no repiten id', () => {
    const ids = uniqueStoreyIds(['Piso 1', 'Piso 1', 'Piso 1 2']);
    expect(new Set(ids).size).toBe(3);
    expect(ids.slice(0, 2)).toEqual(['piso-1', 'piso-1-2']);
  });
});
