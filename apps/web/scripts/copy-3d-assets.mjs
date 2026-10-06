/* global console */
// Copia a public/3d/<versión de web-ifc>/ el WASM que el visor 3D necesita y que el paquete no expone vía `exports`.
// Se sirve desde el propio sitio para no depender de un CDN (uso sin internet, CSP del Plan 5).
// El worker de fragments no se copia: se importa con hash desde el paquete (`@thatopen/fragments/worker?url`).
import { copyFileSync, mkdirSync, rmSync } from 'node:fs';
import { dirname, join, resolve } from 'node:path';
import { fileURLToPath } from 'node:url';
import { packageDir, twinAssetsVersion } from './twin-assets.mjs';

const root = resolve(dirname(fileURLToPath(import.meta.url)), '..');
const version = twinAssetsVersion(root);

// Se borra todo public/3d para no dejar carpetas de versiones viejas.
rmSync(join(root, 'public', '3d'), { recursive: true, force: true });
const target = join(root, 'public', '3d', version);
mkdirSync(target, { recursive: true });
copyFileSync(join(packageDir(root, 'web-ifc'), 'web-ifc.wasm'), join(target, 'web-ifc.wasm'));
console.log(`Activos 3D copiados a public/3d/${version}`);
