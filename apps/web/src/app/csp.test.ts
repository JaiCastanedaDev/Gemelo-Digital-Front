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
  it('ignora orígenes inválidos o peligrosos y no los duplica', () => {
    const d = directives(buildCsp({ apiOrigin: 'javascript:alert(1)', realtimeOrigin: 'no es url' }));
    expect(d['connect-src']).toEqual(["'self'"]);
    const same = directives(buildCsp({ apiOrigin: 'https://api.co', realtimeOrigin: 'https://api.co' }));
    expect(same['connect-src']).toEqual(["'self'", 'https://api.co', 'wss://api.co']);
  });
  it('no relaja style-src ni añade directivas de excepción (la app no usa estilos en línea)', () => {
    const d = directives(buildCsp({}));
    expect(d['style-src-attr']).toBeUndefined();
    expect(d['style-src-elem']).toBeUndefined();
  });
});
