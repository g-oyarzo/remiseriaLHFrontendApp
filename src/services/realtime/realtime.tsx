import NetInfo from '@react-native-community/netinfo';
import { createContext, useContext, useEffect, useRef, useState, type ReactNode } from 'react';
import { AppState } from 'react-native';

import { env } from '@/app-config/env';
import { alCerrarSesion, useSesion } from '@/features/auth/session';
import { apiRequest } from '@/services/api/client';

import { ReverbClient, type EstadoConexion } from './reverbClient';

/**
 * Conexión de tiempo real compartida por toda la app.
 *
 * Se conecta solo con una sesión activa, reintenta al volver al primer plano
 * o al recuperar la red, y se cierra al cerrar sesión. Las pantallas
 * escuchan eventos con `useEventoCanal` y resincronizan con
 * `useAlReconectar` (los eventos perdidos no se reenvían).
 */

export const clienteReverb = new ReverbClient({
  key: env.reverb.key,
  host: env.reverb.host,
  port: env.reverb.port,
  scheme: env.reverb.scheme,
  origin: env.reverb.origin,
  autorizar: async (socketId, canal) => {
    const respuesta = await apiRequest<{ auth: string }>('/broadcasting/auth', {
      metodo: 'POST',
      cuerpo: { socket_id: socketId, channel_name: canal },
    });
    return respuesta.auth;
  },
});

alCerrarSesion(() => clienteReverb.reiniciar());

const ContextoConexion = createContext<EstadoConexion>('desconectado');

export function RealtimeProvider({ children }: { children: ReactNode }) {
  const { estado: estadoSesion } = useSesion();
  const [estado, setEstado] = useState<EstadoConexion>(clienteReverb.estadoActual);

  useEffect(() => clienteReverb.alCambiarEstado(setEstado), []);

  useEffect(() => {
    if (estadoSesion !== 'autenticado') return;
    clienteReverb.conectar();
    const appState = AppState.addEventListener('change', (nuevo) => {
      if (nuevo === 'active') clienteReverb.reintentarAhora();
    });
    const red = NetInfo.addEventListener((info) => {
      if (info.isConnected) clienteReverb.reintentarAhora();
    });
    return () => {
      appState.remove();
      red();
    };
  }, [estadoSesion]);

  return <ContextoConexion.Provider value={estado}>{children}</ContextoConexion.Provider>;
}

export function useEstadoTiempoReal(): EstadoConexion {
  return useContext(ContextoConexion);
}

/**
 * Escucha un evento de un canal privado mientras el componente está montado.
 * `canal` null desactiva la escucha. El manejador puede cambiar entre renders
 * sin volver a suscribirse.
 */
export function useEventoCanal<T>(canal: string | null, evento: string, manejador: (datos: T) => void): void {
  const ref = useRef(manejador);
  useEffect(() => {
    ref.current = manejador;
  });
  useEffect(() => {
    if (!canal) return;
    return clienteReverb.escuchar(canal, evento, (datos) => ref.current(datos as T));
  }, [canal, evento]);
}

/** Ejecuta `accion` después de cada reconexión del WebSocket. */
export function useAlReconectar(accion: () => void): void {
  const ref = useRef(accion);
  useEffect(() => {
    ref.current = accion;
  });
  useEffect(() => clienteReverb.alReconectar(() => ref.current()), []);
}
