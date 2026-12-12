import * as Location from 'expo-location';

import { alCerrarSesion } from '@/features/auth/session';
import { colors } from '@/theme/tokens';

import { detenerTareaSiActiva, enviarPosicion, TAREA_UBICACION } from './backgroundTask';

/**
 * Control del seguimiento GPS del conductor.
 *
 * - Con permiso "siempre": tarea de ubicación en segundo plano con servicio
 *   en primer plano en Android (notificación visible mientras transmite).
 * - Solo con permiso "mientras se usa la app": `watchPositionAsync`, que
 *   transmite únicamente con la app abierta. Se informa al conductor.
 * Nunca se transmite fuera de servicio.
 */

export type ModoSeguimiento = 'segundo_plano' | 'solo_app_abierta';

let suscripcionPrimerPlano: Location.LocationSubscription | null = null;
let latido: ReturnType<typeof setInterval> | null = null;

const OPCIONES_COMUNES = {
  accuracy: Location.Accuracy.High,
  timeInterval: 10_000,
  distanceInterval: 0,
} as const;

export async function permisoSegundoPlanoConcedido(): Promise<boolean> {
  const permiso = await Location.getBackgroundPermissionsAsync();
  return permiso.granted;
}

/** Pide el permiso en segundo plano. Llamar después de explicarle al conductor para qué es. */
export async function pedirPermisoSegundoPlano(): Promise<boolean> {
  const primerPlano = await Location.requestForegroundPermissionsAsync();
  if (!primerPlano.granted) return false;
  const segundoPlano = await Location.requestBackgroundPermissionsAsync();
  return segundoPlano.granted;
}

export async function iniciarSeguimiento(): Promise<ModoSeguimiento> {
  const primerPlano = await Location.getForegroundPermissionsAsync();
  if (!primerPlano.granted) {
    const pedido = await Location.requestForegroundPermissionsAsync();
    if (!pedido.granted) throw new Error('Sin permiso de ubicación no podés recibir viajes.');
  }

  // Ping inmediato: el backend solo ofrece viajes a conductores con GPS
  // reciente. No se espera: un fix de alta precisión puede tardar y el
  // conductor vería el botón de servicio cargando. Primero la última
  // posición conocida (instantánea) y después la actual.
  void (async () => {
    try {
      const ultima = await Location.getLastKnownPositionAsync({ maxAge: 60_000 });
      if (ultima) await enviarPosicion(ultima, true);
      await enviarPosicion(await Location.getCurrentPositionAsync({ accuracy: Location.Accuracy.High }), !ultima);
    } catch {
      /* el seguimiento continuo lo reintenta */
    }
  })();

  // Latido: si el sistema no entrega posiciones por estar quieto, se repite
  // la última conocida para no perder la vigencia de 120 s.
  detenerLatido();
  latido = setInterval(async () => {
    const ultima = await Location.getLastKnownPositionAsync({ maxAge: 60_000 });
    if (ultima) await enviarPosicion(ultima);
  }, 30_000);

  if (await permisoSegundoPlanoConcedido()) {
    await detenerPrimerPlano();
    if (!(await Location.hasStartedLocationUpdatesAsync(TAREA_UBICACION))) {
      await Location.startLocationUpdatesAsync(TAREA_UBICACION, {
        ...OPCIONES_COMUNES,
        pausesUpdatesAutomatically: false,
        showsBackgroundLocationIndicator: true,
        activityType: Location.ActivityType.AutomotiveNavigation,
        foregroundService: {
          notificationTitle: 'Remisería LH: en servicio',
          notificationBody: 'Compartiendo tu ubicación para asignarte viajes.',
          notificationColor: colors.primaryContainer,
          killServiceOnDestroy: false,
        },
      });
    }
    return 'segundo_plano';
  }

  await detenerTareaSiActiva();
  if (!suscripcionPrimerPlano) {
    suscripcionPrimerPlano = await Location.watchPositionAsync(OPCIONES_COMUNES, (ubicacion) => {
      void enviarPosicion(ubicacion);
    });
  }
  return 'solo_app_abierta';
}

async function detenerPrimerPlano(): Promise<void> {
  suscripcionPrimerPlano?.remove();
  suscripcionPrimerPlano = null;
}

function detenerLatido(): void {
  if (latido) clearInterval(latido);
  latido = null;
}

export async function detenerSeguimiento(): Promise<void> {
  detenerLatido();
  await detenerPrimerPlano();
  await detenerTareaSiActiva();
}

export async function seguimientoActivo(): Promise<boolean> {
  if (suscripcionPrimerPlano) return true;
  try {
    return await Location.hasStartedLocationUpdatesAsync(TAREA_UBICACION);
  } catch {
    return false;
  }
}

alCerrarSesion(() => detenerSeguimiento());
