/**
 * Tipos del contrato con el backend Laravel (`/api/v1`).
 *
 * Derivados del código del backend (rama feature/finalizando-backEnd,
 * commit 7f770a6): enums de `app/Enums`, `ViajeResource`,
 * `PersonaPublicaResource`, `Pago::vistaPublica()`,
 * `MedioPagoGuardado::resumen()` y los `broadcastWith()` de `app/Events`.
 * Ver FrontEndApp/memoria/CONTRATOS_BACKEND.md.
 *
 * Montos: strings con dos decimales ("3250.50"). Fechas: ISO 8601.
 */

export type Rol = 'cliente' | 'conductor' | 'administrador';

export type EstadoViaje = 'reservado' | 'solicitado' | 'aceptado' | 'en_curso' | 'finalizado' | 'cancelado';
export type TipoViaje = 'actual' | 'programado';
export type MetodoPago = 'efectivo' | 'tarjetaDebito' | 'tarjetaCredito' | 'qr';
export type EstadoPago = 'pendiente' | 'confirmado' | 'rechazado' | 'reintegrado';
export type MetodoCotizacion = 'mapa' | 'zona' | 'estimacion_lineal';

export interface Coordenada {
  lat: number;
  lng: number;
}

/** Persona completa (la propia) o reducida (la contraparte de un viaje). */
export interface Persona {
  id: number;
  nombre: string;
  apellido: string;
  dni?: string;
  telefono?: string | null;
}

export interface Vehiculo {
  id: number;
  marca_id?: number | null;
  /** En el vehículo de un viaje (BK-13) y, desde 2026-12-01, también en `/auth/me` del conductor. */
  marca?: { id: number; nombre: string } | null;
  modelo: string | null;
  patente: string | null;
  color: string | null;
  anio?: number | null;
  estado?: string;
}

export interface ConductorPerfil {
  persona_id: number;
  calificacion: string | null;
  foto: string | null;
  en_servicio?: boolean;
  estado?: 'activo' | 'eliminado';
  vehiculo_id?: number | null;
  vehiculo?: Vehiculo | null;
  persona?: Persona;
}

export interface Cuenta {
  id: number;
  email: string;
  rol: Rol;
  persona: Persona;
  conductor?: ConductorPerfil | null;
}

export interface AuthData {
  token: string;
  token_type: 'Bearer';
  cuenta: Cuenta;
}

export interface PagoPublico {
  id: number;
  viaje_id: number;
  metodo_pago: MetodoPago | null;
  monto: string | null;
  estado: EstadoPago | null;
  referencia_externa: string | null;
  proveedor: string | null;
  enlace_pago: string | null;
  preferencia_expira_en: string | null;
  fecha_pago: string | null;
  created_at: string | null;
  updated_at: string | null;
  comprobante_url?: string | null;
  mp_status?: string | null;
  mp_status_detail?: string | null;
}

export interface Mensaje {
  id: number;
  viaje_id: number;
  emisor_persona_id: number;
  receptor_persona_id: number;
  contenido: string;
  leido: boolean;
  created_at: string | null;
  updated_at?: string | null;
  emisor?: Persona;
  receptor?: Persona;
}

export interface Viaje {
  id: number;
  cliente_id: number;
  conductor_id: number | null;
  vehiculo_id: number | null;
  origen: Coordenada | null;
  destino: Coordenada | null;
  origen_localidad: string | null;
  origen_calle: string | null;
  origen_numero: string | null;
  destino_localidad: string | null;
  destino_calle: string | null;
  destino_numero: string | null;
  estado: EstadoViaje;
  tipo: TipoViaje;
  metodo_pago: MetodoPago | null;
  canal?: string | null;
  costo: string | null;
  monto_base_cotizado?: string | null;
  recargo_dinamico_pct?: string | null;
  distancia_estimada_km?: number | null;
  duracion_estimada_min?: number | null;
  metodo_cotizacion?: MetodoCotizacion | null;
  calificacion: number | null;
  fecha_viaje: string | null;
  despachado_en?: string | null;
  busqueda_agotada_en?: string | null;
  iniciado_en?: string | null;
  finalizado_en?: string | null;
  distancia_final_km?: number | null;
  duracion_final_min?: number | null;
  costo_final: string | null;
  costo_final_origen?: string | null;
  distancia_al_destino_metros?: number | null;
  created_at?: string;
  updated_at?: string;
  cliente?: { persona_id: number; persona?: Persona } | null;
  conductor?: (ConductorPerfil & { persona?: Persona }) | null;
  vehiculo?: Vehiculo | null;
  pago?: PagoPublico | null;
  mensajes?: Mensaje[];
}

