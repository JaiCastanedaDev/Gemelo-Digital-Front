import type { z } from 'zod';
import { ApiError, ContractDriftError, apiErrorFromBody, apiErrorFromResponse, networkError, type ContractDrift } from './errors';

export const API_PREFIX = '/api/v1';

export type ValidationMode = 'strict' | 'lenient';
export type QueryParams = Record<string, string | number | boolean | null | undefined>;

export interface HttpClientOptions {
  /** Origen del backend; '' para rutas relativas (modo mock en el navegador). */
  baseUrl: string;
  getAccessToken: () => string | null;
  refreshAccessToken: () => Promise<boolean>;
  /** Se usa si el refresh falla: resuelve true cuando el mismo usuario vuelve a iniciar sesión. */
  waitForReauth?: () => Promise<boolean>;
  validation: ValidationMode;
  onContractDrift?: (drift: ContractDrift) => void;
  fetch?: typeof fetch;
  /** Fábricas de XMLHttpRequest y FormData: las inyecta la app (el paquete no toca globales del navegador). */
  createXhr?: () => XhrLike;
  createFormData?: () => FormDataLike;
}

export interface GetOptions<S extends z.ZodType> {
  schema: S;
  query?: QueryParams;
  signal?: AbortSignal;
}

export interface PostOptions<S extends z.ZodType> extends GetOptions<S> {
  body?: unknown;
}

export interface HttpClient {
  get<S extends z.ZodType>(path: string, options: GetOptions<S>): Promise<z.output<S>>;
  post<S extends z.ZodType>(path: string, options: PostOptions<S>): Promise<z.output<S>>;
  getBlob(path: string, options?: { query?: QueryParams; signal?: AbortSignal }): Promise<Blob>;
  upload<S extends z.ZodType>(path: string, options: UploadOptions<S>): Promise<z.output<S>>;
  getBlobByUrl(target: string, options?: { signal?: AbortSignal }): Promise<Blob>;
}

export interface UploadProgress {
  loaded: number;
  total: number;
  lengthComputable: boolean;
}

/**
 * Manejador de evento con parámetro bivariante (sintaxis de método): los manejadores del `XMLHttpRequest` real reciben
 * un `ProgressEvent`, y así el real es asignable a `XhrLike` sin conversiones ni `any`.
 */
export type XhrHandler<E = never> = { bivarianceHack(event: E): void }['bivarianceHack'];

/** Lo mínimo de XMLHttpRequest que se usa (fetch no informa el progreso de subida). Lo inyecta la app. */
export interface XhrLike {
  open(method: string, url: string): void;
  setRequestHeader(name: string, value: string): void;
  send(body: unknown): void;
  abort(): void;
  readonly status: number;
  readonly statusText: string;
  readonly responseText: string;
  getResponseHeader(name: string): string | null;
  upload: { onprogress: XhrHandler<UploadProgress> | null };
  onload: XhrHandler | null;
  onerror: XhrHandler | null;
  onabort: XhrHandler | null;
}

export interface FormDataLike {
  append(name: string, value: unknown, fileName?: string): void;
}

export interface UploadOptions<S extends z.ZodType> {
  schema: S;
  file: unknown;
  fieldName: string;
  fileName?: string;
  onProgress?: (fraction: number) => void;
  signal?: AbortSignal;
}

const MAX_DECODE_PASSES = 16;

/**
 * URL final de un recurso protegido, o null si no queda dentro de `<baseUrl>/api/v1/`.
 * El token solo viaja al backend: nunca a otro host, esquema o ruta.
 */
