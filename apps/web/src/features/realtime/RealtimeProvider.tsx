import type { AlertResidente, Role, TowersResponse } from '@gd/api';
import { applyAlertToCache, queryKeys } from '@gd/query';
import type { RealtimeClient, RealtimeStatus } from '@gd/realtime';
import { useQueryClient } from '@tanstack/react-query';
import { createContext, useCallback, useContext, useEffect, useMemo, useRef, useState, type ReactNode } from 'react';
import { useSession } from '../../app/session/SessionProvider';
import { useToasts } from '../../ui/toast/ToastProvider';
import { createAlertSound, type AlertSound } from './alertSound';
import { alertToast } from './alertToast';
import { BASE_TITLE, useTitleBadge } from './titleBadge';

interface RealtimeContextValue {
  status: RealtimeStatus;
  soundBlocked: boolean;
  enableSound(): Promise<void>;
}

const RealtimeContext = createContext<RealtimeContextValue | null>(null);

interface RealtimeProviderProps {
  createRealtime: (role: Role) => RealtimeClient;
  sound?: AlertSound;
  children: ReactNode;
}

export function RealtimeProvider({ createRealtime, sound, children }: RealtimeProviderProps) {
  const { status: sessionStatus, session } = useSession();
  const queryClient = useQueryClient();
  const { show, clear } = useToasts();
  const notifyTitle = useTitleBadge();
  const [alertSound] = useState<AlertSound>(() => sound ?? createAlertSound());
  const [status, setStatus] = useState<RealtimeStatus>('idle');
  const [soundBlocked, setSoundBlocked] = useState(false);

  const authenticated = sessionStatus === 'authenticated' && session !== null;
  const role = authenticated ? session.claims.role : null;
  const sub = authenticated ? session.claims.sub : null;
  const accessToken = authenticated ? session.accessToken : null;

  const clientRef = useRef<RealtimeClient | null>(null);
  const accessTokenRef = useRef<string | null>(accessToken);
  const tokenAtStartRef = useRef<string | null>(null);

  const handleAlert = useCallback(
    (alert: AlertResidente) => {
      if (!role) return;
      applyAlertToCache(queryClient, role, alert);
      void queryClient.invalidateQueries({ queryKey: queryKeys.dashboard.general() });
      void queryClient.invalidateQueries({ queryKey: queryKeys.towers.list() });
      void queryClient.invalidateQueries({ queryKey: queryKeys.dashboard.structural() });
      void queryClient.invalidateQueries({ queryKey: queryKeys.sensors.list() });
      if (alert.level === 'INFO') return; // el backend no las emite; si llegan, solo se cachean
      const towers = queryClient.getQueryData<TowersResponse>(queryKeys.towers.list())?.towers ?? [];
      const nameOf = (id: string | null | undefined) => towers.find((t) => t.tower_id === id)?.name ?? 'Zonas comunes';
      show(alertToast(alert, towers.length > 0 ? nameOf : undefined));
      notifyTitle(alert.level);
      if (alert.level === 'CRITICAL') {
        void alertSound.play().then((result) => setSoundBlocked(result === 'blocked'));
      }
    },
    [role, queryClient, show, notifyTitle, alertSound],
  );
  const handleAlertRef = useRef(handleAlert);

  useEffect(() => {
    handleAlertRef.current = handleAlert;
  }, [handleAlert]);

  useEffect(() => {
    accessTokenRef.current = accessToken;
  }, [accessToken]);

  // Nada de un usuario debe verlo otro: al cerrar sesión o cambiar de usuario se limpian las
  // notificaciones y el título. Con 'expired' el mismo usuario vuelve a la misma pantalla: se conservan.
  const lastSubRef = useRef<string | null>(null);
  useEffect(() => {
    const differentUser = sub !== null && lastSubRef.current !== null && lastSubRef.current !== sub;
    if (sessionStatus === 'anonymous' || differentUser) {
      clear();
      document.title = BASE_TITLE;
    }
    if (sessionStatus === 'anonymous') lastSubRef.current = null;
    else if (sub !== null) lastSubRef.current = sub;
  }, [sessionStatus, sub, clear]);

  // Un cliente por usuario y rol mientras la sesión está activa.
  useEffect(() => {
    if (!role || !sub) return;
    const client = createRealtime(role);
    clientRef.current = client;
    tokenAtStartRef.current = accessTokenRef.current;
    const offStatus = client.onStatus((next) => {
      setStatus(next);
      if (next !== 'connected') return;
      // En cada conexión (también la primera): recuperar lo emitido entre la consulta HTTP y el handshake,
      // o mientras no había socket.
      void queryClient.invalidateQueries({ queryKey: queryKeys.alerts.all() });
      void queryClient.invalidateQueries({ queryKey: queryKeys.dashboard.general() });
      void queryClient.invalidateQueries({ queryKey: queryKeys.towers.list() });
    });
    const offAlert = client.onAlert((alert) => handleAlertRef.current(alert));
    client.start();
    return () => {
      offStatus();
      offAlert();
      client.stop();
      clientRef.current = null;
      setStatus('idle');
    };
  }, [role, sub, createRealtime, queryClient]);

  // Mismo usuario con token renovado: reconectar para que el servidor vea el nuevo.
  useEffect(() => {
    if (!accessToken || !clientRef.current || accessToken === tokenAtStartRef.current) return;
    tokenAtStartRef.current = accessToken;
    clientRef.current.tokenChanged();
    // El estado del socket sigue en 'connected' durante este reinicio, así que la recarga por
    // reconexión no se dispara: una alerta emitida durante el handshake se perdería sin esto.
    void queryClient.invalidateQueries({ queryKey: queryKeys.alerts.all() });
    void queryClient.invalidateQueries({ queryKey: queryKeys.dashboard.general() });
    void queryClient.invalidateQueries({ queryKey: queryKeys.towers.list() });
  }, [accessToken, queryClient]);

  const enableSound = useCallback(async () => {
    const unlocked = await alertSound.unlock();
    setSoundBlocked(!unlocked);
  }, [alertSound]);

  const value = useMemo(() => ({ status, soundBlocked, enableSound }), [status, soundBlocked, enableSound]);
  return <RealtimeContext.Provider value={value}>{children}</RealtimeContext.Provider>;
}

export function useRealtime(): RealtimeContextValue {
  const value = useContext(RealtimeContext);
  if (!value) throw new Error('useRealtime debe usarse dentro de <RealtimeProvider>');
  return value;
}
