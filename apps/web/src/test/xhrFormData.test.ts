import { HttpResponse, http } from 'msw';
import { describe, expect, it, vi } from 'vitest';
import { server } from '../mocks/server';

interface Seen {
  contentType: string | null;
  body: Uint8Array;
}

function useEcho(): { hits: Seen[] } {
  const hits: Seen[] = [];
  server.use(
    http.post('http://localhost/echo', async ({ request }) => {
      hits.push({
        contentType: request.headers.get('content-type'),
        body: new Uint8Array(await request.arrayBuffer()),
      });
      return HttpResponse.json({ ok: true });
    }),
  );
  return { hits };
}

function formWith(file: File): FormData {
  const form = new FormData();
  form.append('evidence', file, file.name);
  return form;
}

type Outcome = 'load' | 'error' | 'abort';

function run(
  xhr: XMLHttpRequest,
  form: FormData,
  abortAfterSend = false,
): Promise<{ events: Outcome[]; status: number }> {
  return new Promise((resolve) => {
    const events: Outcome[] = [];
    const finish = (event: Outcome) => {
      events.push(event);
      setTimeout(() => resolve({ events, status: xhr.status }), 20);
    };
    xhr.onload = () => finish('load');
    xhr.onerror = () => finish('error');
    xhr.onabort = () => finish('abort');
    xhr.open('POST', 'http://localhost/echo');
    xhr.send(form);
    if (abortAfterSend) xhr.abort();
  });
}

describe('XHR con FormData en tests (proxy de jsdom)', () => {
  it('el handler recibe multipart con los bytes del archivo intactos', async () => {
    const { hits } = useEcho();
    const bytes = Uint8Array.from([0, 1, 2, 250, 255, 13, 10]);
    const outcome = await run(
      new XMLHttpRequest(),
      formWith(new File([bytes], 'a"b.png', { type: 'image/png' })),
    );
    expect(outcome).toEqual({ events: ['load'], status: 200 });
    expect(hits).toHaveLength(1);
    expect(hits[0]?.contentType).toMatch(/^multipart\/form-data; boundary=/);
    const text = new TextDecoder('latin1').decode(hits[0]?.body);
    expect(text).toContain('filename="a%22b.png"');
    expect(text).toContain('Content-Type: image/png');
    const start = text.indexOf('\r\n\r\n') + 4;
    expect(Array.from(hits[0]?.body.slice(start, start + bytes.length) ?? [])).toEqual(Array.from(bytes));
  });

  it('no duplica un Content-Type puesto por quien llama', async () => {
    const { hits } = useEcho();
    const xhr = new XMLHttpRequest();
    xhr.open('POST', 'http://localhost/echo');
    xhr.setRequestHeader('Content-Type', 'multipart/form-data; boundary=propio');
    await new Promise<void>((resolve) => {
      xhr.onload = () => resolve();
      xhr.send(formWith(new File([new Uint8Array(2)], 'a.png', { type: 'image/png' })));
    });
    expect(hits[0]?.contentType).toBe('multipart/form-data; boundary=propio');
  });

  it('abort durante la serialización avisa una vez y no envía nada', async () => {
    const { hits } = useEcho();
    const outcome = await run(
      new XMLHttpRequest(),
      formWith(new File([new Uint8Array(4)], 'a.png', { type: 'image/png' })),
      true,
    );
    expect(outcome.events).toEqual(['abort']);
    expect(hits).toHaveLength(0);
  });

  it('un fallo al serializar dispara el evento error sin rechazos sin manejar', async () => {
    const { hits } = useEcho();
    const unhandled = vi.fn();
    process.on('unhandledRejection', unhandled);
    const file = new File([new Uint8Array(4)], 'a.png', { type: 'image/png' });
    vi.spyOn(File.prototype, 'arrayBuffer').mockRejectedValue(new Error('lectura fallida'));
    const outcome = await run(new XMLHttpRequest(), formWith(file));
    process.off('unhandledRejection', unhandled);
    vi.restoreAllMocks();
    expect(outcome.events).toEqual(['error']);
    expect(hits).toHaveLength(0);
    expect(unhandled).not.toHaveBeenCalled();
  });
});
