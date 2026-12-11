import type {
  AuthData,
  CobroMercadoPago,
  ConductorPerfil,
  ConfiguracionMercadoPago,
  Cotizacion,
  Cuenta,
  EstadoViaje,
  MedioPagoGuardado,
  Mensaje,
  MetodoPago,
  OfertaViaje,
  PagoPublico,
  ResumenConductor,
  Paginado,
  TipoViaje,
  Viaje,
} from '@/types/api';

import { apiRequest } from './client';

/**
 * Endpoints de `/api/v1` usados por la app. Cada función corresponde a una
 * ruta real de `routes/api.php`; ver memoria/CONTRATOS_BACKEND.md.
 */

interface ConData<T> {
  data: T;
  message?: string;
}

/* ------------------------------- Auth ------------------------------- */

export interface DatosRegistro {
  dni: string;
  nombre: string;
  apellido: string;
  telefono?: string;
  email: string;
  password: string;
  password_confirmation: string;
}

export const auth = {
  login: (email: string, password: string) =>
    apiRequest<ConData<AuthData>>('/auth/login', { metodo: 'POST', cuerpo: { email, password }, autenticada: false }).then(
      (r) => r.data,
    ),
  registrar: (datos: DatosRegistro) =>
    apiRequest<ConData<AuthData>>('/auth/register', { metodo: 'POST', cuerpo: datos, autenticada: false }).then(
      (r) => r.data,
    ),
  me: () => apiRequest<ConData<Cuenta>>('/auth/me').then((r) => r.data),
  logout: () => apiRequest<{ message: string }>('/auth/logout', { metodo: 'POST' }),
  renovarToken: () =>
    apiRequest<ConData<{ token: string; token_type: 'Bearer' }>>('/auth/refresh-token', { metodo: 'POST' }).then(
      (r) => r.data,
    ),
  /** BK-01: siempre 202 con el mismo mensaje (no revela si el email existe). */
  olvidePassword: (email: string) =>
    apiRequest<{ message: string }>('/auth/password/olvide', { metodo: 'POST', cuerpo: { email }, autenticada: false }),
  restablecerPassword: (datos: { email: string; codigo: string; password: string; password_confirmation: string }) =>
    apiRequest<{ message: string }>('/auth/password/restablecer', { metodo: 'POST', cuerpo: datos, autenticada: false }),
  /** BK-14: devuelve un token nuevo (el anterior queda revocado). */
  cambiarPassword: (datos: { password_actual: string; password: string; password_confirmation: string }) =>
    apiRequest<ConData<{ token: string; token_type: 'Bearer' }>>('/auth/password', { metodo: 'PUT', cuerpo: datos }).then((r) => r.data),
  /** BK-14: teléfono y/o email (este exige la contraseña actual y devuelve token nuevo). */
  actualizarDatos: (datos: { telefono?: string | null; email?: string; password_actual?: string }) =>
    apiRequest<ConData<{ cuenta: Cuenta; token?: string; token_type?: 'Bearer' }>>('/auth/me', { metodo: 'PATCH', cuerpo: datos }).then(
      (r) => r.data,
    ),
  /**
   * Baja de la propia cuenta (solo pasajeros, 2026-12-04). 200 invalida el
   * token; 409 trae `viaje_activo_id` si hay un viaje o reserva activos.
   */
  eliminarCuenta: (password_actual: string) =>
    apiRequest<{ message: string }>('/auth/me', { metodo: 'DELETE', cuerpo: { password_actual } }),
};

/* --------------------------- Notificaciones -------------------------- */

export const dispositivos = {
  /** BK-09: registra el token de Expo Push del teléfono. */
  registrar: (token: string, plataforma: 'android' | 'ios') =>
    apiRequest<{ message: string }>('/dispositivos', { metodo: 'POST', cuerpo: { token, plataforma } }),
  borrar: (token: string) => apiRequest<{ message: string }>('/dispositivos', { metodo: 'DELETE', cuerpo: { token } }),
};

/* ------------------------------ Viajes ------------------------------ */

export interface FiltrosViajes {
  /** Uno o varios estados (`estado[]`, BK-07). */
  estado?: EstadoViaje | readonly EstadoViaje[];
  tipo?: TipoViaje;
  page?: number;
  per_page?: number;
}

export interface PuntosViaje {
  origen_lat: number;
  origen_lng: number;
  destino_lat: number;
  destino_lng: number;
}

export interface DireccionViaje {
  origen_localidad?: string | null;
  origen_calle?: string | null;
  origen_numero?: string | null;
  destino_localidad?: string | null;
  destino_calle?: string | null;
  destino_numero?: string | null;
}

export interface DatosSolicitud extends PuntosViaje, DireccionViaje {
  metodo_pago: MetodoPago;
  cotizacion_id: string;
}

export const viajes = {
  listar: (filtros: FiltrosViajes = {}) =>
    apiRequest<Paginado<Viaje>>('/viajes', { query: { ...filtros } }),
  ver: (id: number) => apiRequest<ConData<Viaje>>(`/viajes/${id}`).then((r) => r.data),
  cancelar: (id: number) =>
    apiRequest<ConData<Viaje>>(`/viajes/${id}/cancelar`, { metodo: 'PATCH' }).then((r) => r.data),
  cotizar: (puntos: PuntosViaje, reserva: boolean) =>
    apiRequest<ConData<Cotizacion>>('/viajes/cotizar', { metodo: 'POST', cuerpo: { ...puntos, reserva } }).then(
      (r) => r.data,
    ),
  solicitar: (datos: DatosSolicitud) =>
    apiRequest<ConData<Viaje>>('/cliente/viajes/solicitar', { metodo: 'POST', cuerpo: datos }).then((r) => r.data),
  reservar: (datos: DatosSolicitud & { fecha_viaje: string }) =>
    apiRequest<ConData<Viaje>>('/cliente/viajes/reservar', { metodo: 'POST', cuerpo: datos }).then((r) => r.data),
  calificar: (id: number, calificacion: number) =>
    apiRequest<ConData<Viaje>>(`/cliente/viajes/${id}/calificar`, { metodo: 'PATCH', cuerpo: { calificacion } }).then(
      (r) => r.data,
    ),
};

