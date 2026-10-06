/** `pathname + search` de una URL de petición. */
export function pathAndQuery(url: string): string {
  const { pathname, search } = new URL(url);
  return pathname + search;
}

/**
 * Activos pesados del visor 3D: el modelo IFC, el WASM y el worker de fragments (1,3 MB), que en producción es
 * `/assets/worker-<hash>.mjs` y en dev se sirve desde `@thatopen/fragments/dist/Worker/worker.mjs`.
 * Recibe `pathname + search`: en dev `worker.mjs?url` es solo el módulo que exporta la URL (unos bytes), no el worker.
 */
export function isHeavyTwinAsset(path: string): boolean {
  if (path.endsWith('?url')) return false;
  return (
    path.startsWith('/models/') ||
    path.startsWith('/3d/') ||
    path.startsWith('/assets/worker-') ||
    /\/@thatopen\/fragments\/dist\/Worker\//.test(path) ||
    path.includes('/node_modules/.vite/deps/@thatopen_fragments')
  );
}
