import type { Plugin } from 'vite';

function originOf(value: string | undefined): string | null {
  if (!value) return null;
  try {
    const url = new URL(value);
    return url.protocol === 'https:' || url.protocol === 'http:' ? url.origin : null;
  } catch {
    return null;
  }
}

/** Política de seguridad de contenido del build. Sin scripts en línea ni eval; WASM solo para el visor 3D. */
export function buildCsp(input: { apiOrigin?: string; realtimeOrigin?: string }): string {
  const connect = new Set<string>(["'self'"]);
  const api = originOf(input.apiOrigin);
  if (api) connect.add(api);
  const realtime = originOf(input.realtimeOrigin);
  if (realtime) {
    connect.add(realtime);
    connect.add(realtime.replace(/^http/, 'ws'));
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
