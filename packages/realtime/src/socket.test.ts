import { describe, expect, it, vi } from 'vitest';
import { createRealtimeClient } from './client';
import { createIoSocketFactory, ioSocketFactory, socketOptions } from './socket';

const ioMock = vi.hoisted(() =>
  vi.fn(() => ({
    connected: false,
    active: true,
    connect: () => undefined,
    disconnect: () => undefined,
    on: () => undefined,
    off: () => undefined,
  })),
);
vi.mock('socket.io-client', () => ({ io: ioMock }));

describe('socketOptions', () => {
  it('prueba websocket y cae a polling, sin conectar solo', () => {
    const options = socketOptions(() => 'tok', '/socket.io');
    expect(options.tryAllTransports).toBe(true);
    expect(options.autoConnect).toBe(false);
    expect(options.transports).toEqual(['websocket', 'polling']);
    expect(options.path).toBe('/socket.io');
  });

  it('envía el token vigente en cada (re)conexión', () => {
    let token: string | null = 'uno';
    const options = socketOptions(() => token, '/socket.io');
    const auth = options.auth;
    if (typeof auth !== 'function') throw new Error('auth debe ser una función');
    const seen: unknown[] = [];
    auth((data) => seen.push(data));
    token = 'dos';
    auth((data) => seen.push(data));
    expect(seen).toEqual([{ token: 'uno' }, { token: 'dos' }]);
  });
});

