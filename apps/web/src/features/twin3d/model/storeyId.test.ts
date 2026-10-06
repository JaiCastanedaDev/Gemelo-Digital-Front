import { describe, expect, it } from 'vitest';
import { slugify, uniqueStoreyIds } from './storeyId';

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
