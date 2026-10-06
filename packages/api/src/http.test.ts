import { describe, expect, it, vi } from 'vitest';
import { z } from 'zod';
import { ApiError, ContractDriftError } from './errors';
import { buildUrl, createHttpClient, resolveApiUrl, type HttpClientOptions, type XhrLike } from './http';

const json = (status: number, body: unknown, headers: Record<string, string> = {}) =>
  new Response(JSON.stringify(body), { status, headers: { 'Content-Type': 'application/json', ...headers } });

const okSchema = z.object({ ok: z.boolean() });

function setup(responses: Response[], overrides: Partial<HttpClientOptions> = {}) {
  let token = 'token-1';
  // eslint-disable-next-line @typescript-eslint/no-unused-vars
  const fetchMock = vi.fn(async (_input: RequestInfo | URL, _init?: RequestInit) => {
    const next = responses.shift();
    if (!next) throw new Error('sin respuesta preparada');
    return next;
  });
  const refreshAccessToken = vi.fn(async () => {
    token = 'token-2';
    return true;
  });
  const client = createHttpClient({
    baseUrl: 'http://api.test',
    getAccessToken: () => token,
    refreshAccessToken,
    validation: 'strict',
    fetch: fetchMock as unknown as typeof fetch,
    ...overrides,
  });
  const authHeader = (call: number) =>
    (fetchMock.mock.calls[call]?.[1]?.headers as Record<string, string> | undefined)?.Authorization;
  return { client, fetchMock, refreshAccessToken, authHeader };
}

describe('buildUrl', () => {
  it('antepone /api/v1 y omite parámetros vacíos', () => {
    expect(buildUrl('http://api.test', '/alerts', { level: 'CRITICAL', acknowledged: false, x: null, y: undefined, z: '' })).toBe(
      'http://api.test/api/v1/alerts?level=CRITICAL&acknowledged=false',
    );
  });
});

