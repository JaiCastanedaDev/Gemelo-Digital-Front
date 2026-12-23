// Genera dist/_headers para Cloudflare Pages a partir del build: la CSP sale del <meta> de
// dist/index.html (ya incluye los orígenes de VITE_API_BASE_URL / VITE_REALTIME_URL).
import { readFileSync, writeFileSync } from 'node:fs';
import { fileURLToPath } from 'node:url';
import { dirname, join } from 'node:path';

const dist = join(dirname(fileURLToPath(import.meta.url)), '..', 'dist');
const html = readFileSync(join(dist, 'index.html'), 'utf8');
const m = html.match(/http-equiv="Content-Security-Policy"\s+content="([^"]+)"/);
if (!m) throw new Error('dist/index.html no trae la CSP: ¿se ejecutó `vite build`?');
const csp = `${m[1]}; frame-ancestors 'none'`;

const seguridad = [
  `  Content-Security-Policy: ${csp}`,
  '  X-Content-Type-Options: nosniff',
  '  Referrer-Policy: strict-origin-when-cross-origin',
];
const inmutable = '  Cache-Control: public, max-age=31536000, immutable';
const noCache = '  Cache-Control: no-cache';

const out = [
  '/*', ...seguridad,
  '/assets/*', inmutable,
  '/3d/*', inmutable,
  '/index.html', noCache,
  '/models/*', noCache,
  '/',  noCache,
  '',
].join('\n');

writeFileSync(join(dist, '_headers'), out);
console.log('dist/_headers generado');
