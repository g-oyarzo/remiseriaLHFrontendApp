import { act, screen, waitFor } from '@testing-library/react-native';
import * as SecureStore from 'expo-secure-store';
import { Text } from 'react-native';

import { obtenerToken, SessionProvider, useSesion } from '@/features/auth/session';
import { apiRequest } from '@/services/api/client';
import { guardarSesion } from '@/services/storage/sessionStorage';

import { backendFalso, cuentaCliente, cuentaConductor, renderConProveedores } from '@/test-utils';

const almacen = (SecureStore as unknown as { __datos: Map<string, string> }).__datos;

let api: ReturnType<typeof useSesion>;
function Consumidor() {
  api = useSesion();
  return (
    <Text testID="estado">
      {api.estado}|{api.cuenta?.rol ?? '-'}|{api.aviso ?? ''}
    </Text>
  );
}

async function montar() {
  await renderConProveedores(
    <SessionProvider>
      <Consumidor />
    </SessionProvider>,
  );
}

beforeEach(() => almacen.clear());

describe('sesión', () => {
  it('sin token guardado queda anónima', async () => {
    backendFalso([]);
    await montar();
    await waitFor(() => expect(screen.getByTestId('estado')).toHaveTextContent(/^anonimo/));
  });

  it('restaura la sesión guardada validándola con /auth/me', async () => {
    await guardarSesion('tok-1', 'cliente', Date.now());
    const { llamadas } = backendFalso([{ metodo: 'GET', ruta: /\/auth\/me$/, status: 200, cuerpo: { data: cuentaCliente } }]);
    await montar();
    await waitFor(() => expect(screen.getByTestId('estado')).toHaveTextContent(/^autenticado\|cliente/));
    expect(llamadas[0].headers.Authorization).toBe('Bearer tok-1');
  });

  it('inicia sesión, guarda el token en el almacenamiento seguro y trae el perfil completo', async () => {
    backendFalso([
      { metodo: 'POST', ruta: /\/auth\/login$/, status: 200, cuerpo: { data: { token: 'tok-2', token_type: 'Bearer', cuenta: { ...cuentaConductor, conductor: undefined } } } },
      { metodo: 'GET', ruta: /\/auth\/me$/, status: 200, cuerpo: { data: cuentaConductor } },
    ]);
    await montar();
    await waitFor(() => expect(screen.getByTestId('estado')).toHaveTextContent(/^anonimo/));
    await act(() => api.iniciarSesion('juan@ejemplo.test', 'secreto123'));
    expect(screen.getByTestId('estado')).toHaveTextContent(/^autenticado\|conductor/);
    expect(api.cuenta?.conductor?.vehiculo_id).toBe(5);
    expect(almacen.get('remiserialh.sesion.token')).toBe('tok-2');
  });

  it('credenciales incorrectas: rechaza sin guardar nada', async () => {
    backendFalso([{ metodo: 'POST', ruta: /\/auth\/login$/, status: 401, cuerpo: { message: 'Credenciales inválidas.' } }]);
    await montar();
    await waitFor(() => expect(screen.getByTestId('estado')).toHaveTextContent(/^anonimo/));
    await act(async () => {
      await expect(api.iniciarSesion('x@ejemplo.test', 'mal')).rejects.toMatchObject({ status: 401 });
    });
    expect(almacen.size).toBe(0);
  });

  it('rechaza cuentas de administración en la app móvil', async () => {
    const { llamadas } = backendFalso([
      { metodo: 'POST', ruta: /\/auth\/login$/, status: 200, cuerpo: { data: { token: 'tok-adm', token_type: 'Bearer', cuenta: { ...cuentaCliente, rol: 'administrador' } } } },
      { metodo: 'GET', ruta: /\/auth\/me$/, status: 200, cuerpo: { data: { ...cuentaCliente, rol: 'administrador' } } },
      { metodo: 'POST', ruta: /\/auth\/logout$/, status: 200, cuerpo: {} },
    ]);
    await montar();
    await waitFor(() => expect(screen.getByTestId('estado')).toHaveTextContent(/^anonimo/));
    await act(() => api.iniciarSesion('admin@ejemplo.test', 'secreto123'));
    expect(screen.getByTestId('estado')).toHaveTextContent(/^anonimo\|-\|Las cuentas de administración/);
    expect(llamadas.some((l) => l.url.endsWith('/auth/logout'))).toBe(true);
    expect(almacen.size).toBe(0);
  });

  it('un 401 en cualquier request cierra la sesión local (token vencido o revocado)', async () => {
    await guardarSesion('tok-3', 'cliente', Date.now());
    backendFalso([
      { metodo: 'GET', ruta: /\/auth\/me$/, status: 200, cuerpo: { data: cuentaCliente } },
      { metodo: 'GET', ruta: /\/viajes$/, status: 401, cuerpo: { message: 'Unauthenticated.' } },
    ]);
    await montar();
    await waitFor(() => expect(screen.getByTestId('estado')).toHaveTextContent(/^autenticado/));
    await act(async () => {
      await apiRequest('/viajes').catch(() => undefined);
    });
    await waitFor(() => expect(screen.getByTestId('estado')).toHaveTextContent(/^anonimo\|-\|Tu sesión venció/));
    expect(obtenerToken()).toBeNull();
    expect(almacen.size).toBe(0);
  });

  it('sin conexión al abrir conserva el token y ofrece reintentar', async () => {
    await guardarSesion('tok-4', 'cliente', Date.now());
    globalThis.fetch = jest.fn(async () => {
      throw new TypeError('Network request failed');
    }) as unknown as typeof fetch;
    await montar();
    await waitFor(() => expect(screen.getByTestId('estado')).toHaveTextContent(/^error/));
    expect(almacen.get('remiserialh.sesion.token')).toBe('tok-4');
  });

  it('rota el token cuando tiene más de 12 horas', async () => {
    await guardarSesion('tok-viejo', 'cliente', Date.now() - 13 * 3600 * 1000);
    backendFalso([
      { metodo: 'GET', ruta: /\/auth\/me$/, status: 200, cuerpo: { data: cuentaCliente } },
      { metodo: 'POST', ruta: /\/auth\/refresh-token$/, status: 200, cuerpo: { data: { token: 'tok-nuevo', token_type: 'Bearer' } } },
    ]);
    await montar();
    await waitFor(() => expect(almacen.get('remiserialh.sesion.token')).toBe('tok-nuevo'));
    expect(obtenerToken()).toBe('tok-nuevo');
  });
});
