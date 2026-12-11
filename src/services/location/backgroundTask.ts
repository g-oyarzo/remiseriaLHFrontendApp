import * as Location from 'expo-location';
import * as TaskManager from 'expo-task-manager';

import { env } from '@/app-config/env';
import { leerSesion } from '@/services/storage/sessionStorage';

/**
 * Envío de la posición del conductor (POST /conductor/ubicacion).
 *
 * Restricciones del backend (config/remiseria.php):
 * - límite `ubicacion` de 60 pings por minuto por usuario;
 * - un conductor solo es candidato si su último ping tiene menos de 120 s
 *   (ASIGNACION_UBICACION_VIGENCIA_SEGUNDOS);
 * - para finalizar, la posición debe tener menos de 60 s
 *   (FINALIZACION_UBICACION_VIGENCIA_SEGUNDOS).
 * Por eso se envía como máximo un ping cada 10 s y como mínimo uno cada
 * ~15 s mientras el conductor está en servicio, y nunca fuera de servicio.
 *
 * La tarea se define a nivel de módulo (requisito de expo-task-manager) y
 * puede ejecutarse sin la interfaz montada: lee el token del almacenamiento
 * seguro en lugar de la memoria.
 */
export const TAREA_UBICACION = 'remiserialh-ubicacion-conductor';
export const INTERVALO_MINIMO_MS = 10_000;
/** Sin límite, un request colgado dejaría `enviando` en true y cortaría todos los pings siguientes. */
export const TIEMPO_MAXIMO_ENVIO_MS = 15_000;

let ultimoEnvio = 0;
let enviando = false;
type OyenteResultado = (resultado: ResultadoEnvio) => void;
const oyentes = new Set<OyenteResultado>();

export type ResultadoEnvio =
  | { tipo: 'ok'; registradoEn: string }
  | { tipo: 'rechazado'; status: number; mensaje: string }
  | { tipo: 'sin_conexion' }
  /** El servidor no respondió en `TIEMPO_MAXIMO_ENVIO_MS` (hay red, pero está lento). */
  | { tipo: 'demorado' };

export function alEnviarUbicacion(oyente: OyenteResultado): () => void {
  oyentes.add(oyente);
  return () => oyentes.delete(oyente);
}

function notificar(resultado: ResultadoEnvio): void {
  for (const oyente of oyentes) oyente(resultado);
}

/** Envía una posición respetando el intervalo mínimo. Devuelve si se envió. */
export async function enviarPosicion(ubicacion: Location.LocationObject, forzar = false): Promise<boolean> {
  const ahora = Date.now();
  if (enviando || (!forzar && ahora - ultimoEnvio < INTERVALO_MINIMO_MS)) return false;
  const sesion = await leerSesion();
  if (!sesion || sesion.rol !== 'conductor' || !env.apiUrl) return false;

  enviando = true;
  ultimoEnvio = ahora;
  const cancelador = new AbortController();
  let vencido = false;
  const limite = setTimeout(() => {
    vencido = true;
    cancelador.abort();
  }, TIEMPO_MAXIMO_ENVIO_MS);
  try {
    const { latitude, longitude, accuracy } = ubicacion.coords;
    const respuesta = await fetch(`${env.apiUrl}/conductor/ubicacion`, {
      method: 'POST',
      signal: cancelador.signal,
      headers: {
        Accept: 'application/json',
        'Content-Type': 'application/json',
        Authorization: `Bearer ${sesion.token}`,
      },
      body: JSON.stringify({
        lat: latitude,
        lng: longitude,
        ...(accuracy != null ? { precision_metros: Math.min(accuracy, 10_000) } : {}),
      }),
    });
    const cuerpo = (await respuesta.json().catch(() => ({}))) as { message?: string; data?: { registrado_en?: string } };
    if (respuesta.ok) {
      notificar({ tipo: 'ok', registradoEn: cuerpo.data?.registrado_en ?? new Date().toISOString() });
    } else {
      notificar({ tipo: 'rechazado', status: respuesta.status, mensaje: cuerpo.message ?? `Error ${respuesta.status}` });
      // Sesión vencida o conductor dado de baja: dejar de transmitir.
      if (respuesta.status === 401 || respuesta.status === 403) await detenerTareaSiActiva();
    }
    return true;
  } catch {
    notificar({ tipo: vencido ? 'demorado' : 'sin_conexion' });
    return false;
  } finally {
    clearTimeout(limite);
    enviando = false;
  }
}

export async function detenerTareaSiActiva(): Promise<void> {
  try {
    if (await Location.hasStartedLocationUpdatesAsync(TAREA_UBICACION)) {
      await Location.stopLocationUpdatesAsync(TAREA_UBICACION);
    }
  } catch {
    /* la tarea no estaba registrada */
  }
}

if (!TaskManager.isTaskDefined(TAREA_UBICACION)) {
  TaskManager.defineTask<{ locations: Location.LocationObject[] }>(TAREA_UBICACION, async ({ data, error }) => {
    if (error || !data?.locations?.length) return;
    // Solo la posición más reciente del lote.
    const masReciente = data.locations.reduce((a, b) => (a.timestamp >= b.timestamp ? a : b));
    await enviarPosicion(masReciente);
  });
}
