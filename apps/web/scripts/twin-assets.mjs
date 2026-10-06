import { existsSync, readFileSync } from 'node:fs';
import { createRequire } from 'node:module';
import { dirname, join } from 'node:path';

/** Carpeta del paquete: se resuelve su entrada principal y se sube hasta su package.json. */
export function packageDir(root, name) {
  const require = createRequire(join(root, 'package.json'));
  let dir = dirname(require.resolve(name));
  while (!existsSync(join(dir, 'package.json'))) {
    const parent = dirname(dir);
    if (parent === dir) throw new Error(`No se encontró la carpeta de ${name}`);
    dir = parent;
  }
  return dir;
}

/** Versión que se usa como carpeta de los activos 3D: cambia la URL cuando cambia web-ifc (caché segura). */
export function twinAssetsVersion(root) {
  return JSON.parse(readFileSync(join(packageDir(root, 'web-ifc'), 'package.json'), 'utf8')).version;
}
