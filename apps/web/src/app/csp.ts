import type { Plugin } from 'vite';

interface Parsed {
  origin: string;
  protocol: string;
}

/** Origen de un valor `VITE_*`. Vacío = no configurado (null); un valor presente pero inválido es un error de build. */
function originOf(name: string, value: string | undefined, protocols: readonly string[]): Parsed | null {
  if (!value) return null;
  let url: URL;
  try {
    url = new URL(value);
  } catch {
    throw new Error(
      `${name}="${value}" no es una URL válida: incluye el esquema (${protocols.join(', ')}), p. ej. https://api.conjunto.co`,
    );
  }
  if (!protocols.includes(url.protocol)) {
    throw new Error(`${name}="${value}" usa el esquema "${url.protocol}": solo se permite ${protocols.join(', ')}`);
  }
  return { origin: url.origin, protocol: url.protocol };
}

/**
 * Política de seguridad de contenido del build. Sin scripts en línea ni eval; WASM solo para el visor 3D.
 * El tiempo real acepta http(s) o ws(s): siempre se permiten ambas formas (socket.io empieza con polling HTTP y
 * luego sube a WebSocket). Un origen presente pero sin esquema o con otro esquema detiene el build.
 */
export function buildCsp(input: { apiOrigin?: string; realtimeOrigin?: string }): string {
  const connect = new Set<string>(["'self'"]);
  const api = originOf('VITE_API_BASE_URL', input.apiOrigin, ['http:', 'https:']);
  if (api) connect.add(api.origin);
  const realtime = originOf('VITE_REALTIME_URL', input.realtimeOrigin, ['http:', 'https:', 'ws:', 'wss:']);
  if (realtime) {
    const secure = realtime.protocol === 'https:' || realtime.protocol === 'wss:';
    const host = realtime.origin.replace(/^[a-z]+:\/\//, '');
    connect.add(`${secure ? 'https' : 'http'}://${host}`);
    connect.add(`${secure ? 'wss' : 'ws'}://${host}`);
  }
  return [
    "default-src 'self'",
    "script-src 'self' 'wasm-unsafe-eval'",
    "style-src 'self'",
    "img-src 'self' blob: data:",
    "font-src 'self'",
    `connect-src ${[...connect].join(' ')}`,
    "worker-src 'self' blob:",
    "object-src 'none'",
    "base-uri 'self'",
    "form-action 'self'",
    "frame-src 'none'",
  ].join('; ');
}

/** Inserta la CSP solo en el build: el servidor de desarrollo de Vite necesita scripts en línea para HMR. */
export function cspMetaPlugin(env: Record<string, string>): Plugin {
  return {
    name: 'gd-csp-meta',
    apply: 'build',
    transformIndexHtml(html) {
      const content = buildCsp({
        apiOrigin: env.VITE_API_BASE_URL,
        realtimeOrigin: env.VITE_REALTIME_URL || env.VITE_API_BASE_URL,
      });
      return html.replace('<head>', `<head>\n    <meta http-equiv="Content-Security-Policy" content="${content}" />`);
    },
  };
}
