/**
 * Configuración de entorno de la app.
 *
 * Expo reemplaza `process.env.EXPO_PUBLIC_*` en tiempo de compilación, así
 * que acá solo puede haber datos públicos. Un valor faltante no rompe la app
 * al importar: se informa con `problemasDeConfiguracion()` en la pantalla de
 * inicio para que el error sea visible y comprensible.
 */
function texto(valor: string | undefined, porDefecto = ''): string {
  return (valor ?? porDefecto).trim();
}

function sinBarraFinal(url: string): string {
  return url.replace(/\/+$/, '');
}

/**
 * Rectángulo de la zona de servicio para priorizar resultados de búsqueda:
 * "latMin,lngMin,latMax,lngMax". Por defecto, Gran La Plata (La Plata,
 * Berisso y Ensenada).
 */
function limites(valor: string | undefined) {
  const porDefecto = { latMin: -35.15, lngMin: -58.25, latMax: -34.75, lngMax: -57.75 };
  const numeros = texto(valor).split(',').map(Number);
  if (numeros.length !== 4 || numeros.some((n) => !Number.isFinite(n))) return porDefecto;
  const [latMin, lngMin, latMax, lngMax] = numeros;
  return { latMin, lngMin, latMax, lngMax };
}

/** URL con exactamente una barra final ("https://x.com/"), como la espera el WebView. */
function conBarraFinal(url: string): string {
  return `${sinBarraFinal(url)}/`;
}

const apiUrl = sinBarraFinal(texto(process.env.EXPO_PUBLIC_API_URL));
const reverbScheme = texto(process.env.EXPO_PUBLIC_REVERB_SCHEME, 'https') === 'http' ? 'http' : 'https';

export const env = {
  apiUrl,
  reverb: {
    key: texto(process.env.EXPO_PUBLIC_REVERB_APP_KEY),
    host: texto(process.env.EXPO_PUBLIC_REVERB_HOST),
    port: Number(texto(process.env.EXPO_PUBLIC_REVERB_PORT, reverbScheme === 'https' ? '443' : '80')),
    scheme: reverbScheme,
    origin: texto(process.env.EXPO_PUBLIC_REVERB_ORIGIN),
  },
  geocodingRegion: texto(process.env.EXPO_PUBLIC_GEOCODING_REGION, 'Argentina'),
  geocodingBounds: limites(process.env.EXPO_PUBLIC_GEOCODING_BOUNDS),
  /** Estilo del mapa (MapLibre). Por defecto, OpenFreeMap: sin clave ni cuenta (DT-17). */
  mapStyleUrl: texto(process.env.EXPO_PUBLIC_MAP_STYLE_URL, 'https://tiles.openfreemap.org/styles/positron'),
  /**
   * Origen de la página local de los campos seguros de Mercado Pago (MOB-014).
   * Debe ser un dominio propio con https y estar autorizado en la cuenta de
   * Mercado Pago. El valor por defecto es provisorio.
   */
  pagosBaseUrl: conBarraFinal(texto(process.env.EXPO_PUBLIC_PAGOS_BASE_URL, 'https://remiserialh.app/')),
  esDesarrollo: __DEV__,
} as const;

export function problemasDeConfiguracion(): string[] {
  const problemas: string[] = [];
  if (!env.apiUrl) problemas.push('Falta EXPO_PUBLIC_API_URL.');
  if (env.apiUrl && !__DEV__ && !env.apiUrl.startsWith('https://')) {
    problemas.push('En producción la API debe usar https.');
  }
  if (!env.reverb.key || !env.reverb.host) problemas.push('Falta la configuración de Reverb (tiempo real).');
  if (!env.pagosBaseUrl.startsWith('https://')) problemas.push('EXPO_PUBLIC_PAGOS_BASE_URL debe usar https.');
  return problemas;
}