describe('createHttpClient', () => {
  it('envía el Bearer y valida la respuesta', async () => {
    const { client, authHeader } = setup([json(200, { ok: true })]);
    await expect(client.get('/x', { schema: okSchema })).resolves.toEqual({ ok: true });
    expect(authHeader(0)).toBe('Bearer token-1');
  });

  it('ante 401 renueva el token y reintenta una vez', async () => {
    const { client, refreshAccessToken, authHeader } = setup([json(401, {}), json(200, { ok: true })]);
    await expect(client.get('/x', { schema: okSchema })).resolves.toEqual({ ok: true });
    expect(refreshAccessToken).toHaveBeenCalledTimes(1);
    expect(authHeader(1)).toBe('Bearer token-2');
  });

  it('no entra en bucle: un segundo 401 se propaga', async () => {
    const { client, refreshAccessToken } = setup([json(401, {}), json(401, {})]);
    await expect(client.get('/x', { schema: okSchema })).rejects.toMatchObject({ status: 401 });
    expect(refreshAccessToken).toHaveBeenCalledTimes(1);
  });

  it('si el refresh falla espera la re-autenticación y reintenta', async () => {
    const waitForReauth = vi.fn(async () => true);
    const { client } = setup([json(401, {}), json(200, { ok: true })], {
      refreshAccessToken: async () => false,
      waitForReauth,
    });
    await expect(client.get('/x', { schema: okSchema })).resolves.toEqual({ ok: true });
    expect(waitForReauth).toHaveBeenCalledTimes(1);
  });

  it('si no hay re-autenticación propaga el 401', async () => {
    const { client } = setup([json(401, { error: { code: 'TOKEN_EXPIRED', message: 'expiró' } })], {
      refreshAccessToken: async () => false,
      waitForReauth: async () => false,
    });
    await expect(client.get('/x', { schema: okSchema })).rejects.toMatchObject({ status: 401, code: 'TOKEN_EXPIRED' });
  });

  it('convierte 422 en ApiError con errores por campo', async () => {
    const { client } = setup([
      json(422, { error: { code: 'VALIDATION_ERROR', message: 'x', details: [{ path: 'description', message: 'corta' }] } }),
    ]);
    const err = await client.post('/maintenance', { schema: okSchema, body: { description: 'a' } }).catch((e: unknown) => e);
    expect(err).toBeInstanceOf(ApiError);
    expect((err as ApiError).fieldErrors).toEqual([{ path: 'description', message: 'corta' }]);
  });

  it('envía el cuerpo como JSON en POST', async () => {
    const { client, fetchMock } = setup([json(200, { ok: true })]);
    await client.post('/x', { schema: okSchema, body: { a: 1 } });
    const init = fetchMock.mock.calls[0]?.[1];
    expect(init?.method).toBe('POST');
    expect(init?.body).toBe('{"a":1}');
    expect((init?.headers as Record<string, string>)['Content-Type']).toBe('application/json');
  });

  it('modo strict: una respuesta fuera de contrato lanza ContractDriftError y la reporta', async () => {
    const onContractDrift = vi.fn();
    const { client } = setup([json(200, { ok: 'sí' })], { onContractDrift });
    await expect(client.get('/x', { schema: okSchema })).rejects.toBeInstanceOf(ContractDriftError);
    expect(onContractDrift).toHaveBeenCalledWith(expect.objectContaining({ method: 'GET', path: '/x' }));
  });

  it('modo lenient: reporta la deriva y también lanza ContractDriftError (no devuelve datos sin validar)', async () => {
    const onContractDrift = vi.fn();
    const { client } = setup([json(200, { ok: 'sí' })], { validation: 'lenient', onContractDrift });
    await expect(client.get('/x', { schema: okSchema })).rejects.toBeInstanceOf(ContractDriftError);
    expect(onContractDrift).toHaveBeenCalledTimes(1);
  });

  it('modo lenient: una lista con un campo extra que falla otro campo requerido no filtra el campo extra', async () => {
    const residentListSchema = z.object({ count: z.number(), data: z.array(z.object({ id: z.string(), name: z.string() })) });
    const onContractDrift = vi.fn();
    const { client } = setup([json(200, { count: 1, data: [{ id: 's-1', value: 42 }] })], {
      validation: 'lenient',
      onContractDrift,
    });
    const outcome = await client.get('/sensors', { schema: residentListSchema }).then(
      (value) => ({ value }),
      (error: unknown) => ({ error }),
    );
    expect(outcome).not.toHaveProperty('value');
    expect((outcome as { error: unknown }).error).toBeInstanceOf(ContractDriftError);
    expect(onContractDrift).toHaveBeenCalledTimes(1);
  });

  it('un fallo de red se convierte en ApiError status 0', async () => {
    const client = createHttpClient({
      baseUrl: '',
      getAccessToken: () => null,
      refreshAccessToken: async () => false,
      validation: 'strict',
      fetch: (async () => {
        throw new TypeError('Failed to fetch');
      }) as unknown as typeof fetch,
    });
    await expect(client.get('/x', { schema: okSchema })).rejects.toMatchObject({ status: 0, code: 'NETWORK_ERROR' });
  });

  it('getBlob devuelve el binario', async () => {
    const { client } = setup([new Response('%PDF', { status: 200, headers: { 'Content-Type': 'application/pdf' } })]);
    const blob = await client.getBlob('/reports/structural_health');
    expect(await blob.text()).toBe('%PDF');
  });
});


class FakeXhr implements XhrLike {
  static instances: FakeXhr[] = [];
  method = '';
  url = '';
  headers: Record<string, string> = {};
  body: unknown = null;
  status = 0;
  statusText = '';
  responseText = '';
  aborted = false;
  upload: XhrLike['upload'] = { onprogress: null };
  onload: (() => void) | null = null;
  onerror: (() => void) | null = null;
  onabort: (() => void) | null = null;
  constructor() {
    FakeXhr.instances.push(this);
  }
  open(method: string, url: string) {
    this.method = method;
    this.url = url;
  }
  setRequestHeader(name: string, value: string) {
    this.headers[name] = value;
  }
  send(body: unknown) {
    this.body = body;
  }
  abort() {
    this.aborted = true;
    this.onabort?.();
  }
  getResponseHeader() {
    return null;
  }
  respond(status: number, body: unknown) {
    this.status = status;
    this.responseText = typeof body === 'string' ? body : JSON.stringify(body);
    this.onload?.();
  }
}

class FakeForm {
  entries: Array<[string, unknown, string | undefined]> = [];
  append(name: string, value: unknown, fileName?: string) {
    this.entries.push([name, value, fileName]);
  }
}

const taskSchema = z.object({ id: z.string(), status: z.string() });
const file = { size: 3, type: 'image/png' };

function uploadClient(overrides: Partial<Parameters<typeof createHttpClient>[0]> = {}) {
  FakeXhr.instances = [];
  let token = 'tok-1';
  const refresh = vi.fn(async () => {
    token = 'tok-2';
    return true;
  });
  const client = createHttpClient({
    baseUrl: 'https://api.test',
    getAccessToken: () => token,
    refreshAccessToken: refresh,
    validation: 'strict',
    createXhr: () => new FakeXhr(),
    createFormData: () => new FakeForm(),
    ...overrides,
  });
  return { client, refresh };
}
const settle = () => new Promise<void>((resolve) => setTimeout(resolve, 0));

