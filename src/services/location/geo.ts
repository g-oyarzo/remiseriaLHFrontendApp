import * as Location from 'expo-location';

import { env } from '@/app-config/env';
import type { Lugar } from '@/features/trips/tripDraft';
import type { Coordenada } from '@/types/api';

/**
 * Ubicación en primer plano y geocodificación.
 *
 * La geocodificación usa el servicio del sistema operativo (Geocoder de
 * Android / CLGeocoder de iOS) a través de expo-location: no requiere claves
 * ni tiene costo, pero tiene límites de frecuencia, así que se llama solo a
 * pedido del usuario (al buscar o al soltar el mapa), nunca en bucle.
 * El cálculo de distancias y precios lo hace siempre el backend.
 */

export type ResultadoPermiso = 'concedido' | 'denegado' | 'bloqueado';

export async function pedirPermisoUbicacion(): Promise<ResultadoPermiso> {
  const actual = await Location.getForegroundPermissionsAsync();
  if (actual.granted) return 'concedido';
  if (!actual.canAskAgain) return 'bloqueado';
  const pedido = await Location.requestForegroundPermissionsAsync();
  if (pedido.granted) return 'concedido';
  return pedido.canAskAgain ? 'denegado' : 'bloqueado';
}

/** Indica si ya hay permiso de ubicación, sin mostrarle nada al usuario. */
export async function tienePermisoUbicacion(): Promise<boolean> {
  try {
    return (await Location.getForegroundPermissionsAsync()).granted;
  } catch {
    return false;
  }
}

export interface Posicion extends Coordenada {
  precision: number | null;
}

export async function posicionActual(): Promise<Posicion> {
  const posicion = await Location.getCurrentPositionAsync({ accuracy: Location.Accuracy.High });
  return { lat: posicion.coords.latitude, lng: posicion.coords.longitude, precision: posicion.coords.accuracy ?? null };
}

function lugarDesdeDireccion(coordenada: Coordenada, d: Location.LocationGeocodedAddress | undefined): Lugar {
  // Para algunos puntos el geocodificador de Android no separa la calle y
  // solo trae `name` ("Calle 42 401-449, B1902AGQ"): se usa su primera parte
  // como calle para que el viaje no se guarde sin dirección.
  const calle = d?.street?.trim() || (d?.streetNumber ? null : d?.name?.split(',')[0]?.trim()) || null;
  const numero = d?.streetNumber?.trim() || null;
  const localidad = (d?.city || d?.subregion || d?.district)?.trim() || null;
  const principal = [calle, numero].filter(Boolean).join(' ') || d?.name || null;
  const etiqueta = principal
    ? localidad
      ? `${principal}, ${localidad}`
      : principal
    : `${coordenada.lat.toFixed(5)}, ${coordenada.lng.toFixed(5)}`;
  return { coordenada, etiqueta, calle, numero, localidad };
}

export async function lugarDesdeCoordenada(coordenada: Coordenada): Promise<Lugar> {
  try {
    const [direccion] = await Location.reverseGeocodeAsync({ latitude: coordenada.lat, longitude: coordenada.lng });
    return lugarDesdeDireccion(coordenada, direccion);
  } catch {
    return lugarDesdeDireccion(coordenada, undefined);
  }
}

// Calles numeradas de La Plata (P-19 b): "12 1000", "calle 12 n° 1000",
// "12 bis 345" y esquinas como "7 y 50". El geocodificador del sistema las
// resuelve mal tal como se escriben, así que se prueban variantes.
const CALLE = String.raw`(\d{1,3}(?:\s?bis)?[a-z]?)`;
const DIRECCION_NUMERADA = new RegExp(String.raw`^(?:calle\s+)?${CALLE}\s+(?:n(?:ro|°|º)?\.?\s*|#\s*|n[uú]mero\s+)?(\d{1,5})$`, 'i');
const ESQUINA = new RegExp(String.raw`^(?:calle\s+)?${CALLE}\s+(?:y|e|esq\.?|esquina)\s+(?:calle\s+)?${CALLE}$`, 'i');

/** "La Plata" a partir de "La Plata, Buenos Aires, Argentina"; `null` si la región es solo un país. */
function localidadDeLaRegion(): string | null {
  const partes = env.geocodingRegion.split(',').map((p) => p.trim()).filter(Boolean);
  return partes.length > 1 ? partes[0] : null;
}

export const ETIQUETA_MI_UBICACION = 'Tu ubicación actual';

/**
 * Lugar a partir de la posición del GPS (MOB-008). No se usa el
 * geocodificador inverso: en La Plata nombra mal la zona ("Diag. 684 1,
 * Villa Elvira" en Plaza Moreno) y esa calle inventada quedaba guardada en el
 * viaje. Se guardan las coordenadas exactas, sin calle ni número, con la
 * localidad de la región configurada.
 */
export function lugarDeMiUbicacion(coordenada: Coordenada): Lugar {
  return {
    coordenada: { lat: coordenada.lat, lng: coordenada.lng },
    etiqueta: ETIQUETA_MI_UBICACION,
    calle: null,
    numero: null,
    localidad: localidadDeLaRegion(),
  };
}

