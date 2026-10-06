/* global console, process */
// Presupuesto del bundle: el chunk de entrada (el <script type="module"> de dist/index.html) no debe pasar de 500 kB.
// Una importación eager de una página, socket.io o ECharts lo subiría sin que nadie lo note.
import { readFileSync, statSync } from 'node:fs';
import { dirname, join, resolve } from 'node:path';
import { fileURLToPath } from 'node:url';

const MAX_BYTES = 500_000;
const dist = join(resolve(dirname(fileURLToPath(import.meta.url)), '..'), 'dist');

const html = readFileSync(join(dist, 'index.html'), 'utf8');
const match = /<script[^>]+type="module"[^>]+src="\/?(assets\/index-[^"]+\.js)"/.exec(html);
if (!match) {
  console.error('check-bundle-size: no se encontró el script de entrada en dist/index.html');
  process.exit(1);
}
const size = statSync(join(dist, match[1])).size;
const kb = (size / 1000).toFixed(1);
if (size > MAX_BYTES) {
  console.error(`check-bundle-size: ${match[1]} pesa ${kb} kB y el presupuesto es ${MAX_BYTES / 1000} kB. Revisa importaciones eager (páginas, socket.io, ECharts).`);
  process.exit(1);
}
console.log(`check-bundle-size: ${match[1]} ${kb} kB (máx. ${MAX_BYTES / 1000} kB)`);
