/** Ids visibles: el piso aislado (o todo) menos los nodos de sensor ocultos por el filtro de categoría. */
export function computeVisibleIds(input: {
  allIds: readonly number[];
  hiddenNodeIds: ReadonlySet<number>;
  storeyIds: ReadonlySet<number> | null;
}): number[] {
  const { allIds, hiddenNodeIds, storeyIds } = input;
  return allIds.filter((id) => (storeyIds === null || storeyIds.has(id)) && !hiddenNodeIds.has(id));
}
