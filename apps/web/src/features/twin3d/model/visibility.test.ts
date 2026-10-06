import { describe, expect, it } from 'vitest';
import { computeVisibleIds } from './visibility';

describe('computeVisibleIds', () => {
  const allIds = [1, 2, 3, 4, 5];
  it('sin filtros se ve todo', () => {
    expect(computeVisibleIds({ allIds, hiddenNodeIds: new Set(), storeyIds: null })).toEqual(allIds);
  });
  it('aislar un piso deja solo sus elementos', () => {
    expect(computeVisibleIds({ allIds, hiddenNodeIds: new Set(), storeyIds: new Set([2, 3, 99]) })).toEqual([2, 3]);
  });
  it('los nodos ocultos por categoría se quitan, con o sin piso aislado', () => {
    expect(computeVisibleIds({ allIds, hiddenNodeIds: new Set([4, 5]), storeyIds: null })).toEqual([1, 2, 3]);
    expect(computeVisibleIds({ allIds, hiddenNodeIds: new Set([3]), storeyIds: new Set([2, 3]) })).toEqual([2]);
  });
  it('sin elementos no hay nada', () => {
    expect(computeVisibleIds({ allIds: [], hiddenNodeIds: new Set(), storeyIds: null })).toEqual([]);
  });
});