/* ----------------------------- Conductor ----------------------------- */

export interface UbicacionRegistrada {
  lat: number;
  lng: number;
  registrado_en: string;
}

export const conductor = {
  cambiarServicio: (enServicio: boolean) =>
    apiRequest<ConData<ConductorPerfil>>('/conductor/estado-servicio', {
      metodo: 'PATCH',
      cuerpo: { en_servicio: enServicio },
    }).then((r) => r.data),
  enviarUbicacion: (lat: number, lng: number, precisionMetros?: number | null) =>
    apiRequest<ConData<UbicacionRegistrada>>('/conductor/ubicacion', {
      metodo: 'POST',
      cuerpo: { lat, lng, ...(precisionMetros != null ? { precision_metros: Math.min(precisionMetros, 10_000) } : {}) },
      timeoutMs: 10_000,
    }).then((r) => r.data),
  ofertas: () => apiRequest<Paginado<OfertaViaje>>('/conductor/viajes/pendientes', { query: { per_page: 20 } }),
  /** BK-04: viajes y cobros propios del período (por defecto, hoy). */
  resumen: (desde?: string, hasta?: string) =>
    apiRequest<ConData<ResumenConductor>>('/conductor/resumen', { query: { desde, hasta } }).then((r) => r.data),
  aceptar: (id: number) =>
    apiRequest<ConData<Viaje>>(`/conductor/viajes/${id}/aceptar`, { metodo: 'POST' }).then((r) => r.data),
  rechazar: (id: number) => apiRequest<{ message: string }>(`/conductor/viajes/${id}/rechazar`, { metodo: 'POST' }),
  iniciar: (id: number) =>
    apiRequest<ConData<Viaje>>(`/conductor/viajes/${id}/iniciar`, { metodo: 'PATCH' }).then((r) => r.data),
  finalizar: (id: number, posicion: { lat: number; lng: number; precision_metros?: number | null }) =>
    apiRequest<ConData<Viaje>>(`/conductor/viajes/${id}/finalizar`, {
      metodo: 'POST',
      cuerpo: {
        lat: posicion.lat,
        lng: posicion.lng,
        ...(posicion.precision_metros != null ? { precision_metros: Math.min(posicion.precision_metros, 10_000) } : {}),
      },
    }).then((r) => r.data),
  registrarPago: (id: number, datos: { metodo_pago: MetodoPago; monto: string; referencia_externa?: string }) =>
    apiRequest<ConData<PagoPublico>>(`/conductor/viajes/${id}/pago`, { metodo: 'POST', cuerpo: datos }).then(
      (r) => r.data,
    ),
};

/* ------------------------------- Pagos ------------------------------- */

export interface DatosVincularTarjeta {
  token: string;
  payment_method_id: string;
  tipo: MedioPagoGuardado['tipo'];
  acepto_guardar_tarjeta: true;
  predeterminado?: boolean;
}

export const pagos = {
  configuracionMercadoPago: () =>
    apiRequest<ConData<ConfiguracionMercadoPago>>('/pagos/mercadopago/configuracion').then((r) => r.data),
  cobroMercadoPago: (viajeId: number) =>
    apiRequest<ConData<CobroMercadoPago>>(`/viajes/${viajeId}/pago/mercadopago`, { metodo: 'POST' }).then(
      (r) => r.data,
    ),
  pagarConTarjeta: (viajeId: number, medioPagoId: number, token: string) =>
    apiRequest<ConData<PagoPublico>>(`/cliente/viajes/${viajeId}/pago/tarjeta`, {
      metodo: 'POST',
      cuerpo: { medio_pago_id: medioPagoId, token },
      timeoutMs: 45_000,
    }).then((r) => r.data),
  mediosGuardados: () => apiRequest<ConData<MedioPagoGuardado[]>>('/cliente/medios-pago').then((r) => r.data),
  vincularTarjeta: (datos: DatosVincularTarjeta) =>
    apiRequest<ConData<MedioPagoGuardado>>('/cliente/medios-pago', {
      metodo: 'POST',
      cuerpo: datos,
      timeoutMs: 45_000,
    }).then((r) => r.data),
  predeterminar: (id: number) =>
    apiRequest<ConData<MedioPagoGuardado>>(`/cliente/medios-pago/${id}/predeterminado`, { metodo: 'PATCH' }).then(
      (r) => r.data,
    ),
  desvincular: (id: number) => apiRequest<{ message: string }>(`/cliente/medios-pago/${id}`, { metodo: 'DELETE' }),
};

/* ------------------------------ Mensajes ----------------------------- */

export const mensajes = {
  listar: (viajeId: number) =>
    apiRequest<ConData<Mensaje[]>>(`/viajes/${viajeId}/mensajes`, { query: { limite: 100 } }).then((r) => r.data),
  enviar: (viajeId: number, contenido: string) =>
    apiRequest<ConData<Mensaje>>(`/viajes/${viajeId}/mensajes`, { metodo: 'POST', cuerpo: { contenido } }).then(
      (r) => r.data,
    ),
  marcarLeidos: (viajeId: number) =>
    apiRequest<{ message: string }>(`/viajes/${viajeId}/mensajes/marcar-leidos`, { metodo: 'PATCH' }),
};
