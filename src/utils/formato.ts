import type { EstadoPago, EstadoViaje, MetodoPago, Viaje } from '@/types/api';

/**
 * Formatos de presentación. No hacen cálculos de negocio: los montos se
 * muestran tal como los envía el backend (precio cerrado).
 */

/** "2500.5" → "$ 2.500,50". Devuelve "—" si no hay monto. */
export function formatearMonto(monto: string | number | null | undefined): string {
  if (monto === null || monto === undefined || monto === '') return '—';
  const numero = typeof monto === 'number' ? monto : Number(monto);
  if (!Number.isFinite(numero)) return '—';
  const [entero, decimales] = Math.abs(numero).toFixed(2).split('.');
  const conMiles = entero.replace(/\B(?=(\d{3})+(?!\d))/g, '.');
  return `${numero < 0 ? '-' : ''}$ ${conMiles},${decimales}`;
}

const DIAS = ['dom', 'lun', 'mar', 'mié', 'jue', 'vie', 'sáb'];
const MESES = ['ene', 'feb', 'mar', 'abr', 'may', 'jun', 'jul', 'ago', 'sep', 'oct', 'nov', 'dic'];

function dosDigitos(n: number): string {
  return n.toString().padStart(2, '0');
}

export function formatearHora(fecha: Date | string | null | undefined): string {
  if (!fecha) return '';
  const d = typeof fecha === 'string' ? new Date(fecha) : fecha;
  if (Number.isNaN(d.getTime())) return '';
  return `${dosDigitos(d.getHours())}:${dosDigitos(d.getMinutes())}`;
}

/** "lun 15 nov · 14:30" (o "Hoy · 14:30"). */
export function formatearFechaHora(fecha: Date | string | null | undefined, ahora: Date = new Date()): string {
  if (!fecha) return '—';
  const d = typeof fecha === 'string' ? new Date(fecha) : fecha;
  if (Number.isNaN(d.getTime())) return '—';
  const mismoDia =
    d.getFullYear() === ahora.getFullYear() && d.getMonth() === ahora.getMonth() && d.getDate() === ahora.getDate();
  const dia = mismoDia ? 'Hoy' : `${DIAS[d.getDay()]} ${d.getDate()} ${MESES[d.getMonth()]}`;
  const anio = d.getFullYear() !== ahora.getFullYear() ? ` ${d.getFullYear()}` : '';
  return `${dia}${anio} · ${formatearHora(d)}`;
}

export function formatearDistanciaKm(km: number | null | undefined): string {
  if (km === null || km === undefined || !Number.isFinite(km)) return '—';
  return `${km.toLocaleString('es-AR', { maximumFractionDigits: 1 }).replace('.', ',')} km`;
}

export function formatearMetros(metros: number | null | undefined): string {
  if (metros === null || metros === undefined || !Number.isFinite(metros)) return '—';
  return metros < 1000 ? `${Math.round(metros)} m` : formatearDistanciaKm(metros / 1000);
}

export const ETIQUETA_ESTADO_VIAJE: Record<EstadoViaje, string> = {
  reservado: 'Reservado',
  solicitado: 'Buscando conductor',
  aceptado: 'Conductor en camino',
  en_curso: 'En viaje',
  finalizado: 'Finalizado',
  cancelado: 'Cancelado',
};

export const ETIQUETA_METODO_PAGO: Record<MetodoPago, string> = {
  efectivo: 'Efectivo',
  qr: 'QR / Mercado Pago',
  tarjetaDebito: 'Tarjeta de débito',
  tarjetaCredito: 'Tarjeta de crédito',
};

export const ETIQUETA_ESTADO_PAGO: Record<EstadoPago, string> = {
  pendiente: 'Pendiente de verificación',
  confirmado: 'Pagado',
  rechazado: 'Rechazado',
  reintegrado: 'Reintegrado',
};

function unir(...partes: (string | null | undefined)[]): string {
  return partes
    .map((p) => (p ?? '').trim())
    .filter(Boolean)
    .join(' ');
}

