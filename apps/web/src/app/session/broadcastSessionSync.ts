import type { SessionSync } from '@gd/api';

const CHANNEL = 'gd.session';

/**
 * Avisos de rotación del refresh token entre pestañas del mismo origen. Los mensajes no salen del navegador ni del
 * origen: es la misma frontera de confianza que el `sessionStorage` donde ya vive el token. Sin BroadcastChannel no hay
 * sincronización (cada pestaña sigue funcionando sola, como antes).
 */
export function createBroadcastSessionSync(): SessionSync | undefined {
  if (typeof BroadcastChannel === 'undefined') return undefined;
  let channel: BroadcastChannel;
  try {
    channel = new BroadcastChannel(CHANNEL);
  } catch {
    return undefined;
  }
  return {
    publish(rotation) {
      try {
        channel.postMessage(rotation);
      } catch {
        // canal cerrado: la otra pestaña se recupera por la ventana de gracia del backend
      }
    },
    subscribe(listener) {
      const handler = (event: MessageEvent) => listener(event.data);
      channel.addEventListener('message', handler);
      return () => channel.removeEventListener('message', handler);
    },
  };
}
