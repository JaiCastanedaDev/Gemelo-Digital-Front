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

/**
 * Socket.IO real. La librería (~40 kB) se descarga la primera vez que se conecta, no en el arranque de la app:
 * este socket guarda los listeners y la intención de conectar mientras el módulo llega.
 */
export const ioSocketFactory: SocketFactory = ({ url, path, getToken }) => {
  const listeners = new Map<string, Set<SocketListener>>();
  let socket: Socket | null = null;
  let pending: Promise<Socket> | null = null;
  let wantConnected = false;

  function load(): Promise<Socket> {
    pending ??= import('socket.io-client').then(({ io }) => {
      const created = io(url, socketOptions(getToken, path));
      for (const [event, set] of listeners) for (const listener of set) created.on(event, listener);
      socket = created;
      return created;
    });
    return pending;
  }

  return {
    get connected() {
      return socket?.connected ?? false;
    },
    get active() {
      return socket?.active ?? false;
    },
    connect: () => {
      wantConnected = true;
      load().then(
        (loaded) => {
          if (wantConnected) loaded.connect();
        },
        (error: unknown) => {
          // No se pudo descargar la librería: se informa como un rechazo para que el cliente reintente.
          pending = null;
          for (const listener of [...(listeners.get('connect_error') ?? [])]) listener(error);
        },
      );
    },
    disconnect: () => {
      wantConnected = false;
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
