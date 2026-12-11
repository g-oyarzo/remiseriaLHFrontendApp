import NetInfo from '@react-native-community/netinfo';

import { env } from '@/app-config/env';

/**
 * Cliente HTTP de la API.
 *
 * - Siempre envía `Accept: application/json` (sin él, el backend respondía
 *   500 en vez de 401; ver cambios-para-frontend.md, auditoría SEC-16).
 * - Traduce cualquier falla a `ApiError`, con el tipo de falla, el código
 *   HTTP, los errores de validación (422) y el cuerpo completo para los
 *   casos con datos extra (por ejemplo `importe_esperado` o la cotización
 *   nueva de un 409).
 * - Un 401 en una request autenticada avisa a la sesión (token vencido,
 *   revocado por otro login o por cambio de contraseña).
 * - No registra en consola cuerpos ni encabezados: pueden contener tokens,
 *   coordenadas o datos de pago.
 */

export type TipoFalla = 'http' | 'red' | 'tiempo' | 'configuracion';

export class ApiError extends Error {
  readonly tipo: TipoFalla;
  readonly status: number;
  readonly errores: Record<string, string[]>;
  readonly cuerpo: Record<string, unknown>;
  readonly reintentarEnSegundos: number | null;
  /**
   * Solo en fallas de `red`: `true` si el teléfono no tiene internet (según
   * NetInfo); `false` si tiene internet pero el servidor no respondió.
   */
  readonly sinInternet: boolean;

  constructor(params: {
    tipo: TipoFalla;
    mensaje: string;
    status?: number;
    errores?: Record<string, string[]>;
    cuerpo?: Record<string, unknown>;
    reintentarEnSegundos?: number | null;
    sinInternet?: boolean;
  }) {
    super(params.mensaje);
    this.name = 'ApiError';
    this.tipo = params.tipo;
    this.status = params.status ?? 0;
    this.errores = params.errores ?? {};
    this.cuerpo = params.cuerpo ?? {};
    this.reintentarEnSegundos = params.reintentarEnSegundos ?? null;
    this.sinInternet = params.sinInternet ?? false;
  }

  /** Primer mensaje de validación de un campo, si existe. */
  errorDe(campo: string): string | undefined {
    return this.errores[campo]?.[0];
  }

  get esSinConexion(): boolean {
    return this.tipo === 'red' || this.tipo === 'tiempo';
  }
}

export function esApiError(error: unknown): error is ApiError {
  return error instanceof ApiError;
}

/** Mensaje apto para mostrar al usuario a partir de cualquier error. */
export function mensajeDeError(error: unknown, porDefecto = 'Ocurrió un error inesperado. Intentá de nuevo.'): string {
  if (!esApiError(error)) return porDefecto;
  switch (error.tipo) {
    case 'red':
      return error.sinInternet
        ? 'No tenés conexión a internet. Revisá los datos móviles o el Wi-Fi.'
        : 'No pudimos comunicarnos con el servidor. Puede estar en mantenimiento; intentá de nuevo en unos minutos.';
    case 'tiempo':
      return 'El servidor tardó demasiado en responder. Intentá de nuevo.';
    case 'configuracion':
      return error.message;
    default:
      break;
  }
  if (error.status === 429) {
    return error.reintentarEnSegundos
      ? `Demasiados intentos. Esperá ${Math.ceil(error.reintentarEnSegundos / 60)} min y volvé a intentar.`
      : 'Demasiados intentos. Esperá un momento y volvé a intentar.';
  }
  if (error.status >= 500 && error.status !== 503) return 'El servidor tuvo un problema. Intentá de nuevo en unos minutos.';
  return error.message || porDefecto;
}

type Metodo = 'GET' | 'POST' | 'PATCH' | 'PUT' | 'DELETE';

export interface OpcionesRequest {
  metodo?: Metodo;
  cuerpo?: unknown;
  /** Un arreglo se envía como `clave[]=a&clave[]=b` (formato de Laravel). */
  query?: Record<string, string | number | boolean | null | undefined | readonly (string | number)[]>;
  autenticada?: boolean;
  signal?: AbortSignal;
  timeoutMs?: number;
}

interface ConfiguracionCliente {
  obtenerToken: () => string | null;
  alNoAutorizado: () => void;
}

let configuracion: ConfiguracionCliente = {
  obtenerToken: () => null,
  alNoAutorizado: () => undefined,
};

