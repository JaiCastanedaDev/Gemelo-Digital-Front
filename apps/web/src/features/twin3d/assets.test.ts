import { execFileSync } from 'node:child_process';
import { existsSync, readFileSync, statSync } from 'node:fs';
import { dirname, resolve } from 'node:path';
import { fileURLToPath } from 'node:url';
import { describe, expect, it } from 'vitest';

const root = resolve(dirname(fileURLToPath(import.meta.url)), '../../../');
const read = (path: string) => readFileSync(resolve(root, path.startsWith('/') ? path.slice(1) : path));

describe('activos 3D locales', () => {
  it('web-ifc está fijada exacta en 0.0.77 (0.0.78 rompe @thatopen/fragments 3.4.7)', () => {
    const pkg = JSON.parse(read('package.json').toString()) as { dependencies: Record<string, string> };
    expect(pkg.dependencies['web-ifc']).toBe('0.0.77');
    const installed = JSON.parse(read('node_modules/web-ifc/package.json').toString()) as { version: string };
    expect(installed.version).toBe('0.0.77');
  });

  it('el script copia el worker de fragments y el WASM de web-ifc a public/3d', () => {
    execFileSync(process.execPath, [resolve(root, 'scripts/copy-3d-assets.mjs')], { cwd: root });
    const worker = resolve(root, 'public/3d/fragments-worker.mjs');
    const wasm = resolve(root, 'public/3d/web-ifc.wasm');
    expect(existsSync(worker) && statSync(worker).size).toBeGreaterThan(10_000);
    expect(existsSync(wasm) && statSync(wasm).size).toBeGreaterThan(100_000);
    // Un WASM válido empieza por el número mágico \0asm.
    expect([...read('public/3d/web-ifc.wasm').subarray(0, 4)]).toEqual([0x00, 0x61, 0x73, 0x6d]);
  });
});
