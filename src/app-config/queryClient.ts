import NetInfo from '@react-native-community/netinfo';
import { focusManager, onlineManager, QueryClient } from '@tanstack/react-query';
import { AppState, Platform } from 'react-native';

import { alCerrarSesion } from '@/features/auth/session';
import { esApiError } from '@/services/api/client';

/**
 * Caché de datos del servidor (TanStack Query).
 * - No reintenta errores 4xx (validación, permisos, conflictos): reintentar
 *   no los resuelve. Sí reintenta fallas de red y 5xx, con espera creciente.
 * - Se integra con NetInfo (pausa sin conexión) y con AppState (refresca al
 *   volver al primer plano).
 * - Se vacía al cerrar sesión para no mostrar datos de otra cuenta.
 */
export const queryClient = new QueryClient({
  defaultOptions: {
    queries: {
      staleTime: 15_000,
      retry: (intentos, error) => {
        if (esApiError(error) && error.status >= 400 && error.status < 500) return false;
        return intentos < 2;
      },
    },
    mutations: { retry: false },
  },
});

onlineManager.setEventListener((setOnline) =>
  NetInfo.addEventListener((estado) => {
    setOnline(estado.isConnected !== false);
  }),
);

if (Platform.OS !== 'web') {
  AppState.addEventListener('change', (estado) => focusManager.setFocused(estado === 'active'));
}

alCerrarSesion(() => queryClient.clear());

export const claves = {
  viaje: (id: number) => ['viaje', id] as const,
  viajes: (filtro: string) => ['viajes', filtro] as const,
  viajesActivos: ['viajes', 'activos'] as const,
  ofertas: ['conductor', 'ofertas'] as const,
  mensajes: (viajeId: number) => ['mensajes', viajeId] as const,
  mediosPago: ['medios-pago'] as const,
  configuracionMp: ['mercadopago', 'configuracion'] as const,
};