export function configurarApi(nueva: ConfiguracionCliente): void {
  configuracion = nueva;
}

export function urlApi(ruta: string, query?: OpcionesRequest['query']): string {
  const base = `${env.apiUrl}${ruta.startsWith('/') ? ruta : `/${ruta}`}`;
  if (!query) return base;
  const partes = Object.entries(query)
    .filter(([, valor]) => valor !== undefined && valor !== null && valor !== '')
    .flatMap(([clave, valor]) =>
      Array.isArray(valor)
        ? valor.map((item) => `${encodeURIComponent(`${clave}[]`)}=${encodeURIComponent(String(item))}`)
        : [`${encodeURIComponent(clave)}=${encodeURIComponent(String(valor))}`],
    );
  return partes.length ? `${base}?${partes.join('&')}` : base;
}

export function encabezadosAutenticados(): Record<string, string> {
  const token = configuracion.obtenerToken();
  return {
    Accept: 'application/json',
    ...(token ? { Authorization: `Bearer ${token}` } : {}),
  };
}

function comoObjeto(valor: unknown): Record<string, unknown> {
  return valor !== null && typeof valor === 'object' && !Array.isArray(valor) ? (valor as Record<string, unknown>) : {};
}

function comoErrores(valor: unknown): Record<string, string[]> {
  const objeto = comoObjeto(valor);
  const resultado: Record<string, string[]> = {};
  for (const [clave, mensajes] of Object.entries(objeto)) {
    if (Array.isArray(mensajes)) resultado[clave] = mensajes.map(String);
  }
  return resultado;
}

/** Consulta NetInfo para saber si la falla es del teléfono (sin internet) o del servidor. */
export async function hayFaltaDeInternet(): Promise<boolean> {
  try {
    const estado = await NetInfo.fetch();
    return estado.isConnected === false || estado.isInternetReachable === false;
  } catch {
    return false;
  }
}

export async function apiRequest<T>(ruta: string, opciones: OpcionesRequest = {}): Promise<T> {
  const { metodo = 'GET', cuerpo, query, autenticada = true, signal, timeoutMs = 20_000 } = opciones;

  if (!env.apiUrl) {
    throw new ApiError({ tipo: 'configuracion', mensaje: 'La app no tiene configurada la dirección del servidor.' });
  }

  const controlador = new AbortController();
  let vencido = false;
  const temporizador = setTimeout(() => {
    vencido = true;
    controlador.abort();
  }, timeoutMs);
  const abortarExterno = () => controlador.abort();
  signal?.addEventListener('abort', abortarExterno);

  const headers: Record<string, string> = autenticada ? encabezadosAutenticados() : { Accept: 'application/json' };
  if (cuerpo !== undefined) headers['Content-Type'] = 'application/json';

  let respuesta: Response;
  try {
    respuesta = await fetch(urlApi(ruta, query), {
      method: metodo,
      headers,
      body: cuerpo !== undefined ? JSON.stringify(cuerpo) : undefined,
      signal: controlador.signal,
    });
  } catch (error) {
    if (signal?.aborted) throw error;
    throw new ApiError({
      tipo: vencido ? 'tiempo' : 'red',
      mensaje: vencido ? 'Tiempo de espera agotado.' : 'Sin conexión con el servidor.',
      sinInternet: vencido ? false : await hayFaltaDeInternet(),
    });
  } finally {
    clearTimeout(temporizador);
    signal?.removeEventListener('abort', abortarExterno);
  }

  const texto = await respuesta.text();
  let datos: unknown = null;
  if (texto) {
    try {
      datos = JSON.parse(texto);
    } catch {
      datos = null;
    }
  }

  if (!respuesta.ok) {
    const cuerpoError = comoObjeto(datos);
    if (respuesta.status === 401 && autenticada) {
      configuracion.alNoAutorizado();
    }
    const retryAfter = Number(respuesta.headers.get('Retry-After'));
    throw new ApiError({
      tipo: 'http',
      status: respuesta.status,
      mensaje: typeof cuerpoError.message === 'string' ? cuerpoError.message : `Error ${respuesta.status}`,
      errores: comoErrores(cuerpoError.errors),
      cuerpo: cuerpoError,
      reintentarEnSegundos: Number.isFinite(retryAfter) && retryAfter > 0 ? retryAfter : null,
    });
  }

  return datos as T;
}
