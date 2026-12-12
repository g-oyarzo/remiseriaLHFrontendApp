import type { EstadoViaje, MetodoPago, Viaje } from '@/types/api';

/**
 * Reglas de negocio replicadas para mejorar la experiencia. El backend sigue
 * siendo la autoridad: estas validaciones solo evitan requests que se sabe
 * que van a fallar y explican el motivo antes.
 *
 * Fuente: config/remiseria.php y ReservarViajeRequest (backend).
 */
export const RESERVA_ANTICIPACION_MINIMA_MIN = 60;
export const RESERVA_ANTICIPACION_MAXIMA_DIAS = 30;
/** Margen para que la reserva no quede justo en el límite al llegar al servidor. */
const MARGEN_RESERVA_MIN = 2;

export type ResultadoValidacion = { valido: true } | { valido: false; mensaje: string };

export function validarFechaReserva(fecha: Date, ahora: Date = new Date()): ResultadoValidacion {
  if (Number.isNaN(fecha.getTime())) return { valido: false, mensaje: 'Elegí una fecha y hora válidas.' };
  const minima = ahora.getTime() + (RESERVA_ANTICIPACION_MINIMA_MIN + MARGEN_RESERVA_MIN) * 60_000;
  const maxima = ahora.getTime() + RESERVA_ANTICIPACION_MAXIMA_DIAS * 24 * 60 * 60_000;
  if (fecha.getTime() < minima) {
    return {
      valido: false,
      mensaje: `La reserva debe hacerse con al menos ${RESERVA_ANTICIPACION_MINIMA_MIN} minutos de anticipación. Para viajar antes, pedí un viaje inmediato.`,
    };
  }
  if (fecha.getTime() > maxima) {
    return { valido: false, mensaje: `La reserva no puede superar los ${RESERVA_ANTICIPACION_MAXIMA_DIAS} días de anticipación.` };
  }
  return { valido: true };
}

/** Primera fecha válida para el selector de reservas, redondeada a 5 minutos. */
export function fechaReservaSugerida(ahora: Date = new Date()): Date {
  const base = new Date(ahora.getTime() + (RESERVA_ANTICIPACION_MINIMA_MIN + 10) * 60_000);
  base.setSeconds(0, 0);
  base.setMinutes(Math.ceil(base.getMinutes() / 5) * 5);
  return base;
}

export const ESTADOS_ACTIVOS: EstadoViaje[] = ['solicitado', 'aceptado', 'en_curso'];

export function esViajeActivo(viaje: Pick<Viaje, 'estado'>): boolean {
  return ESTADOS_ACTIVOS.includes(viaje.estado);
}

/**
 * El pasajero puede cancelar mientras el viaje no está en curso ni terminado
 * (ViajeController::cancelar: un viaje en curso solo lo cancela un admin).
 */
export function clientePuedeCancelar(viaje: Pick<Viaje, 'estado'>): boolean {
  return viaje.estado === 'reservado' || viaje.estado === 'solicitado' || viaje.estado === 'aceptado';
}

/** El chat solo admite mensajes con el viaje aceptado o en curso. */
export function chatHabilitado(viaje: Pick<Viaje, 'estado' | 'conductor_id'>): boolean {
  return viaje.conductor_id !== null && (viaje.estado === 'aceptado' || viaje.estado === 'en_curso');
}

/** Los cobros digitales (QR y tarjetas) se pueden pagar con Mercado Pago. */
export function esMetodoDigital(metodo: MetodoPago | null | undefined): boolean {
  return metodo === 'qr' || metodo === 'tarjetaCredito' || metodo === 'tarjetaDebito';
}

/** Pago considerado cobrado (los reintegrados no cuentan). */
export function pagoConfirmado(viaje: Pick<Viaje, 'pago'>): boolean {
  return viaje.pago?.estado === 'confirmado';
}

/** Segundos que faltan hasta `iso` (0 si ya pasó). */
export function segundosRestantes(iso: string | null | undefined, ahora: number = Date.now()): number {
  if (!iso) return 0;
  const limite = new Date(iso).getTime();
  if (Number.isNaN(limite)) return 0;
  return Math.max(0, Math.ceil((limite - ahora) / 1000));
}

/** Descarta posiciones más viejas que la última mostrada (registrado_en). */
export function esPosicionMasNueva(nueva: string, anterior: string | null): boolean {
  if (!anterior) return true;
  return new Date(nueva).getTime() > new Date(anterior).getTime();
}
