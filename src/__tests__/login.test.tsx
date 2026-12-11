import { fireEvent, screen, waitFor } from '@testing-library/react-native';
import * as SecureStore from 'expo-secure-store';

import { LoginScreen } from '@/features/auth/LoginScreen';
import { validarRegistro } from '@/features/auth/RegisterScreen';
import { SessionProvider } from '@/features/auth/session';
import { backendFalso, cuentaCliente, renderConProveedores } from '@/test-utils';

const almacen = (SecureStore as unknown as { __datos: Map<string, string> }).__datos;

async function montar() {
  await renderConProveedores(
    <SessionProvider>
      <LoginScreen />
    </SessionProvider>,
  );
  await screen.findByTestId('login-enviar');
}

beforeEach(() => almacen.clear());

describe('pantalla de inicio de sesión', () => {
  it('valida el formulario antes de llamar al backend', async () => {
    const { llamadas } = backendFalso([]);
    await montar();
    await fireEvent.press(screen.getByTestId('login-enviar'));
    expect(screen.getByText('Ingresá un correo electrónico válido.')).toBeOnTheScreen();
    expect(screen.getByText('Ingresá tu contraseña.')).toBeOnTheScreen();
    expect(llamadas.filter((l) => l.url.includes('/auth/login'))).toHaveLength(0);
  });

  it('inicio correcto: redirige según el rol', async () => {
    backendFalso([
      { metodo: 'POST', ruta: /\/auth\/login$/, status: 200, cuerpo: { data: { token: 'tok', token_type: 'Bearer', cuenta: cuentaCliente } } },
      { metodo: 'GET', ruta: /\/auth\/me$/, status: 200, cuerpo: { data: cuentaCliente } },
    ]);
    await montar();
    await fireEvent.changeText(screen.getByTestId('login-email'), 'ana@ejemplo.test');
    await fireEvent.changeText(screen.getByTestId('login-password'), 'secreto123');
    await fireEvent.press(screen.getByTestId('login-enviar'));
    expect(await screen.findByTestId('redirect')).toHaveTextContent('"/"');
  });

  it('inicio incorrecto: muestra un error claro', async () => {
    backendFalso([{ metodo: 'POST', ruta: /\/auth\/login$/, status: 401, cuerpo: { message: 'Credenciales inválidas.' } }]);
    await montar();
    await fireEvent.changeText(screen.getByTestId('login-email'), 'ana@ejemplo.test');
    await fireEvent.changeText(screen.getByTestId('login-password'), 'incorrecta');
    await fireEvent.press(screen.getByTestId('login-enviar'));
    expect(await screen.findByText('Correo o contraseña incorrectos.')).toBeOnTheScreen();
  });

  it('demasiados intentos (429) informa la espera', async () => {
    backendFalso([{ metodo: 'POST', ruta: /\/auth\/login$/, status: 429, cuerpo: { message: 'Demasiados intentos fallidos.' } }]);
    await montar();
    await fireEvent.changeText(screen.getByTestId('login-email'), 'ana@ejemplo.test');
    await fireEvent.changeText(screen.getByTestId('login-password'), 'x');
    await fireEvent.press(screen.getByTestId('login-enviar'));
    await waitFor(() => expect(screen.getByText(/Demasiados intentos/)).toBeOnTheScreen());
  });
});

describe('validación del registro', () => {
  const valido = { dni: '30111222', nombre: 'Ana', apellido: 'Prueba', telefono: '', email: 'ana@ejemplo.test', password: 'secreto123', password_confirmation: 'secreto123' };
  it('acepta datos válidos', () => expect(validarRegistro(valido)).toEqual({}));
  it('rechaza DNI, contraseña corta y confirmación distinta', () => {
    const e = validarRegistro({ ...valido, dni: '12.345', password: 'corta', password_confirmation: 'otra' });
    expect(Object.keys(e).sort()).toEqual(['dni', 'password', 'password_confirmation']);
  });
});
