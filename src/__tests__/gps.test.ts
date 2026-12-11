import * as Location from 'expo-location';
import * as SecureStore from 'expo-secure-store';

import { alEnviarUbicacion, enviarPosicion, type ResultadoEnvio } from '@/services/location/backgroundTask';
import { guardarSesion } from '@/services/storage/sessionStorage';
import { backendFalso } from '@/test-utils';

const almacen = (SecureStore as unknown as { __datos: Map<string, string> }).__datos;

function posicion(lat = -34.92, lng = -57.95, accuracy = 12): Location.LocationObject {
  return { coords: { latitude: lat, longitude: lng, accuracy, altitude: null, altitudeAccuracy: null, heading: null, speed: null }, timestamp: Date.now() };
}

describe('envío de la ubicación del conductor', () => {
  let ahora = 1_000_000;
  beforeEach(() => {
    almacen.clear();
    ahora += 60_000; // separa cada prueba más que el intervalo mínimo
    jest.spyOn(Date, 'now').mockImplementation(() => ahora);
  });
  afterEach(() => jest.restoreAllMocks());

  it('envía lat, lng y precisión con el token guardado', async () => {
    await guardarSesion('tok-conductor', 'conductor');
    const { llamadas } = backendFalso([
      { metodo: 'POST', ruta: /\/conductor\/ubicacion$/, status: 200, cuerpo: { data: { lat: -34.92, lng: -57.95, registrado_en: '2026-11-15T13:20:05.123-03:00' } } },
    ]);
    const resultados: ResultadoEnvio[] = [];
    const dejar = alEnviarUbicacion((r) => resultados.push(r));
    expect(await enviarPosicion(posicion(), true)).toBe(true);
    dejar();
    expect(llamadas[0].cuerpo).toEqual({ lat: -34.92, lng: -57.95, precision_metros: 12 });
    expect(llamadas[0].headers.Authorization).toBe('Bearer tok-conductor');
    expect(resultados[0]).toEqual({ tipo: 'ok', registradoEn: '2026-11-15T13:20:05.123-03:00' });
  });

  it('respeta el intervalo mínimo de 10 s (límite de 60 por minuto del backend)', async () => {
    await guardarSesion('tok-conductor', 'conductor');
    const { llamadas } = backendFalso([{ metodo: 'POST', ruta: /ubicacion/, status: 200, cuerpo: { data: {} } }]);
    await enviarPosicion(posicion(), true);
    ahora += 5_000;
    expect(await enviarPosicion(posicion())).toBe(false);
    ahora += 5_000;
    expect(await enviarPosicion(posicion())).toBe(true);
    expect(llamadas).toHaveLength(2);
  });

  it('no transmite sin sesión de conductor', async () => {
    await guardarSesion('tok-cliente', 'cliente');
    const { llamadas } = backendFalso([]);
    expect(await enviarPosicion(posicion(), true)).toBe(false);
    expect(llamadas).toHaveLength(0);
  });

  it('con la sesión vencida (401) detiene la tarea en segundo plano', async () => {
    await guardarSesion('tok-vencido', 'conductor');
    backendFalso([{ metodo: 'POST', ruta: /ubicacion/, status: 401, cuerpo: { message: 'Unauthenticated.' } }]);
    (Location.hasStartedLocationUpdatesAsync as jest.Mock).mockResolvedValueOnce(true);
    await enviarPosicion(posicion(), true);
    expect(Location.stopLocationUpdatesAsync).toHaveBeenCalled();
  });

  it('informa un salto imposible rechazado por el backend (422)', async () => {
    await guardarSesion('tok-conductor', 'conductor');
    backendFalso([{ metodo: 'POST', ruta: /ubicacion/, status: 422, cuerpo: { message: 'La ubicación informada no es consistente.' } }]);
    const resultados: ResultadoEnvio[] = [];
    const dejar = alEnviarUbicacion((r) => resultados.push(r));
    await enviarPosicion(posicion(), true);
    dejar();
    expect(resultados[0]).toMatchObject({ tipo: 'rechazado', status: 422 });
  });

  it('un envío colgado se corta por tiempo y no bloquea los siguientes', async () => {
    await guardarSesion('tok-conductor', 'conductor');
    jest.useFakeTimers({ doNotFake: ['Date'] });
    try {
      // fetch que nunca responde salvo que lo cancelen.
      globalThis.fetch = jest.fn(
        (_url: string, init: RequestInit) =>
          new Promise((_resolve, reject) => init.signal?.addEventListener('abort', () => reject(new Error('Aborted')))),
      ) as unknown as typeof fetch;
      const resultados: ResultadoEnvio[] = [];
      const dejar = alEnviarUbicacion((r) => resultados.push(r));
      const envio = enviarPosicion(posicion(), true);
      await jest.advanceTimersByTimeAsync(15_000);
      expect(await envio).toBe(false);
      dejar();
      // Corte por demora: se informa como servidor lento, no como falta de red.
      expect(resultados[0]).toEqual({ tipo: 'demorado' });
      // Liberado: el siguiente envío vuelve a salir.
      const { llamadas } = backendFalso([{ metodo: 'POST', ruta: /ubicacion/, status: 200, cuerpo: { data: {} } }]);
      ahora += 10_000;
      expect(await enviarPosicion(posicion())).toBe(true);
      expect(llamadas).toHaveLength(1);
    } finally {
      jest.useRealTimers();
    }
  });

  it('sin red avisa y no rompe', async () => {
    await guardarSesion('tok-conductor', 'conductor');
    globalThis.fetch = jest.fn(async () => {
      throw new TypeError('Network request failed');
    }) as unknown as typeof fetch;
    const resultados: ResultadoEnvio[] = [];
    const dejar = alEnviarUbicacion((r) => resultados.push(r));
    expect(await enviarPosicion(posicion(), true)).toBe(false);
    dejar();
    expect(resultados[0]).toEqual({ tipo: 'sin_conexion' });
  });
});