describe('upload', () => {
  it('envía multipart con Bearer, informa el progreso y valida la respuesta', async () => {
    const { client } = uploadClient();
    const progress: number[] = [];
    const promise = client.upload('/maintenance/t1/complete', {
      schema: taskSchema, file, fieldName: 'evidence', fileName: 'foto.png', onProgress: (f) => progress.push(f),
    });
    await settle();
    const xhr = FakeXhr.instances[0]!;
    expect(xhr.method).toBe('POST');
    expect(xhr.url).toBe('https://api.test/api/v1/maintenance/t1/complete');
    expect(xhr.headers.Authorization).toBe('Bearer tok-1');
    expect(xhr.headers['Content-Type']).toBeUndefined(); // lo pone el navegador con el boundary
    expect((xhr.body as FakeForm).entries).toEqual([['evidence', file, 'foto.png']]);
    xhr.upload.onprogress?.({ loaded: 1, total: 4, lengthComputable: true });
    xhr.upload.onprogress?.({ loaded: 9, total: 4, lengthComputable: true });
    xhr.respond(200, { id: 't1', status: 'DONE' });
    await expect(promise).resolves.toEqual({ id: 't1', status: 'DONE' });
    expect(progress).toEqual([0.25, 1]);
    expect(xhr.upload.onprogress).toBeNull(); // el cleanup suelta el manejador de progreso
  });

  it('tras un 401 renueva el token y reenvía el mismo archivo una sola vez', async () => {
    const { client, refresh } = uploadClient();
    const promise = client.upload('/x', { schema: taskSchema, file, fieldName: 'evidence' });
    await settle();
    FakeXhr.instances[0]!.respond(401, { error: { code: 'UNAUTHORIZED', message: 'x' } });
    await settle();
    expect(refresh).toHaveBeenCalledTimes(1);
    const second = FakeXhr.instances[1]!;
    expect(second.headers.Authorization).toBe('Bearer tok-2');
    expect((second.body as FakeForm).entries[0]?.[1]).toBe(file);
    second.respond(401, { error: { code: 'UNAUTHORIZED', message: 'x' } });
    await expect(promise).rejects.toMatchObject({ status: 401 });
    expect(FakeXhr.instances).toHaveLength(2);
  });

  it('cancelar mientras se renueva la sesión no reenvía ni muestra el 401', async () => {
    let finish: (ok: boolean) => void = () => {};
    const refresh = vi.fn(() => new Promise<boolean>((resolve) => { finish = resolve; }));
    const { client } = uploadClient({ refreshAccessToken: refresh });
    const controller = new AbortController();
    const outcome = client
      .upload('/x', { schema: taskSchema, file, fieldName: 'evidence', signal: controller.signal })
      .then(() => null, (error: unknown) => error);
    await settle();
    FakeXhr.instances[0]!.respond(401, { error: { code: 'UNAUTHORIZED', message: 'x' } });
    await settle();
    expect(refresh).toHaveBeenCalledTimes(1);
    controller.abort();
    finish(true);
    expect(await outcome).toMatchObject({ name: 'AbortError' });
    expect(FakeXhr.instances).toHaveLength(1);
  });

  it('413 es un ApiError con el código del servidor', async () => {
    const { client } = uploadClient();
    const promise = client.upload('/x', { schema: taskSchema, file, fieldName: 'evidence' });
    await settle();
    FakeXhr.instances[0]!.respond(413, { error: { code: 'UPLOAD_TOO_LARGE', message: 'Muy grande' } });
    await expect(promise).rejects.toMatchObject({ name: 'ApiError', status: 413, code: 'UPLOAD_TOO_LARGE' });
  });

  it('un fallo de red es NETWORK_ERROR y abortar rechaza con AbortError', async () => {
    const { client } = uploadClient();
    const failed = client.upload('/x', { schema: taskSchema, file, fieldName: 'evidence' });
    await settle();
    FakeXhr.instances[0]!.onerror?.();
    await expect(failed).rejects.toMatchObject({ code: 'NETWORK_ERROR' });

    const controller = new AbortController();
    const aborted = client.upload('/x', { schema: taskSchema, file, fieldName: 'evidence', signal: controller.signal });
    await settle();
    controller.abort();
    await expect(aborted).rejects.toMatchObject({ name: 'AbortError' });
    expect(FakeXhr.instances[1]!.aborted).toBe(true);
  });

  it('una respuesta fuera de contrato lanza ContractDriftError y sin transporte lanza UPLOAD_UNSUPPORTED', async () => {
    const { client } = uploadClient();
    const drift = client.upload('/x', { schema: taskSchema, file, fieldName: 'evidence' });
    await settle();
    FakeXhr.instances[0]!.respond(200, { nada: true });
    await expect(drift).rejects.toMatchObject({ name: 'ContractDriftError' });

    const { client: bare } = uploadClient({ createXhr: undefined, createFormData: undefined });
    await expect(bare.upload('/x', { schema: taskSchema, file, fieldName: 'evidence' })).rejects.toMatchObject({
      code: 'UPLOAD_UNSUPPORTED',
    });
  });
});

