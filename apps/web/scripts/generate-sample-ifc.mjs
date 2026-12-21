/* global console */
// Regenera public/models/sample-1.ifc y twin-mapping.sample-1.json. Uso: pnpm --filter @gd/web model:generate
import { mkdirSync, writeFileSync } from 'node:fs';
import { dirname, join, resolve } from 'node:path';
import { fileURLToPath } from 'node:url';
import { buildSample } from './sample-ifc.ts';

const target = join(resolve(dirname(fileURLToPath(import.meta.url)), '..'), 'public', 'models');
mkdirSync(target, { recursive: true });
const { ifc, twinMapping } = buildSample();
writeFileSync(join(target, 'sample-1.ifc'), ifc);
writeFileSync(join(target, 'twin-mapping.sample-1.json'), `${JSON.stringify(twinMapping, null, 2)}\n`);
console.log(`Modelo generado: ${twinMapping.mappings.length} sensores`);
