import { apiRequest, ApiError, configurarApi, mensajeDeError } from '@/services/api/client';

function respuesta(status: number, cuerpo: unknown, headers: Record<string, string> = {}) {
  return {
    ok: status >= 200 && status < 300,
    status,
    headers: { get: (k: string) => headers[k] ?? null },
    text: async () => (cuerpo === undefined ? '' : JSON.stringify(cuerpo)),
  } as unknown as Response;
}

describe('cliente HTTP', () => {
  const alNoAutorizado = jest.fn();
  let token: string | null = 'token-sintetico';

  beforeEach(() => {
    alNoAutorizado.mockReset();
    token = 'token-sintetico';
    configurarApi({ obtenerToken: () => token, alNoAutorizado });
  });

  it('envía Accept JSON y el token Bearer, y devuelve el cuerpo', async () => {
    const fetchMock = jest.fn(async () => respuesta(200, { data: { id: 1 } }));
    globalThis.fetch = fetchMock as unknown as typeof fetch;
    const r = await apiRequest<{ data: { id: number } }>('/viajes/1');
    expect(r.data.id).toBe(1);
    const [url, init] = fetchMock.mock.calls[0] as unknown as [string, RequestInit];
    expect(url).toBe('https://api.test/api/v1/viajes/1');
    expect(init.headers).toMatchObject({ Accept: 'application/json', Authorization: 'Bearer token-sintetico' });
  });

  it('no envía el token en requests públicas', async () => {
    const fetchMock = jest.fn(async () => respuesta(200, {}));
    globalThis.fetch = fetchMock as unknown as typeof fetch;
    await apiRequest('/auth/login', { metodo: 'POST', cuerpo: {}, autenticada: false });
    const [, init] = fetchMock.mock.calls[0] as unknown as [string, RequestInit];
    expect((init.headers as Record<string, string>).Authorization).toBeUndefined();
  });

  it('traduce un 422 con errores por campo', async () => {
    globalThis.fetch = jest.fn(async () =>
      respuesta(422, { message: 'Datos inválidos', errors: { destino_lat: ['No se encontró un recorrido por calles.'] } }),
    ) as unknown as typeof fetch;
    const error = await apiRequest('/viajes/cotizar', { metodo: 'POST', cuerpo: {} }).catch((e: unknown) => e);
    expect(error).toBeInstanceOf(ApiError);
    expect((error as ApiError).status).toBe(422);
    expect((error as ApiError).errorDe('destino_lat')).toBe('No se encontró un recorrido por calles.');
  });

  it('conserva datos extra del cuerpo (importe_esperado)', async () => {
    globalThis.fetch = jest.fn(async () => respuesta(422, { message: 'El monto no coincide', importe_esperado: '2500.00' })) as unknown as typeof fetch;
    const error = (await apiRequest('/conductor/viajes/1/pago', { metodo: 'POST', cuerpo: {} }).catch((e: unknown) => e)) as ApiError;
    expect(error.cuerpo.importe_esperado).toBe('2500.00');
  });

  it('avisa a la sesión ante un 401 (token vencido)', async () => {
    globalThis.fetch = jest.fn(async () => respuesta(401, { message: 'Unauthenticated.' })) as unknown as typeof fetch;
    await expect(apiRequest('/auth/me')).rejects.toBeInstanceOf(ApiError);
    expect(alNoAutorizado).toHaveBeenCalledTimes(1);
  });

  it('un 401 del login (credenciales) no cierra ninguna sesión', async () => {
    globalThis.fetch = jest.fn(async () => respuesta(401, { message: 'Credenciales inválidas.' })) as unknown as typeof fetch;
    await expect(apiRequest('/auth/login', { metodo: 'POST', autenticada: false })).rejects.toBeInstanceOf(ApiError);
    expect(alNoAutorizado).not.toHaveBeenCalled();
  });

  it('informa la espera de un 429 (Retry-After)', async () => {
    globalThis.fetch = jest.fn(async () => respuesta(429, { message: 'Demasiados intentos fallidos.' }, { 'Retry-After': '600' })) as unknown as typeof fetch;
    const error = (await apiRequest('/auth/login', { metodo: 'POST', autenticada: false }).catch((e: unknown) => e)) as ApiError;
    expect(error.reintentarEnSegundos).toBe(600);
    expect(mensajeDeError(error)).toContain('10 min');
  });

  it('distingue la falta de conexión', async () => {
    globalThis.fetch = jest.fn(async () => {
      throw new TypeError('Network request failed');
    }) as unknown as typeof fetch;
    const error = (await apiRequest('/viajes').catch((e: unknown) => e)) as ApiError;
    expect(error.tipo).toBe('red');
    expect(error.esSinConexion).toBe(true);
    // Con internet (mock de NetInfo conectado): el problema es el servidor.
    expect(error.sinInternet).toBe(false);
    expect(mensajeDeError(error)).toMatch(/servidor/);
  });

  it('si el teléfono no tiene internet, lo dice en lugar de culpar al servidor', async () => {
    const modulo = jest.requireMock('@react-native-community/netinfo');
    const NetInfo = modulo.default ?? modulo;
    NetInfo.fetch.mockResolvedValueOnce({ isConnected: false, isInternetReachable: false });
    globalThis.fetch = jest.fn(async () => {
      throw new TypeError('Network request failed');
    }) as unknown as typeof fetch;
    const error = (await apiRequest('/viajes').catch((e: unknown) => e)) as ApiError;
    expect(error.sinInternet).toBe(true);
    expect(mensajeDeError(error)).toMatch(/internet/);
  });

  it('corta por tiempo de espera', async () => {
    globalThis.fetch = jest.fn(
      (_url: string, init: RequestInit) =>
        new Promise((_resolve, reject) => init.signal?.addEventListener('abort', () => reject(new Error('aborted')))),
    ) as unknown as typeof fetch;
    const error = (await apiRequest('/viajes', { timeoutMs: 10 }).catch((e: unknown) => e)) as ApiError;
    expect(error.tipo).toBe('tiempo');
  });
});