/**
 * Texto para un punto sin calle (origen por GPS, MOB-008, o destino elegido en
 * el mapa sin dirección). El punto exacto ya se ve en el mapa: no se muestran
 * coordenadas crudas.
 */
function puntoSinCalle(punto: 'origen' | 'destino', coordenada: unknown): string {
  if (!coordenada) return punto === 'origen' ? 'Origen sin dirección' : 'Destino sin dirección';
  return punto === 'origen' ? 'Ubicación por GPS' : 'Punto elegido en el mapa';
}

export function direccionOrigen(viaje: Pick<Viaje, 'origen_calle' | 'origen_numero' | 'origen_localidad' | 'origen'>): string {
  const calle = unir(viaje.origen_calle, viaje.origen_numero);
  if (calle) return viaje.origen_localidad ? `${calle}, ${viaje.origen_localidad}` : calle;
  return puntoSinCalle('origen', viaje.origen);
}

export function direccionDestino(
  viaje: Pick<Viaje, 'destino_calle' | 'destino_numero' | 'destino_localidad' | 'destino'>,
): string {
  const calle = unir(viaje.destino_calle, viaje.destino_numero);
  if (calle) return viaje.destino_localidad ? `${calle}, ${viaje.destino_localidad}` : calle;
  return puntoSinCalle('destino', viaje.destino);
}

/** Importe a mostrar: el final si existe; si no, el cotizado. */
export function importeDelViaje(viaje: Pick<Viaje, 'costo_final' | 'costo'>): string | null {
  return viaje.costo_final ?? viaje.costo;
}

export function iniciales(nombre?: string | null, apellido?: string | null): string {
  return `${(nombre ?? '').trim().charAt(0)}${(apellido ?? '').trim().charAt(0)}`.toUpperCase() || '?';
}

export function nombreCompleto(persona?: { nombre?: string | null; apellido?: string | null } | null): string {
  return unir(persona?.nombre, persona?.apellido) || 'Sin nombre';
}

/** "María G.": nombre e inicial del apellido (como en los diseños del chofer). */
export function nombreCorto(persona?: { nombre?: string | null; apellido?: string | null } | null): string {
  const inicial = (persona?.apellido ?? '').trim().charAt(0).toUpperCase();
  return unir(persona?.nombre, inicial ? `${inicial}.` : null) || 'Pasajero';
}

/**
 * Dirección en dos líneas: calle y número arriba, localidad abajo. Sin
 * calle, "Ubicación por GPS"/"Punto elegido en el mapa" con la localidad abajo.
 */
export function lineasDireccion(
  viaje: Pick<Viaje, 'origen_calle' | 'origen_numero' | 'origen_localidad' | 'origen' | 'destino_calle' | 'destino_numero' | 'destino_localidad' | 'destino'>,
  punto: 'origen' | 'destino',
): { principal: string; secundaria: string | null } {
  const calle = unir(viaje[`${punto}_calle`], viaje[`${punto}_numero`]);
  const localidad = viaje[`${punto}_localidad`]?.trim() || null;
  if (calle) return { principal: calle, secundaria: localidad };
  return { principal: puntoSinCalle(punto, viaje[punto]), secundaria: localidad };
}

/** "Chevrolet Onix · Gris": marca (si el backend la manda, BK-13), modelo y color. */
export function descripcionVehiculo(
  vehiculo?: { marca?: { nombre: string } | null; modelo?: string | null; color?: string | null } | null,
): string {
  const nombre = unir(vehiculo?.marca?.nombre, vehiculo?.modelo);
  return [nombre, vehiculo?.color?.trim()].filter(Boolean).join(' · ') || 'Vehículo';
}

/** "5 min", "1 h 20 min". */
export function formatearMinutos(minutos: number | null | undefined): string {
  if (minutos === null || minutos === undefined || !Number.isFinite(minutos)) return '—';
  const total = Math.max(0, Math.round(minutos));
  const horas = Math.floor(total / 60);
  return horas ? `${horas} h${total % 60 ? ` ${total % 60} min` : ''}` : `${total} min`;
}