describe('ioSocketFactory perezoso', () => {
  type Listener = (...args: unknown[]) => void;

  class FakeSocket {
    connected = false;
    active = true;
    connect = vi.fn(() => undefined);
    disconnect = vi.fn(() => undefined);
    handlers = new Map<string, Set<Listener>>();
    on = vi.fn((event: string, listener: Listener) => {
      let set = this.handlers.get(event);
      if (!set) this.handlers.set(event, (set = new Set()));
      set.add(listener);
    });
    off = vi.fn((event: string, listener: Listener) => {
      this.handlers.get(event)?.delete(listener);
    });
    emit(event: string, ...args: unknown[]) {
      for (const listener of [...(this.handlers.get(event) ?? [])]) listener(...args);
    }
  }

  class FakeScheduler {
    timers = new Map<number, { fn: () => void; ms: number }>();
    private next = 1;
    setTimeout = (fn: () => void, ms: number): unknown => {
      const id = this.next++;
      this.timers.set(id, { fn, ms });
      return id;
    };
    clearTimeout = (handle: unknown): void => {
      this.timers.delete(handle as number);
    };
    delays(): number[] {
      return [...this.timers.values()].map((t) => t.ms);
    }
    /** Ejecuta todos los temporizadores pendientes (también los que se creen mientras tanto no: solo la tanda actual). */
    fireAll(): number[] {
      const batch = [...this.timers.entries()];
      for (const [id, entry] of batch) {
        this.timers.delete(id);
        entry.fn();
      }
      return batch.map(([, entry]) => entry.ms);
    }
    /** Ejecuta el único temporizador pendiente y devuelve su espera. */
    fire(): number {
      const [entry] = [...this.timers.entries()];
      if (!entry) throw new Error('no hay temporizador pendiente');
      this.timers.delete(entry[0]);
      entry[1].fn();
      return entry[1].ms;
    }
  }

  /** Cada `loadIo()` queda pendiente hasta que la prueba lo resuelve o lo rechaza. */
  function setup() {
    const scheduler = new FakeScheduler();
    const socket = new FakeSocket();
    const ioCalls: { url: string; options: Record<string, unknown> }[] = [];
    const pending: { resolve: (io: never) => void; reject: (e: unknown) => void }[] = [];
    let loads = 0;
    const settle = async () => {
      await Promise.resolve();
      await Promise.resolve();
    };
    const factory = createIoSocketFactory({
      scheduler,
      loadIo: () => {
        loads += 1;
        return new Promise((resolve, reject) => pending.push({ resolve, reject }));
      },
    });
    let token: string | null = 'tok';
    const sock = factory({ url: 'http://x', path: '/socket.io', getToken: () => token });
    return {
      socket,
      ioCalls,
      sock,
      scheduler,
      loads: () => loads,
      setToken: (t: string | null) => {
        token = t;
      },
      async resolveLoad() {
        const io = ((url: string, options: Record<string, unknown>) => {
          ioCalls.push({ url, options });
          return socket;
        }) as never;
        pending.shift()?.resolve(io);
        await settle();
      },
      async rejectLoad(error: unknown) {
        pending.shift()?.reject(error);
        await settle();
      },
    };
  }

  it('los listeners registrados antes de la carga se repiten en el socket real', async () => {
    const h = setup();
    const onAlert = vi.fn();
    h.sock.on('alert:new', onAlert);
    h.sock.connect();
    await h.resolveLoad();
    h.socket.emit('alert:new', 1);
    expect(onAlert).toHaveBeenCalledWith(1);
    expect(h.socket.connect).toHaveBeenCalledTimes(1);
  });

  it('un listener quitado antes de la carga no se repite, y quitado después se retira del socket vivo', async () => {
    const h = setup();
    const removed = vi.fn();
    const kept = vi.fn();
    h.sock.on('a', removed);
    h.sock.on('a', kept);
    h.sock.off('a', removed);
    h.sock.connect();
    await h.resolveLoad();
    h.socket.emit('a', 1);
    expect(removed).not.toHaveBeenCalled();
    expect(kept).toHaveBeenCalledTimes(1);
    h.sock.off('a', kept);
    expect(h.socket.off).toHaveBeenCalledWith('a', kept);
    h.socket.emit('a', 2);
    expect(kept).toHaveBeenCalledTimes(1);
  });

  it('disconnect() durante la carga evita que se conecte después', async () => {
    const h = setup();
    h.sock.connect();
    h.sock.disconnect();
    await h.resolveLoad();
    expect(h.ioCalls).toHaveLength(1);
    expect(h.socket.connect).not.toHaveBeenCalled();
  });

  it('connect() dos veces durante una misma carga conecta una sola vez', async () => {
    const h = setup();
    h.sock.connect();
    h.sock.connect();
    expect(h.loads()).toBe(1);
    await h.resolveLoad();
    expect(h.socket.connect).toHaveBeenCalledTimes(1);
  });

  it('el token del handshake se evalúa al conectar, después de la carga', async () => {
    const h = setup();
    h.sock.connect();
    h.setToken('nuevo');
    await h.resolveLoad();
    const auth = h.ioCalls[0]?.options.auth;
    if (typeof auth !== 'function') throw new Error('auth debe ser una función');
    const seen: unknown[] = [];
    auth((data: unknown) => seen.push(data));
    expect(seen).toEqual([{ token: 'nuevo' }]);
  });

  it('si la descarga falla avisa con connect_error una vez por intento y reintenta con espera creciente', async () => {
    const h = setup();
    const onError = vi.fn();
    h.sock.on('connect_error', onError);
    h.sock.connect();
    h.sock.connect(); // no duplica el intento ni el aviso
    await h.rejectLoad(new Error('chunk'));
    expect(onError).toHaveBeenCalledTimes(1);
    expect(h.sock.active).toBe(true); // el cliente no lo trata como rechazo de auth
    expect(h.scheduler.fire()).toBe(1_000);
    expect(h.loads()).toBe(2);
    await h.rejectLoad(new Error('chunk'));
    expect(h.scheduler.fire()).toBe(3_000);
    await h.rejectLoad(new Error('chunk'));
    expect(h.scheduler.fire()).toBe(10_000);
    await h.rejectLoad(new Error('chunk'));
    expect(h.scheduler.fire()).toBe(30_000);
    await h.rejectLoad(new Error('chunk'));
    expect(h.scheduler.fire()).toBe(30_000);
    expect(onError).toHaveBeenCalledTimes(5);
    await h.resolveLoad(); // al llegar el módulo, conecta
    expect(h.socket.connect).toHaveBeenCalledTimes(1);
  });

  it('un connect() posterior a un fallo vuelve a intentar la descarga de inmediato', async () => {
    const h = setup();
    h.sock.connect();
    await h.rejectLoad(new Error('chunk'));
    expect(h.scheduler.timers.size).toBe(1);
    h.sock.connect();
    expect(h.scheduler.timers.size).toBe(0);
    expect(h.loads()).toBe(2);
  });

  it('disconnect() cancela los reintentos y un fallo posterior no avisa ni reintenta', async () => {
    const h = setup();
    const onError = vi.fn();
    h.sock.on('connect_error', onError);
    h.sock.connect();
    await h.rejectLoad(new Error('chunk'));
    h.sock.disconnect();
    expect(h.scheduler.timers.size).toBe(0);
    expect(h.sock.active).toBe(false);
    h.sock.connect();
    h.sock.disconnect();
    await h.rejectLoad(new Error('chunk'));
    expect(onError).toHaveBeenCalledTimes(1);
    expect(h.scheduler.timers.size).toBe(0);
  });

  it('si loaded.connect() lanza se informa como connect_error', async () => {
    const h = setup();
    const onError = vi.fn();
    h.sock.on('connect_error', onError);
    h.socket.connect.mockImplementation(() => {
      throw new Error('boom');
    });
    h.sock.connect();
    await h.resolveLoad();
    expect(onError).toHaveBeenCalledTimes(1);
  });

  it('un fallo de descarga no provoca refreshAccessToken en el cliente (no es un rechazo de auth)', async () => {
    const scheduler = new FakeScheduler();
    const refreshAccessToken = vi.fn(async () => true);
    const client = createRealtimeClient({
      url: 'http://x',
      role: 'ADMIN',
      getAccessToken: () => 'tok',
      refreshAccessToken,
      socketFactory: createIoSocketFactory({ scheduler, loadIo: () => Promise.reject(new Error('chunk')) }),
      scheduler,
    });
    const flush = async () => {
      for (let i = 0; i < 5; i += 1) await Promise.resolve();
    };
    client.start();
    await flush();
    // Solo el reintento propio del socket (1 s); un reintento de auth tendría espera 0.
    expect(scheduler.delays()).toEqual([1_000]);
    // Varias rondas: se disparan todos los temporizadores (del socket y, si existieran, de auth).
    const fired: number[] = [];
    for (let round = 0; round < 6; round += 1) {
      fired.push(...scheduler.fireAll());
      await flush();
    }
    expect(fired).toEqual([1_000, 3_000, 10_000, 30_000, 30_000, 30_000]);
    expect(refreshAccessToken).not.toHaveBeenCalled();
    expect(client.getStatus()).toBe('reconnecting');
    client.stop();
    expect(scheduler.timers.size).toBe(0);
  });

  it('el módulo por defecto (socket.io-client) se importa al conectar y no usa globales del navegador', async () => {
    expect('window' in globalThis).toBe(false);
    const sock = ioSocketFactory({ url: 'http://x', path: '/socket.io', getToken: () => null });
    expect(sock.connected).toBe(false);
    sock.on('connect', () => undefined);
    sock.connect();
    await vi.waitFor(() => expect(ioMock).toHaveBeenCalledTimes(1));
    sock.disconnect();
  });
});