export function resolveApiUrl(baseUrl: string, target: string): string | null {
  // eslint-disable-next-line no-control-regex
  if (!target || target.includes('\\') || /[\u0000-\u001f\u007f\s]/.test(target)) return null;
  let path: string;
  if (target.startsWith('/') && !target.startsWith('//')) {
    path = target;
  } else {
    // Una URL absoluta solo vale si hay un baseUrl con el mismo origen (con baseUrl '' no hay origen que comparar).
    if (!baseUrl) return null;
    let parsed: URL;
    let base: URL;
    try {
      parsed = new URL(target);
      base = new URL(baseUrl);
    } catch {
      return null;
    }
    if (parsed.origin !== base.origin) return null;
    path = `${parsed.pathname}${parsed.search}`;
  }
  const pathname = path.split(/[?#]/, 1)[0] ?? '';
  if (!pathname.startsWith(`${API_PREFIX}/`)) return null;
  // Se decodifica cada segmento (varias pasadas: un proxy puede decodificar de nuevo) para detectar '.' / '..'
  // codificados y separadores escondidos.
  for (const segment of pathname.split('/')) {
    let current = segment;
    for (let pass = 0; ; pass += 1) {
      if (pass >= MAX_DECODE_PASSES) return null; // codificacion anidada sin fin: se rechaza
      if (current === '.' || current === '..' || current.includes('/') || current.includes('\\')) return null;
      let next: string;
      try {
        next = decodeURIComponent(current);
      } catch {
        return null;
      }
      if (next === current) break;
      current = next;
    }
  }
  return `${baseUrl}${path}`;
}

export function buildUrl(baseUrl: string, path: string, query?: QueryParams): string {
  const params = new URLSearchParams();
  for (const [key, value] of Object.entries(query ?? {})) {
    if (value !== undefined && value !== null && value !== '') params.set(key, String(value));
  }
  const search = params.toString();
  return `${baseUrl}${API_PREFIX}${path}${search ? `?${search}` : ''}`;
}

interface SendInit {
  method: 'GET' | 'POST';
  accept: string;
  query?: QueryParams;
  body?: unknown;
  signal?: AbortSignal;
  redirect?: RequestRedirect;
}

function isAbortError(error: unknown): boolean {
  return typeof error === 'object' && error !== null && (error as { name?: unknown }).name === 'AbortError';
}

export function createHttpClient(options: HttpClientOptions): HttpClient {
  const doFetch: typeof fetch = options.fetch ?? ((input, init) => fetch(input, init));

  async function send(path: string, init: SendInit): Promise<Response> {
    return sendUrl(buildUrl(options.baseUrl, path, init.query), init);
  }

  async function sendUrl(url: string, init: SendInit, retried = false): Promise<Response> {
    const headers: Record<string, string> = { Accept: init.accept };
    const token = options.getAccessToken();
    if (token) headers.Authorization = `Bearer ${token}`;
    let body: string | undefined;
    if (init.body !== undefined) {
      headers['Content-Type'] = 'application/json';
      body = JSON.stringify(init.body);
    }

    let response: Response;
    try {
      response = await doFetch(url, {
        method: init.method,
        headers,
        body,
        signal: init.signal,
        redirect: init.redirect,
      });
    } catch (error) {
      if (isAbortError(error)) throw error;
      throw networkError(error);
    }

    if (response.status === 401 && !retried) {
      let renewed = await options.refreshAccessToken();
      if (!renewed && options.waitForReauth) renewed = await options.waitForReauth();
      if (renewed) return sendUrl(url, init, true);
    }
    if (!response.ok) throw await apiErrorFromResponse(response);
    return response;
  }

  async function parse<S extends z.ZodType>(
    response: Response,
    schema: S,
    method: string,
    path: string,
  ): Promise<z.output<S>> {
    let data: unknown;
    try {
      data = await response.json();
    } catch {
      throw new ApiError({
        status: response.status,
        code: 'INVALID_JSON',
        message: 'La respuesta del servidor no es JSON válido',
      });
    }
    return validate(data, schema, method, path);
  }

  function validate<S extends z.ZodType>(data: unknown, schema: S, method: string, path: string): z.output<S> {
    // Regla: una respuesta que no pasa el esquema NUNCA se entrega cruda, en ningún modo. Se reporta la deriva
    // y se lanza ContractDriftError (la sección se degrada a "formato inesperado"). Los esquemas por rol deben
    // aplicarse siempre: la garantía de que el residente no recibe campos de más depende de este parseo.
    // 'lenient' solo afecta a cómo la app presenta la deriva; los campos extra desconocidos no fallan (z.object los descarta).
    const result = schema.safeParse(data);
    if (result.success) return result.data;
    const drift: ContractDrift = {
      method,
      path,
      issues: result.error.issues.map((issue) => `${issue.path.map(String).join('.') || '(raíz)'}: ${issue.message}`),
    };
    options.onContractDrift?.(drift);
    throw new ContractDriftError(drift);
  }

  function abortError(): Error {
    const error = new Error('Subida cancelada');
    error.name = 'AbortError';
    return error;
  }

  function uploadOnce<S extends z.ZodType>(path: string, upload: UploadOptions<S>): Promise<{ status: number; xhr: XhrLike }> {
    const { createXhr, createFormData } = options;
    if (!createXhr || !createFormData) {
      return Promise.reject(
        new ApiError({ status: 0, code: 'UPLOAD_UNSUPPORTED', message: 'Este entorno no permite subir archivos' }),
      );
    }
    return new Promise((resolve, reject) => {
      if (upload.signal?.aborted) {
        reject(abortError());
        return;
      }
      const xhr = createXhr();
      const form = createFormData();
      form.append(upload.fieldName, upload.file, upload.fileName);
      const onAbort = () => xhr.abort();
      const cleanup = () => {
        upload.signal?.removeEventListener('abort', onAbort);
        xhr.upload.onprogress = null;
      };
      xhr.open('POST', buildUrl(options.baseUrl, path));
      xhr.setRequestHeader('Accept', 'application/json');
      const token = options.getAccessToken();
      if (token) xhr.setRequestHeader('Authorization', `Bearer ${token}`);
      // Sin Content-Type: el navegador pone multipart/form-data con su boundary.
      xhr.upload.onprogress = (event) => {
        if (event.lengthComputable && event.total > 0) upload.onProgress?.(Math.min(1, event.loaded / event.total));
      };
      xhr.onload = () => {
        cleanup();
        resolve({ status: xhr.status, xhr });
      };
      xhr.onerror = () => {
        cleanup();
        reject(networkError(null));
      };
      xhr.onabort = () => {
        cleanup();
        reject(abortError());
      };
      upload.signal?.addEventListener('abort', onAbort, { once: true });
      xhr.send(form);
    });
  }

  async function doUpload<S extends z.ZodType>(path: string, upload: UploadOptions<S>, retried = false): Promise<z.output<S>> {
    const { status, xhr } = await uploadOnce(path, upload);
    if (status === 401 && !retried) {
      let renewed = await options.refreshAccessToken();
      if (!renewed && options.waitForReauth) renewed = await options.waitForReauth();
      // Si el usuario canceló mientras se renovaba la sesión, no se reenvía ni se muestra el 401.
      if (upload.signal?.aborted) throw abortError();
      if (renewed) return doUpload(path, upload, true); // mismo archivo, una sola vez
    }
    let body: unknown = null;
    try {
      body = JSON.parse(xhr.responseText);
    } catch {
      body = null;
    }
    if (status < 200 || status >= 300) {
      throw apiErrorFromBody(status, body, xhr.statusText, xhr.getResponseHeader('Retry-After'));
    }
    if (body === null) {
      throw new ApiError({ status, code: 'INVALID_JSON', message: 'La respuesta del servidor no es JSON válido' });
    }
    return validate(body, upload.schema, 'POST', path);
  }

  return {
    async get(path, { schema, query, signal }) {
      const response = await send(path, { method: 'GET', accept: 'application/json', query, signal });
      return parse(response, schema, 'GET', path);
    },
    async post(path, { schema, query, signal, body }) {
      const response = await send(path, { method: 'POST', accept: 'application/json', query, signal, body });
      return parse(response, schema, 'POST', path);
    },
    async getBlob(path, blobOptions = {}) {
      const response = await send(path, {
        method: 'GET',
        accept: '*/*',
        query: blobOptions.query,
        signal: blobOptions.signal,
      });
      return response.blob();
    },
    upload: (path, uploadOptions) => doUpload(path, uploadOptions),
    async getBlobByUrl(target, blobOptions = {}) {
      const url = resolveApiUrl(options.baseUrl, target);
      if (url === null) throw new ApiError({ status: 0, code: 'UNSAFE_URL', message: 'URL de archivo no permitida' });
      // redirect: 'error': el Bearer solo viaja a la URL ya validada, nunca a un destino al que lo redirijan.
      const response = await sendUrl(url, { method: 'GET', accept: '*/*', signal: blobOptions.signal, redirect: 'error' });
      return response.blob();
    },
  };
}
