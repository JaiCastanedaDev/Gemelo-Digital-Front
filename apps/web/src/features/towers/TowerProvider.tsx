import type { Tower, TowerCommon, TowerScope } from '@gd/api';
import { useTowers } from '@gd/query';
import { createContext, useCallback, useContext, useEffect, useMemo, useState, type ReactNode } from 'react';
import { useSearchParams } from 'react-router';
import styles from './Towers.module.css';

export const TOWER_PARAM = 'torre';
export const COMMON_NAME = 'Zonas comunes';

export interface TowerSelection {
  /** null = todo el conjunto; 'common' = zonas comunes; si no, el id de una torre existente. */
  scope: TowerScope;
  /** La torre elegida (null en "Conjunto" y en "Zonas comunes"). */
  tower: Tower | null;
  towers: Tower[];
  hasCommon: boolean;
  /** Resumen de las zonas comunes (null si no hay sensores sin torre). */
  common: TowerCommon | null;
  /** Las torres ya cargaron (hasta entonces `scope` es siempre el conjunto). */
  loaded: boolean;
  select(scope: TowerScope): void;
  /** Nombre legible de la torre de un elemento; sin torre = "Zonas comunes". */
  nameOf(towerId: string | null | undefined): string;
}

/** Sin proveedor (paneles sueltos en tests) la selección es siempre "Conjunto". */
const NONE: TowerSelection = {
  scope: null,
  tower: null,
  towers: [],
  hasCommon: false,
  common: null,
  loaded: true, // sin proveedor no hay nada que esperar
  select: () => undefined,
  nameOf: () => COMMON_NAME,
};

const TowerContext = createContext<TowerSelection>(NONE);

export function useSelectedTower(): TowerSelection {
  return useContext(TowerContext);
}

export function TowerProvider({ children }: { children: ReactNode }) {
  const towersQuery = useTowers();
  const [params, setParams] = useSearchParams();
  const [stale, setStale] = useState(false);
  const towers = useMemo(() => [...(towersQuery.data?.towers ?? [])].sort((a, b) => a.order - b.order), [towersQuery.data]);
  const common = towersQuery.data?.common ?? null;
  const hasCommon = common !== null;
  const ready = towersQuery.data !== undefined;
  // Si las torres no cargan, el conjunto se muestra sin torres en vez de quedarse esperando.
  const loaded = ready || towersQuery.isError;
  const requested = params.get(TOWER_PARAM);

  const valid =
    !ready ||
    requested === null ||
    (requested === 'common' && hasCommon) ||
    towers.some((t) => t.tower_id === requested);
  // Hasta validar contra las torres reales no se consulta con una torre sin comprobar.
  const scope: TowerScope = ready && valid ? requested : null;

  useEffect(() => {
    if (!ready || valid) return;
    setStale(true);
    setParams(
      (current) => {
        const next = new URLSearchParams(current);
        next.delete(TOWER_PARAM);
        return next;
      },
      { replace: true },
    );
  }, [ready, valid, setParams]);

  useEffect(() => {
    if (requested === null) return;
    // Una selección válida posterior retira el aviso.
    if (valid) setStale(false);
  }, [requested, valid]);

  const select = useCallback(
    (next: TowerScope) => {
      setStale(false);
      setParams((current) => {
        const params = new URLSearchParams(current);
        if (next === null) params.delete(TOWER_PARAM);
        else params.set(TOWER_PARAM, next);
        return params;
      });
    },
    [setParams],
  );

  const value = useMemo<TowerSelection>(
    () => ({
      scope,
      tower: scope && scope !== 'common' ? (towers.find((t) => t.tower_id === scope) ?? null) : null,
      towers,
      hasCommon,
      common,
      loaded,
      select,
      nameOf: (towerId) => (towerId ? (towers.find((t) => t.tower_id === towerId)?.name ?? COMMON_NAME) : COMMON_NAME),
    }),
    [scope, towers, hasCommon, common, loaded, select],
  );

  return (
    <TowerContext.Provider value={value}>
      {stale && (
        <p role="status" className={styles.notice}>
          La torre seleccionada ya no existe; se muestra el conjunto.
        </p>
      )}
      {children}
    </TowerContext.Provider>
  );
}