describe('resolveApiUrl / getBlobByUrl', () => {
  it('acepta rutas del API y URLs absolutas del mismo origen', () => {
    expect(resolveApiUrl('https://api.test', '/api/v1/uploads/a.png')).toBe('https://api.test/api/v1/uploads/a.png');
    expect(resolveApiUrl('https://api.test', 'https://api.test/api/v1/uploads/a.png')).toBe(
      'https://api.test/api/v1/uploads/a.png',
    );
    expect(resolveApiUrl('', '/api/v1/uploads/a.png')).toBe('/api/v1/uploads/a.png');
  });
  it('rechaza otros orígenes, esquemas, rutas fuera del API y trucos de ruta', () => {
    for (const target of [
      'https://evil.test/api/v1/uploads/a.png',
      '//evil.test/api/v1/uploads/a.png',
      'javascript:alert(1)',
      'data:text/html,x',
      '/otra/ruta.png',
      '/api/v1/../admin',
      '/api/v1/uploads/%2e%2e/secreto',
      '\\\\evil.test\\api\\v1\\x',
      'https://api.test.evil.test/api/v1/x',
      '',
    ]) {
      expect(resolveApiUrl('https://api.test', target), target).toBeNull();
    }
    expect(resolveApiUrl('', 'https://api.test/api/v1/uploads/a.png')).toBeNull();
  });
  it('rechaza puntos codificados, doble codificación, control y absolutas sin baseUrl', () => {
    for (const target of [
      '/api/v1/uploads/%2E%2E/x',
      '/api/v1/uploads/%252e%252e/x',
      '/api/v1/uploads/%25252e%25252e/x',
      '/api/v1/uploads/%2525252e%2525252e/x',
      '/api/v1/uploads/%2e/x',
      '/api/v1/uploads/..%2fadmin',
      '/api/v1/uploads/a%5cb',
      '/api/v1/uploads/%zz',
      '/api/v1/	x',
      '/api/v1',
      'http://api.test/api/v1/x',
      'https://api.test:8443/api/v1/x',
      'https://api.test/api/v1/../admin',
      'https://api.test/api/v1/%2e%2e/admin',
      'api/v1/x',
    ]) {
      expect(resolveApiUrl('https://api.test', target), target).toBeNull();
    }
    for (const target of ['https://api.test/api/v1/uploads/a.png', 'http://api.test/api/v1/x', '//api.test/api/v1/x', 'javascript:1']) {
      expect(resolveApiUrl('', target), target).toBeNull();
    }
  });
  it('getBlobByUrl no hace ninguna petición a una URL insegura', async () => {
    const fetchSpy = vi.fn(async () => new Response('x'));
    const client = createHttpClient({
      baseUrl: 'https://api.test',
      getAccessToken: () => 'tok',
      refreshAccessToken: async () => false,
      validation: 'strict',
      fetch: fetchSpy,
    });
    await expect(client.getBlobByUrl('https://evil.test/api/v1/x')).rejects.toBeInstanceOf(ApiError);
    await expect(client.getBlobByUrl('https://evil.test/api/v1/x')).rejects.toMatchObject({ code: 'UNSAFE_URL' });
    expect(fetchSpy).not.toHaveBeenCalled();
    await client.getBlobByUrl('/api/v1/uploads/a.png');
    expect(fetchSpy).toHaveBeenCalledTimes(1);
    const [url, init] = fetchSpy.mock.calls[0] as unknown as [string, { headers: Record<string, string> }];
    expect(url).toBe('https://api.test/api/v1/uploads/a.png');
    expect(init.headers.Authorization).toBe('Bearer tok');
    expect((init as unknown as { redirect: string }).redirect).toBe('error');
  });
});
