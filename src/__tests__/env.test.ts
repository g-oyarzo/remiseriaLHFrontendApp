/** Configuración de entorno: URL base de los campos seguros de Mercado Pago (MOB-014). */

type ModuloEnv = typeof import('@/app-config/env');

function cargarEnv(valor: string | undefined): ModuloEnv {
  const anterior = process.env.EXPO_PUBLIC_PAGOS_BASE_URL;
  if (valor === undefined) delete process.env.EXPO_PUBLIC_PAGOS_BASE_URL;
  else process.env.EXPO_PUBLIC_PAGOS_BASE_URL = valor;
  let modulo!: ModuloEnv;
  jest.isolateModules(() => {
    modulo = require('@/app-config/env');
  });
  if (anterior === undefined) delete process.env.EXPO_PUBLIC_PAGOS_BASE_URL;
  else process.env.EXPO_PUBLIC_PAGOS_BASE_URL = anterior;
  return modulo;
}

describe('EXPO_PUBLIC_PAGOS_BASE_URL', () => {
  it('sin la variable usa el valor provisorio de siempre', () => {
    const { env, problemasDeConfiguracion } = cargarEnv(undefined);
    expect(env.pagosBaseUrl).toBe('https://remiserialh.app/');
    expect(problemasDeConfiguracion()).toEqual([]);
  });

  it('normaliza la barra final para que coincida con la URL que valida el WebView', () => {
    expect(cargarEnv('https://pagos.ejemplo.com').env.pagosBaseUrl).toBe('https://pagos.ejemplo.com/');
    expect(cargarEnv('https://pagos.ejemplo.com///').env.pagosBaseUrl).toBe('https://pagos.ejemplo.com/');
  });

  it('informa un error de configuración si no usa https', () => {
    const { problemasDeConfiguracion } = cargarEnv('http://pagos.ejemplo.com/');
    expect(problemasDeConfiguracion()).toContain('EXPO_PUBLIC_PAGOS_BASE_URL debe usar https.');
  });
});
