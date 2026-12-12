import Constants from 'expo-constants';
import * as Notifications from 'expo-notifications';
import { Platform } from 'react-native';

import { dispositivos } from '@/services/api/endpoints';

/**
 * BK-09 / MOB-001 (2026-12-01): notificaciones push con Expo.
 *
 * - El backend envía ofertas al conductor (`asignacion.ofrecida`) y cambios
 *   de estado al pasajero (`viaje.estado`); los datos solo traen ids, la app
 *   pide el detalle por REST.
 * - El WebSocket sigue siendo el canal principal con la app abierta; el push
 *   cubre la app en segundo plano o cerrada.
 * - Sin `projectId` de EAS (cuenta Expo sin configurar) no se puede obtener
 *   el token: se informa `sin_proyecto` y la app sigue funcionando sin push.
 */

export const CANAL_OFERTAS = 'ofertas';
export const CANAL_VIAJES = 'viajes';

export type ResultadoRegistroPush =
  | { estado: 'registrado'; token: string }
  | { estado: 'sin_permiso' | 'sin_proyecto' | 'no_disponible' }
  | { estado: 'error'; error: unknown };

export type DatosPush =
  | { tipo: 'asignacion.ofrecida'; asignacion_id: number; viaje_id: number; expira_en: string }
  | { tipo: 'viaje.estado'; viaje_id: number; estado: string };

let tokenRegistrado: string | null = null;

/** Muestra las notificaciones también con la app en primer plano (las ofertas duran 30 s). */
export function configurarPresentacion(): void {
  Notifications.setNotificationHandler({
    handleNotification: async () => ({
      shouldShowBanner: true,
      shouldShowList: true,
      shouldPlaySound: true,
      shouldSetBadge: false,
    }),
  });
}

// Sin la clave `sound`: Android usa el sonido predeterminado del sistema.
// Con `sound: 'default'`, expo-notifications lo toma como un archivo propio
// ("Custom sound 'default' not found in native app") y el canal queda sin el
// sonido esperado (visto en el emulador el 2026-12-03).
async function crearCanalesAndroid(): Promise<void> {
  if (Platform.OS !== 'android') return;
  await Notifications.setNotificationChannelAsync(CANAL_OFERTAS, {
    name: 'Ofertas de viaje',
    importance: Notifications.AndroidImportance.MAX,
    vibrationPattern: [0, 400, 200, 400],
  });
  await Notifications.setNotificationChannelAsync(CANAL_VIAJES, {
    name: 'Estado de tus viajes',
    importance: Notifications.AndroidImportance.HIGH,
  });
}

export function projectIdDeEas(): string | null {
  const extra = Constants.expoConfig?.extra as { eas?: { projectId?: string } } | undefined;
  return extra?.eas?.projectId ?? Constants.easConfig?.projectId ?? null;
}

/**
 * Pide permiso (si hace falta), obtiene el token de Expo y lo registra en el
 * backend (`POST /dispositivos`). Idempotente: se puede llamar en cada inicio
 * de sesión o cuando el backend borró los dispositivos (cambio de clave).
 */
export async function registrarDispositivo(pedirPermiso = true): Promise<ResultadoRegistroPush> {
  if (Platform.OS !== 'android' && Platform.OS !== 'ios') return { estado: 'no_disponible' };
  try {
    await crearCanalesAndroid();

    let permiso = await Notifications.getPermissionsAsync();
    if (!permiso.granted && pedirPermiso && permiso.canAskAgain) {
      permiso = await Notifications.requestPermissionsAsync();
    }
    if (!permiso.granted) return { estado: 'sin_permiso' };

    const projectId = projectIdDeEas();
    if (!projectId) return { estado: 'sin_proyecto' };

    const { data: token } = await Notifications.getExpoPushTokenAsync({ projectId });
    await dispositivos.registrar(token, Platform.OS);
    tokenRegistrado = token;
    return { estado: 'registrado', token };
  } catch (error) {
    return { estado: 'error', error };
  }
}

/**
 * Al cerrar sesión el backend ya borra los dispositivos de la cuenta
 * (`POST /auth/logout`); acá solo se olvida el token local.
 */
export function olvidarDispositivo(): void {
  tokenRegistrado = null;
}

export function tokenPushActual(): string | null {
  return tokenRegistrado;
}

/** Valida y tipa los datos de una notificación recibida (nunca se confía en su forma). */
export function leerDatosPush(datos: unknown): DatosPush | null {
  if (typeof datos !== 'object' || datos === null) return null;
  const d = datos as Record<string, unknown>;
  const viajeId = Number(d.viaje_id);
  if (!Number.isInteger(viajeId) || viajeId <= 0) return null;
  if (d.tipo === 'asignacion.ofrecida') {
    const asignacionId = Number(d.asignacion_id);
    if (!Number.isInteger(asignacionId) || typeof d.expira_en !== 'string') return null;
    return { tipo: 'asignacion.ofrecida', asignacion_id: asignacionId, viaje_id: viajeId, expira_en: d.expira_en };
  }
  if (d.tipo === 'viaje.estado' && typeof d.estado === 'string') {
    return { tipo: 'viaje.estado', viaje_id: viajeId, estado: d.estado };
  }
  return null;
}
