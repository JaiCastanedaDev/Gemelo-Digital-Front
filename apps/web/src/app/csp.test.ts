import { readFileSync } from 'node:fs';
import { dirname, resolve } from 'node:path';
import { fileURLToPath } from 'node:url';
import { describe, expect, it } from 'vitest';
import { buildCsp } from './csp';

const directives = (csp: string) =>
  Object.fromEntries(
    csp
      .split(';')
      .map((d) => d.trim())
      .filter(Boolean)
      .map((d) => {
        const [name, ...values] = d.split(/\s+/);
        return [name, values];
      }),
  );

describe('buildCsp', () => {
  it('política base sin orígenes externos', () => {
    const d = directives(buildCsp({}));
    expect(d['default-src']).toEqual(["'self'"]);
    expect(d['script-src']).toEqual(["'self'", "'wasm-unsafe-eval'"]);
    expect(d['style-src']).toEqual(["'self'"]);
    expect(d['worker-src']).toEqual(["'self'", 'blob:']);
    expect(d['img-src']).toEqual(["'self'", 'blob:', 'data:']);
    expect(d['object-src']).toEqual(["'none'"]);
    expect(d['base-uri']).toEqual(["'self'"]);
    expect(d['connect-src']).toEqual(["'self'"]);
  });
  it('nunca permite scripts en línea, eval ni comodines', () => {
    const csp = buildCsp({ apiOrigin: 'https://api.conjunto.co', realtimeOrigin: 'https://rt.conjunto.co' });
    expect(csp).not.toMatch(/script-src[^;]*'unsafe-inline'/);
    expect(csp).not.toMatch(/script-src[^;]*'unsafe-eval'/);
    expect(csp).not.toMatch(/(^|\s)\*(\s|;|$)/);
  });
  it('añade el API y el tiempo real (http y ws) a connect-src', () => {
    const d = directives(buildCsp({ apiOrigin: 'https://api.conjunto.co/', realtimeOrigin: 'https://rt.conjunto.co' }));
    expect(d['connect-src']).toEqual(["'self'", 'https://api.conjunto.co', 'https://rt.conjunto.co', 'wss://rt.conjunto.co']);
  });
  it('no duplica orígenes repetidos', () => {
    const same = directives(buildCsp({ apiOrigin: 'https://api.co', realtimeOrigin: 'https://api.co' }));
    expect(same['connect-src']).toEqual(["'self'", 'https://api.co', 'wss://api.co']);
  });
  it('acepta un tiempo real ws/wss y permite también su par http(s) para el polling de socket.io', () => {
    expect(directives(buildCsp({ realtimeOrigin: 'wss://rt.conjunto.co/socket.io' }))['connect-src']).toEqual([
      "'self'",
      'https://rt.conjunto.co',
      'wss://rt.conjunto.co',
    ]);
    expect(directives(buildCsp({ realtimeOrigin: 'ws://localhost:3001' }))['connect-src']).toEqual([
      "'self'",
      'http://localhost:3001',
      'ws://localhost:3001',
    ]);
    expect(directives(buildCsp({ realtimeOrigin: 'http://localhost:3001' }))['connect-src']).toEqual([
      "'self'",
      'http://localhost:3001',
      'ws://localhost:3001',
    ]);
  });
  it('conserva el puerto y descarta la ruta del API', () => {
    expect(directives(buildCsp({ apiOrigin: 'https://api.co:8443/api/v1' }))['connect-src']).toEqual(["'self'", 'https://api.co:8443']);
  });
  it('un valor sin esquema o con un esquema peligroso detiene el build con un mensaje claro', () => {
    expect(() => buildCsp({ apiOrigin: 'api.conjunto.co' })).toThrow(/VITE_API_BASE_URL="api\.conjunto\.co" no es una URL válida/);
    expect(() => buildCsp({ realtimeOrigin: 'rt.conjunto.co:3001' })).toThrow(/VITE_REALTIME_URL/);
    expect(() => buildCsp({ apiOrigin: 'javascript:alert(1)' })).toThrow(/esquema/);
    expect(() => buildCsp({ apiOrigin: 'wss://api.co' })).toThrow(/solo se permite http:, https:/);
    expect(() => buildCsp({ realtimeOrigin: 'ftp://rt.co' })).toThrow(/esquema/);
  });
  it('los valores vacíos o ausentes no se tratan como error', () => {
    expect(directives(buildCsp({ apiOrigin: '', realtimeOrigin: undefined }))['connect-src']).toEqual(["'self'"]);
  });
  it('no relaja style-src ni añade directivas de excepción (la app no usa estilos en línea)', () => {
    const d = directives(buildCsp({}));
    expect(d['style-src-attr']).toBeUndefined();
    expect(d['style-src-elem']).toBeUndefined();
  });

  it('la CSP de ejemplo de docs/despliegue.md es exactamente la que genera buildCsp para ese entorno', () => {
    const doc = readFileSync(resolve(dirname(fileURLToPath(import.meta.url)), '../../../../docs/despliegue.md'), 'utf8');
    const line = /^Content-Security-Policy: .*$/m.exec(doc)?.[0];
    expect(line, 'la guía debe incluir la línea "Content-Security-Policy: ..."').toBeDefined();
    const sample = buildCsp({ apiOrigin: 'https://api.conjunto.co', realtimeOrigin: 'https://api.conjunto.co' });
    expect(line).toBe(`Content-Security-Policy: ${sample}; frame-ancestors 'none'`);
  });
});
