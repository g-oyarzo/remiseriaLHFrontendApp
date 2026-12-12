import { fireEvent, screen, waitFor } from '@testing-library/react-native';
import * as SecureStore from 'expo-secure-store';
import { Text } from 'react-native';

import { SessionProvider, useSesion } from '@/features/auth/session';
import { EliminarCuenta } from '@/features/profile/EliminarCuenta';
import { Perfil } from '@/features/profile/Perfil';
import { backendFalso, cuentaCliente, cuentaConductor, renderConProveedores } from '@/test-utils';

/** Baja de la cuenta del pasajero (`DELETE /auth/me`, 2026-12-04). Backend simulado. */

const almacen = (SecureStore as unknown as { __datos: Map<string, string> }).__datos;
const expoRouter = jest.requireMock('expo-router') as { router: { push: jest.Mock } };

const ME = { metodo: 'GET', ruta: /\/auth\/me$/, status: 200, cuerpo: { data: cuentaCliente } };
const TOTAL = { metodo: 'GET', ruta: /\/viajes\?/, status: 200, cuerpo: { data: [], total: 0, current_page: 1, last_page: 1, per_page: 1 } };

/** Con sesión muestra la pantalla; sin sesión, el aviso que vería el login. */
function SegunSesion({ children }: { children: React.ReactElement }) {
  const { cuenta, aviso, estado } = useSesion();
  if (cuenta) return children;
  return estado === 'anonimo' ? <Text testID="aviso-login">{aviso ?? ''}</Text> : null;
}

async function conSesion(ui: React.ReactElement, rol: 'cliente' | 'conductor' = 'cliente') {
  almacen.set('remiserialh.sesion.token', 'token-actual');
  almacen.set('remiserialh.sesion.emitido_en', String(Date.now()));
  almacen.set('remiserialh.sesion.rol', rol);
  await renderConProveedores(
    <SessionProvider>
      <SegunSesion>{ui}</SegunSesion>
    </SessionProvider>,
  );
}

async function pedirBaja(password: string) {
  await fireEvent.changeText(await screen.findByTestId('eliminar-password'), password);
  await fireEvent.press(screen.getByTestId('eliminar-confirmar'));
}

beforeEach(() => {
  almacen.clear();
  expoRouter.router.push.mockClear();
});

describe('Eliminar mi cuenta', () => {
  it('con la contraseña vacía no llama a la API', async () => {
    const { llamadas } = backendFalso([ME]);
    await conSesion(<EliminarCuenta />);
    await fireEvent.press(await screen.findByTestId('eliminar-confirmar'));
    expect(screen.getByText('Ingresá tu contraseña actual.')).toBeOnTheScreen();
    expect(screen.queryByTestId('dialogo')).toBeNull();
    expect(llamadas.some((l) => l.metodo === 'DELETE')).toBe(false);
  });

  it('si se cancela el diálogo no llama a la API', async () => {
    const { llamadas } = backendFalso([ME]);
    await conSesion(<EliminarCuenta />);
    await pedirBaja('mi-clave-1');
    expect(screen.getByText('Se borran tu cuenta y tus datos personales. No se puede deshacer.')).toBeOnTheScreen();
    await fireEvent.press(screen.getByTestId('dialogo-cancelar'));
    await waitFor(() => expect(screen.queryByTestId('dialogo')).toBeNull());
    expect(llamadas.some((l) => l.metodo === 'DELETE')).toBe(false);
  });

  it('al confirmar borra la cuenta, cierra la sesión local y avisa', async () => {
    const { llamadas } = backendFalso([ME, { metodo: 'DELETE', ruta: /\/auth\/me$/, status: 200, cuerpo: { message: 'Tu cuenta se eliminó.' } }]);
    await conSesion(<EliminarCuenta />);
    await pedirBaja('mi-clave-1');
    await fireEvent.press(screen.getByTestId('dialogo-confirmar'));

    expect(await screen.findByTestId('aviso-login')).toHaveTextContent('Tu cuenta se eliminó.');
    const baja = llamadas.find((l) => l.metodo === 'DELETE');
    expect(baja?.url).toMatch(/\/auth\/me$/);
    expect(baja?.cuerpo).toEqual({ password_actual: 'mi-clave-1' });
    expect(llamadas.some((l) => l.url.endsWith('/auth/logout'))).toBe(false);
    expect(almacen.get('remiserialh.sesion.token')).toBeUndefined();
  });

  it('con la contraseña incorrecta (422) muestra el error en el campo', async () => {
    backendFalso([
      ME,
      { metodo: 'DELETE', ruta: /\/auth\/me$/, status: 422, cuerpo: { message: 'x', errors: { password_actual: ['La contraseña actual es incorrecta.'] } } },
    ]);
    await conSesion(<EliminarCuenta />);
    await pedirBaja('clave-mala');
    await fireEvent.press(screen.getByTestId('dialogo-confirmar'));
    expect(await screen.findByText('La contraseña actual es incorrecta.')).toBeOnTheScreen();
    expect(screen.getByTestId('eliminar-confirmar')).toBeEnabled();
    expect(almacen.get('remiserialh.sesion.token')).toBe('token-actual');
  });

  it('con un viaje activo (409) lo explica y deja ir al viaje', async () => {
    const mensaje = 'Tenés un viaje o una reserva activos. Cancelalos o esperá a que terminen para eliminar la cuenta.';
    backendFalso([ME, { metodo: 'DELETE', ruta: /\/auth\/me$/, status: 409, cuerpo: { message: mensaje, viaje_activo_id: 123 } }]);
    await conSesion(<EliminarCuenta />);
    await pedirBaja('mi-clave-1');
    await fireEvent.press(screen.getByTestId('dialogo-confirmar'));

    expect(await screen.findByText(mensaje)).toBeOnTheScreen();
    await fireEvent.press(screen.getByTestId('eliminar-ver-viaje'));
    expect(expoRouter.router.push).toHaveBeenCalledWith('/cliente/viaje/123');
  });
});

describe('Perfil: acceso a "Eliminar mi cuenta"', () => {
  it('el pasajero lo ve y lleva a la pantalla', async () => {
    backendFalso([ME, TOTAL]);
    await conSesion(<Perfil />);
    await fireEvent.press(await screen.findByTestId('perfil-eliminar-cuenta'));
    expect(expoRouter.router.push).toHaveBeenCalledWith('/cliente/eliminar-cuenta');
  });

  it('el conductor no lo ve', async () => {
    backendFalso([{ metodo: 'GET', ruta: /\/auth\/me$/, status: 200, cuerpo: { data: cuentaConductor } }, TOTAL]);
    await conSesion(<Perfil />, 'conductor');
    expect(await screen.findByText('Cerrar sesión')).toBeOnTheScreen();
    expect(screen.queryByTestId('perfil-eliminar-cuenta')).toBeNull();
    expect(screen.queryByText('Eliminar mi cuenta')).toBeNull();
  });
});
