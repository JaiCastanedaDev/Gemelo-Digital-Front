/* global console */
// Copia a public/3d los dos archivos que el visor 3D necesita y que los paquetes no exponen vía `exports`.
// Se sirven desde el propio sitio para no depender de un CDN (uso sin internet, CSP del Plan 5).
import { copyFileSync, existsSync, mkdirSync } from 'node:fs';
import { createRequire } from 'node:module';
import { dirname, join, resolve } from 'node:path';
import { fileURLToPath } from 'node:url';

const root = resolve(dirname(fileURLToPath(import.meta.url)), '..');
const require = createRequire(join(root, 'package.json'));

/** Carpeta del paquete: se resuelve su entrada principal y se sube hasta su package.json. */
function packageDir(name) {
  let dir = dirname(require.resolve(name));
  while (!existsSync(join(dir, 'package.json'))) {
    const parent = dirname(dir);
    if (parent === dir) throw new Error(`No se encontró la carpeta de ${name}`);
    dir = parent;
  }
  return dir;
}

const target = join(root, 'public', '3d');
mkdirSync(target, { recursive: true });
copyFileSync(join(packageDir('@thatopen/fragments'), 'dist', 'Worker', 'worker.mjs'), join(target, 'fragments-worker.mjs'));
copyFileSync(join(packageDir('web-ifc'), 'web-ifc.wasm'), join(target, 'web-ifc.wasm'));
console.log('Activos 3D copiados a public/3d');
