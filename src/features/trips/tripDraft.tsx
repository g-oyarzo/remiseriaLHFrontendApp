import { createContext, useCallback, useContext, useEffect, useMemo, useState, type ReactNode } from 'react';

import { alCerrarSesion } from '@/features/auth/session';
import type { Coordenada } from '@/types/api';

/**
 * Borrador del viaje que el pasajero está armando (origen y destino), en
 * memoria y solo durante la sesión: no se persiste en el dispositivo.
 */
export interface Lugar {
  coordenada: Coordenada;
  /** Texto para mostrar ("Calle 7 1234, La Plata"). */
  etiqueta: string;
  calle: string | null;
  numero: string | null;
  localidad: string | null;
}

interface ValorBorrador {
  origen: Lugar | null;
  destino: Lugar | null;
  setOrigen: (lugar: Lugar | null) => void;
  setDestino: (lugar: Lugar | null) => void;
  limpiar: () => void;
}

const Contexto = createContext<ValorBorrador | null>(null);

let limpiarGlobal: (() => void) | null = null;
alCerrarSesion(() => limpiarGlobal?.());

export function TripDraftProvider({ children, inicial }: { children: ReactNode; inicial?: { origen: Lugar; destino: Lugar } }) {
  const [origen, setOrigen] = useState<Lugar | null>(inicial?.origen ?? null);
  const [destino, setDestino] = useState<Lugar | null>(inicial?.destino ?? null);
  const limpiar = useCallback(() => {
    setOrigen(null);
    setDestino(null);
  }, []);
  useEffect(() => {
    limpiarGlobal = limpiar;
    return () => {
      limpiarGlobal = null;
    };
  }, [limpiar]);
  const valor = useMemo<ValorBorrador>(
    () => ({ origen, destino, setOrigen, setDestino, limpiar }),
    [origen, destino, limpiar],
  );
  return <Contexto.Provider value={valor}>{children}</Contexto.Provider>;
}

export function useBorradorViaje(): ValorBorrador {
  const valor = useContext(Contexto);
  if (!valor) throw new Error('useBorradorViaje debe usarse dentro de TripDraftProvider');
  return valor;
}

/** Datos de dirección que acepta el backend (máximo 100/100/15 caracteres). */
export function direccionParaApi(prefijo: 'origen' | 'destino', lugar: Lugar): Record<string, string | null> {
  return {
    [`${prefijo}_calle`]: lugar.calle?.slice(0, 100) ?? null,
    [`${prefijo}_numero`]: lugar.numero?.slice(0, 15) ?? null,
    [`${prefijo}_localidad`]: lugar.localidad?.slice(0, 100) ?? null,
  };
}
