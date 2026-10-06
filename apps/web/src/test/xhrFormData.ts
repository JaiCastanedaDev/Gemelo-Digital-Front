/**
 * Solo para tests. El interceptor de XHR de MSW no sabe recorrer el `FormData` de jsdom (`forEach` entre
 * implementaciones distintas), así que se serializa a multipart a mano antes de enviar, como lo haría el navegador.
 * Debe instalarse después de `server.listen()`, que es quien sustituye `XMLHttpRequest`.
 */
type SendBody = Document | XMLHttpRequestBodyInit | null | undefined;

function quote(value: string): string {
  return value.replace(/\r/g, '%0D').replace(/\n/g, '%0A').replace(/"/g, '%22');
}

async function serialize(form: FormData, boundary: string): Promise<Uint8Array<ArrayBuffer>> {
  const encoder = new TextEncoder();
  const parts: Uint8Array[] = [];
  for (const [name, value] of form.entries()) {
    if (typeof value === 'string') {
      parts.push(
        encoder.encode(
          `--${boundary}\r\nContent-Disposition: form-data; name="${quote(name)}"\r\n\r\n${value}\r\n`,
        ),
      );
    } else {
      const bytes = new Uint8Array(await value.arrayBuffer());
      parts.push(
        encoder.encode(
          `--${boundary}\r\nContent-Disposition: form-data; name="${quote(name)}"; filename="${quote(value.name)}"\r\nContent-Type: ${value.type || 'application/octet-stream'}\r\n\r\n`,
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
  return out;
}

export function installXhrFormData(): void {
  const Base = globalThis.XMLHttpRequest;
  const Patched = class extends Base {
    constructor() {
      super();
      const target: XMLHttpRequest = this as XMLHttpRequest;
      const nativeSend = target.send.bind(target) as (body?: SendBody) => void;
      const nativeAbort = target.abort.bind(target);
      const nativeSetHeader = target.setRequestHeader.bind(target);
      let pending = false; // serializando: la petición real aún no salió
      let aborted = false;
      let callerSetContentType = false;
      let inFlight = false; // enviada y sin respuesta
      let abortEvents = 0;
      target.addEventListener('abort', () => (abortEvents += 1));
      target.addEventListener('loadend', () => (inFlight = false));

      const emit = (type: 'abort' | 'error'): void => {
        target.dispatchEvent(new ProgressEvent(type));
      };

      const send = (body?: SendBody): void => {
        if (!(body instanceof FormData)) return nativeSend(body);
        const boundary = `----gdtest${Math.random().toString(16).slice(2)}`;
        pending = true;
        aborted = false;
        serialize(body, boundary).then(
          (bytes) => {
            if (aborted) return; // abort() ya avisó una sola vez
            pending = false;
            if (!callerSetContentType)
              nativeSetHeader('Content-Type', `multipart/form-data; boundary=${boundary}`);
            inFlight = true;
            nativeSend(bytes);
          },
          () => {
            if (aborted) return;
            pending = false;
            emit('error');
          },
        );
      };

      const abort = (): void => {
        if (pending) {
          pending = false;
          aborted = true;
          nativeAbort(); // en OPENED sin enviar no emite eventos
          emit('abort');
          return;
        }
        const before = abortEvents;
        const wasInFlight = inFlight;
        nativeAbort();
        // El interceptor de MSW no emite 'abort' si el handler aún no respondió; el navegador sí.
        // Esta emulación depende de la versión de MSW (revisar al actualizar) y una respuesta tardía de un
        // handler aún podría disparar 'load' en un xhr ya abortado; los tests no deben depender de eso.
        if (wasInFlight && abortEvents === before) {
          inFlight = false;
          emit('abort');
        }
      };

      const setRequestHeader = (name: string, value: string): void => {
        if (name.toLowerCase() === 'content-type') callerSetContentType = true;
        nativeSetHeader(name, value);
      };

      // MSW devuelve una instancia con `send` propio: se envuelve con un proxy por encima.
      return new Proxy(target, {
        get(t, key) {
          if (key === 'send') return send;
          if (key === 'abort') return abort;
          if (key === 'setRequestHeader') return setRequestHeader;
          const value: unknown = Reflect.get(t, key, t);
          return typeof value === 'function' ? value.bind(t) : value;
        },
        set: (t, key, value) => Reflect.set(t, key, value, t),
      });
    }
  };
  Object.defineProperty(globalThis, 'XMLHttpRequest', { value: Patched, configurable: true, writable: true });
}