/** Elemento de `GET /conductor/viajes/pendientes`. */
export interface OfertaViaje extends Viaje {
  asignacion: { id: number; expira_en: string; distancia_metros: number | null };
}

export interface Paginado<T> {
  current_page: number;
  data: T[];
  last_page: number;
  per_page: number;
  total: number;
}

export interface Recargo {
  porcentaje: string;
  demanda_porcentaje: string;
  clima_porcentaje: string;
  ratio_demanda: number | null;
  precipitacion_mm: number | null;
  motivos: string[];
}

export interface Cotizacion {
  cotizacion_id: string;
  vigente_hasta: string;
  monto: string;
  monto_base: string;
  recargo: Recargo;
  distancia_km: number;
  duracion_minutos: number | null;
  metodo: MetodoCotizacion;
  tarifa: { id: number; precio_base: string; precio_por_km: string };
  zona_tarifaria_id: number | null;
  /** Proveedor que calculó el recorrido (BK-03); `null` = contingencia (zona o estimación lineal). */
  proveedor_mapas?: 'ors' | 'google' | 'osrm' | null;
}

export interface ConfiguracionMercadoPago {
  habilitado: boolean;
  public_key: string | null;
  tarjetas_guardadas: boolean;
  pagos_automaticos: boolean;
  consentimiento_version: string;
}

export interface MedioPagoGuardado {
  id: number;
  card_id: string;
  marca: string;
  tipo: 'credit_card' | 'debit_card' | 'prepaid_card';
  ultimos_cuatro: string;
  vencimiento_mes: number | null;
  vencimiento_anio: number | null;
  emisor: string | null;
  predeterminado: boolean;
  cobro_automatico: boolean;
  vinculado_en: string | null;
}

export interface CobroMercadoPago {
  pago_id: number;
  viaje_id: number;
  monto: string;
  moneda: 'ARS';
  estado: EstadoPago;
  enlace_pago: string;
  vigente_hasta: string | null;
}

/* ---------- Eventos de Reverb (broadcastAs → payload) ---------- */

export interface EventoViajeEstado {
  viaje_id: number;
  estado: EstadoViaje;
  conductor_id: number | null;
}

export interface EventoPagoActualizado {
  viaje_id: number;
  pago_id: number;
  estado: EstadoPago;
}

export interface EventoUbicacion {
  conductor_id: number;
  ubicacion: Coordenada;
  viaje_id: number | null;
  registrado_en: string;
}

export interface EventoMensajeNuevo {
  id: number;
  viaje_id: number;
  emisor_persona_id: number;
  receptor_persona_id: number;
  contenido: string;
  leido: boolean;
  created_at: string | null;
}

export interface EventoAsignacionOfrecida {
  asignacion_id: number;
  viaje_id: number;
  conductor_id: number;
  expira_en: string;
  distancia_al_origen_metros: number | null;
  origen: Coordenada | null;
  destino: Coordenada | null;
  origen_direccion: string | null;
  destino_direccion: string | null;
  costo_estimado: string | null;
  metodo_pago: MetodoPago | null;
}

export interface EventoAsignacionRetirada {
  asignacion_id: number;
  viaje_id: number;
  motivo: 'expirada' | 'cancelada' | string;
}

/** `GET /conductor/resumen` (BK-04, 2026-12-01). Montos como string "1234.56". */
export interface ResumenConductor {
  desde: string;
  hasta: string;
  viajes_finalizados: number;
  monto_cobrado: string;
  por_metodo_pago: Record<MetodoPago, string>;
  calificacion_promedio: number | null;
}
