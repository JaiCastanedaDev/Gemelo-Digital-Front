import '@testing-library/jest-dom/vitest';
import { onlineManager } from '@tanstack/react-query';
import { cleanup } from '@testing-library/react';
import { afterAll, afterEach, beforeAll, vi } from 'vitest';
import { resetDb } from '../mocks/db';
import { realtimeBus } from '../mocks/realtimeBus';
import { server } from '../mocks/server';

// jsdom no dibuja canvas: en tests el cargador de ECharts nunca resuelve y se verifican opciones y alternativas de texto.
vi.mock('../ui/chart/echartsLoader', () => ({ loadECharts: () => new Promise(() => {}) }));

beforeAll(() => {
  server.listen({ onUnhandledRequest: 'error' });
  patchXhrSend(); // después de listen(): MSW sustituye XMLHttpRequest al arrancar
});
afterEach(() => {
  cleanup();
  // El onlineManager de TanStack es global: un test que dispara `offline` no debe contagiar a los siguientes.
  onlineManager.setOnline(true);
  server.resetHandlers();
  resetDb();
  realtimeBus.reset();
  window.sessionStorage.clear();
});
afterAll(() => server.close());

/**
 * El interceptor de XHR de MSW no sabe recorrer el `FormData` de jsdom (`forEach` entre implementaciones distintas).
 * Se serializa a multipart a mano antes de enviar, igual que lo haría el navegador.
 */
function patchXhrSend(): void {
  const Base = globalThis.XMLHttpRequest;
  const Patched = class extends Base {
    constructor() {
      super();
      const target: XMLHttpRequest = this as XMLHttpRequest;
      const nativeSend = target.send.bind(target) as (
        body?: Document | XMLHttpRequestBodyInit | null,
      ) => void;
      const send = (body?: Document | XMLHttpRequestBodyInit | null): void => {
        if (!(body instanceof FormData)) return nativeSend(body);
        const boundary = `----gdtest${Math.random().toString(16).slice(2)}`;
        const encoder = new TextEncoder();
        void (async () => {
          const parts: Uint8Array[] = [];
          for (const [name, value] of body.entries()) {
            if (typeof value === 'string') {
              parts.push(
                encoder.encode(
                  `--${boundary}\r\nContent-Disposition: form-data; name="${name}"\r\n\r\n${value}\r\n`,
                ),
              );
            } else {
              const bytes = new Uint8Array(await value.arrayBuffer());
              parts.push(
                encoder.encode(
                  `--${boundary}\r\nContent-Disposition: form-data; name="${name}"; filename="${value.name}"\r\nContent-Type: ${value.type || 'application/octet-stream'}\r\n\r\n`,
                ),
                bytes,
                encoder.encode('\r\n'),
              );
            }
          }
          parts.push(encoder.encode(`--${boundary}--\r\n`));
          const out = new Uint8Array(parts.reduce((n, p) => n + p.length, 0));
          let offset = 0;
          for (const part of parts) {
            out.set(part, offset);
            offset += part.length;
          }
          target.setRequestHeader('Content-Type', `multipart/form-data; boundary=${boundary}`);
          nativeSend(out);
        })();
      };
      // MSW devuelve una instancia con `send` propio: se envuelve con un proxy por encima.
      return new Proxy(target, {
        get(t, key) {
          if (key === 'send') return send;
          const value: unknown = Reflect.get(t, key, t);
          return typeof value === 'function' ? value.bind(t) : value;
        },
        set: (t, key, value) => Reflect.set(t, key, value, t),
      });
    }
  };
  Object.defineProperty(globalThis, 'XMLHttpRequest', { value: Patched, configurable: true, writable: true });
}
