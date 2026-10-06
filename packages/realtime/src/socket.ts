import type { Scheduler } from '@gd/api';
import type { ManagerOptions, Socket, SocketOptions } from 'socket.io-client';

export type SocketListener = (...args: unknown[]) => void;

/** Lo mínimo de un socket de Socket.IO que usa el cliente (permite probarlo sin servidor). */
export interface SocketLike {
  readonly connected: boolean;
  /** true mientras socket.io seguirá intentando reconectar por su cuenta. */
  readonly active: boolean;
  connect(): void;
  disconnect(): void;
  on(event: string, listener: SocketListener): void;
  off(event: string, listener: SocketListener): void;
}

export interface SocketFactoryOptions {
  url: string;
  path: string;
  getToken: () => string | null;
}

export type SocketFactory = (options: SocketFactoryOptions) => SocketLike;

export function socketOptions(getToken: () => string | null, path: string): Partial<ManagerOptions & SocketOptions> {
  return {
    path,
    autoConnect: false,
    transports: ['websocket', 'polling'],
    // Sin esto, si el websocket falla (proxy, red corporativa) nunca se prueba polling.
    tryAllTransports: true,
    // Se evalúa en cada (re)conexión: siempre viaja el access token vigente.
    auth: (cb) => cb({ token: getToken() }),
  };
}

type IoFunction = (typeof import('socket.io-client'))['io'];

/** Esperas entre intentos de descargar la librería; el último valor se repite. Es un problema de transporte, no de auth. */
export const IO_LOAD_RETRY_DELAYS_MS = [1_000, 3_000, 10_000, 30_000] as const;

export interface IoSocketFactoryDeps {
  /** Descarga de socket.io-client (se puede reemplazar en pruebas). */
  loadIo?: () => Promise<IoFunction>;
  scheduler?: Scheduler;
}

const defaultLoadIo = async (): Promise<IoFunction> => (await import('socket.io-client')).io;
const defaultScheduler: Scheduler = {
  setTimeout: (fn, ms) => setTimeout(fn, ms),
  clearTimeout: (handle) => clearTimeout(handle as ReturnType<typeof setTimeout>),
};

/**
 * Socket.IO real. La librería (~40 kB) se descarga la primera vez que se conecta, no en el arranque de la app:
 * este socket guarda los listeners y la intención de conectar mientras el módulo llega.
 *
 * Si la descarga falla se avisa con `connect_error` (una vez por intento) y se reintenta con espera creciente
 * mientras se quiera estar conectado. Mientras tanto `active` es true para que el cliente no lo trate como un
 * rechazo de autenticación (no debe llamar a refreshAccessToken por un problema de red). Ojo: el navegador puede
 * cachear un `import()` fallido de la misma URL, así que en un despliegue con el chunk ya inexistente (404) el
 * reintento solo prospera tras recargar la página; ahí la experiencia es el banner de conexión y la recarga.
 */
export function createIoSocketFactory(deps: IoSocketFactoryDeps = {}): SocketFactory {
  const loadIo = deps.loadIo ?? defaultLoadIo;
  const scheduler = deps.scheduler ?? defaultScheduler;
  return ({ url, path, getToken }) => {
    const listeners = new Map<string, Set<SocketListener>>();
    let socket: Socket | null = null;
    let loading = false;
    let wantConnected = false;
    let failures = 0;
    let retryTimer: unknown = null;

    function emitLocal(event: string, payload: unknown) {
      for (const listener of [...(listeners.get(event) ?? [])]) listener(payload);
    }

    function clearRetry() {
      if (retryTimer !== null) scheduler.clearTimeout(retryTimer);
      retryTimer = null;
    }

    function connectLoaded(loaded: Socket) {
      try {
        loaded.connect();
      } catch (error) {
        emitLocal('connect_error', error);
      }
    }

    function scheduleRetry() {
      const delay = IO_LOAD_RETRY_DELAYS_MS[Math.min(failures, IO_LOAD_RETRY_DELAYS_MS.length - 1)] ?? 30_000;
      failures += 1;
      clearRetry();
      retryTimer = scheduler.setTimeout(() => {
        retryTimer = null;
        if (wantConnected) startLoad();
      }, delay);
    }

    function startLoad() {
      if (socket || loading) return;
      loading = true;
      loadIo().then(
        (io) => {
          loading = false;
          failures = 0;
          const created = io(url, socketOptions(getToken, path));
          for (const [event, set] of listeners) for (const listener of set) created.on(event, listener);
          socket = created;
          if (wantConnected) connectLoaded(created);
        },
        (error: unknown) => {
          loading = false;
          if (!wantConnected) return;
          emitLocal('connect_error', error);
          scheduleRetry();
        },
      );
    }

    return {
      get connected() {
        return socket?.connected ?? false;
      },
      get active() {
        return socket ? socket.active : wantConnected;
      },
      connect: () => {
        wantConnected = true;
        if (socket) {
          connectLoaded(socket);
          return;
        }
        if (loading) return;
        clearRetry();
        startLoad();
      },
      disconnect: () => {
        wantConnected = false;
        failures = 0;
        clearRetry();
        socket?.disconnect();
      },
      on: (event, listener) => {
        let set = listeners.get(event);
        if (!set) listeners.set(event, (set = new Set()));
        set.add(listener);
        socket?.on(event, listener);
      },
      off: (event, listener) => {
        listeners.get(event)?.delete(listener);
        socket?.off(event, listener);
      },
    };
  };
}

export const ioSocketFactory: SocketFactory = createIoSocketFactory();
