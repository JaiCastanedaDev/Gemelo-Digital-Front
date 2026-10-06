import { describe, expect, it } from 'vitest';
import { slugify } from './storeyId';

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