/** Calle y número tal como los escribió el usuario, normalizados ("Calle 12", "1000"). */
export function direccionEscrita(texto: string): { calle: string; numero: string | null } | null {
  const consulta = texto.trim().replace(/\s+/g, ' ');
  const direccion = DIRECCION_NUMERADA.exec(consulta);
  if (direccion) return { calle: `Calle ${direccion[1]}`, numero: direccion[2] };
  const esquina = ESQUINA.exec(consulta);
  if (esquina) return { calle: `Calle ${esquina[1]} y Calle ${esquina[2]}`, numero: null };
  return null;
}

/** Formas de escribir la consulta, de la más a la menos probable de resolverse bien. */
export function variantesDeConsulta(texto: string): string[] {
  const consulta = texto.trim().replace(/\s+/g, ' ');
  const direccion = DIRECCION_NUMERADA.exec(consulta);
  if (direccion) {
    const [, calle, altura] = direccion;
    return [`Calle ${calle} ${altura}`, `Calle ${calle} N° ${altura}`, `${calle} ${altura}`];
  }
  const esquina = ESQUINA.exec(consulta);
  if (esquina) {
    const [, a, b] = esquina;
    return [`Calle ${a} y Calle ${b}`, `${a} y ${b}`];
  }
  return [consulta];
}

function enZonaDeServicio(c: Coordenada): boolean {
  const z = env.geocodingBounds;
  return c.lat >= z.latMin && c.lat <= z.latMax && c.lng >= z.lngMin && c.lng <= z.lngMax;
}

/** Distancia aproximada en metros (suficiente para comparar puntos cercanos). */
function metrosEntre(a: Coordenada, b: Coordenada): number {
  const x = (b.lng - a.lng) * 111_320 * Math.cos(((a.lat + b.lat) / 2) * (Math.PI / 180));
  const y = (b.lat - a.lat) * 110_540;
  return Math.hypot(x, y);
}

// Cuando el geocodificador no entiende una altura ("Calle 12 1000"), no
// falla: devuelve el centro de la ciudad, que cae dentro de la zona y se
// ofrecía como si fuera la dirección (visto en el emulador el 2026-11-26).
// Ese centro es el mismo punto que devuelve buscar solo la región.
const RADIO_CENTRO_METROS = 40;
let centroRegion: Promise<Coordenada | null> | null = null;

function centroDeRegion(): Promise<Coordenada | null> {
  centroRegion ??= Location.geocodeAsync(env.geocodingRegion)
    .then(([r]) => (r ? { lat: r.latitude, lng: r.longitude } : null))
    .catch(() => {
      centroRegion = null;
      return null;
    });
  return centroRegion;
}

/** Solo para pruebas: olvida el centro de la región guardado. */
export function reiniciarCentroDeRegion(): void {
  centroRegion = null;
}

/**
 * Busca una dirección escrita, acotada a la zona de servicio. Prueba las
 * variantes en orden y se queda con la primera que da resultados dentro de
 * la zona; si ninguna, devuelve lo que encontró la primera (el backend
 * rechaza después lo que quede fuera de servicio). En alturas y esquinas
 * descarta el centro de la ciudad: es lo que devuelve el sistema cuando no
 * entendió la dirección, y es preferible decir "no la encontramos" a
 * ofrecer un destino equivocado.
 */
export async function buscarDireccion(texto: string): Promise<Lugar[]> {
  const consulta = texto.trim();
  if (consulta.length < 3) return [];
  const variantes = variantesDeConsulta(consulta);
  const centro = variantes.length > 1 ? await centroDeRegion() : null;
  const noEsElCentro = (c: Coordenada) => !centro || metrosEntre(c, centro) > RADIO_CENTRO_METROS;
  let resultados: Coordenada[] = [];
  let primeros: Coordenada[] | null = null;
  for (const variante of variantes) {
    const conRegion = variante.toLowerCase().includes('argentina') ? variante : `${variante}, ${env.geocodingRegion}`;
    const encontrados = (await Location.geocodeAsync(conRegion))
      .map((r) => ({ lat: r.latitude, lng: r.longitude }))
      .filter(noEsElCentro);
    primeros ??= encontrados;
    const enZona = encontrados.filter(enZonaDeServicio);
    if (enZona.length > 0) {
      resultados = enZona;
      break;
    }
  }
  if (resultados.length === 0) resultados = primeros ?? [];
  const escrita = direccionEscrita(consulta);
  const lugares = await Promise.all(
    resultados.slice(0, 5).map(async (c) => {
      const lugar = await lugarDesdeCoordenada(c);
      // El punto de una altura sale bien, pero el geocodificador inverso de
      // Android la nombra mal en La Plata (alrededor de Plaza Moreno dice
      // "Diag. 684 1, Villa Elvira"; visto el 2026-11-26). Se muestra y se
      // guarda lo que escribió el usuario, en la localidad de la región en
      // la que se buscó (el inverso también la confunde con "Villa Elvira").
      if (!escrita) return lugar;
      const principal = [escrita.calle, escrita.numero].filter(Boolean).join(' ');
      const localidad = localidadDeLaRegion() ?? lugar.localidad;
      return { ...lugar, ...escrita, localidad, etiqueta: localidad ? `${principal}, ${localidad}` : principal };
    }),
  );
  // Quitar duplicados (mismo texto).
  return lugares.filter((l, i) => lugares.findIndex((o) => o.etiqueta === l.etiqueta) === i);
}
