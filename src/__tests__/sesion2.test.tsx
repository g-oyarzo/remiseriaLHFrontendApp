import { fireEvent, screen, waitFor } from '@testing-library/react-native';
import * as Notifications from 'expo-notifications';
import * as SecureStore from 'expo-secure-store';
import { Platform } from 'react-native';

import { RecuperarScreen } from '@/features/auth/RecuperarScreen';
import { SessionProvider, useSesion } from '@/features/auth/session';
import { CambiarClave } from '@/features/profile/CambiarClave';
import { MisDatos } from '@/features/profile/MisDatos';
import { urlApi } from '@/services/api/client';
import { leerDatosPush, registrarDispositivo } from '@/services/notifications/push';
import { backendFalso, cuentaCliente, renderConProveedores } from '@/test-utils';

/** Sesión 2 (2026-12-01): MOB-001, MOB-002 y MOB-003. Backend simulado. */

jest.mock('expo-notifications', () => ({
  setNotificationHandler: jest.fn(),
  setNotificationChannelAsync: jest.fn(async () => null),
  getPermissionsAsync: jest.fn(async () => ({ granted: true, canAskAgain: true })),
  requestPermissionsAsync: jest.fn(async () => ({ granted: true, canAskAgain: true })),
  getExpoPushTokenAsync: jest.fn(async () => ({ type: 'expo', data: 'ExponentPushToken[abcdefghijklmnop]' })),
  AndroidImportance: { MAX: 5, HIGH: 4 },
}));

const mockConstants: { expoConfig: { extra?: { eas?: { projectId?: string } } }; easConfig: null } = { expoConfig: {}, easConfig: null };
jest.mock('expo-constants', () => {
  const real = jest.requireActual('expo-constants');
  const base = real.default ?? real;
  const proxy = new Proxy(base, {
    get: (objetivo, prop) => (prop === 'expoConfig' ? mockConstants.expoConfig : prop === 'easConfig' ? null : objetivo[prop]),
  });
  return { ...real, __esModule: true, default: proxy };
});

const almacen = (SecureStore as unknown as { __datos: Map<string, string> }).__datos;

beforeEach(() => {
  almacen.clear();
  mockConstants.expoConfig = {};
});

/** Monta la pantalla recién con la sesión restaurada (en la app, la ruta está protegida). */
function ConCuenta({ children }: { children: React.ReactElement }) {
  const { cuenta } = useSesion();
  return cuenta ? children : null;
}

async function conSesion(ui: React.ReactElement) {
  almacen.set('remiserialh.sesion.token', 'token-viejo');
  almacen.set('remiserialh.sesion.emitido_en', String(Date.now()));
  almacen.set('remiserialh.sesion.rol', 'cliente');
  await renderConProveedores(
    <SessionProvider>
      <ConCuenta>{ui}</ConCuenta>
    </SessionProvider>,
  );
}

describe('MOB-003: arreglos en la query', () => {
  it('serializa estado[] como espera Laravel', () => {
    const url = urlApi('/viajes', { estado: ['aceptado', 'en_curso'], per_page: 40, vacio: '' });
    expect(url).toMatch(/\/viajes\?estado%5B%5D=aceptado&estado%5B%5D=en_curso&per_page=40$/);
  });
});

describe('MOB-001: push', () => {
  it('valida los datos de la notificación', () => {
    expect(leerDatosPush({ tipo: 'asignacion.ofrecida', asignacion_id: 3, viaje_id: 9, expira_en: '2026-12-01T10:00:00Z' })).toEqual({
      tipo: 'asignacion.ofrecida',
      asignacion_id: 3,
      viaje_id: 9,
      expira_en: '2026-12-01T10:00:00Z',
    });
    expect(leerDatosPush({ tipo: 'viaje.estado', viaje_id: 9, estado: 'aceptado' })).toEqual({ tipo: 'viaje.estado', viaje_id: 9, estado: 'aceptado' });
    expect(leerDatosPush({ tipo: 'otro', viaje_id: 9 })).toBeNull();
    expect(leerDatosPush({ tipo: 'viaje.estado', viaje_id: 'x', estado: 'aceptado' })).toBeNull();
    expect(leerDatosPush(null)).toBeNull();
  });

  it('sin projectId de EAS no registra nada (la app sigue sin push)', async () => {
    const { llamadas } = backendFalso([]);
    await expect(registrarDispositivo()).resolves.toEqual({ estado: 'sin_proyecto' });
    expect(llamadas).toHaveLength(0);
  });

  it('en Android crea los canales sin `sound` (usa el sonido del sistema)', async () => {
    // Regresión (emulador 2026-12-03): `sound: 'default'` se tomaba como un
    // archivo propio inexistente ("Custom sound 'default' not found").
    jest.replaceProperty(Platform, 'OS', 'android');
    const crearCanal = Notifications.setNotificationChannelAsync as jest.Mock;
    crearCanal.mockClear();
    backendFalso([]);
    await registrarDispositivo();
    expect(crearCanal.mock.calls.map(([id]) => id)).toEqual(['ofertas', 'viajes']);
    for (const [, canal] of crearCanal.mock.calls) expect(canal).not.toHaveProperty('sound');
    jest.restoreAllMocks();
  });

  it('con projectId registra el token en el backend', async () => {
    mockConstants.expoConfig = { extra: { eas: { projectId: 'proyecto-1' } } };
    const { llamadas } = backendFalso([{ metodo: 'POST', ruta: /\/dispositivos$/, status: 201, cuerpo: { message: 'ok' } }]);
    await expect(registrarDispositivo()).resolves.toEqual({ estado: 'registrado', token: 'ExponentPushToken[abcdefghijklmnop]' });
    expect(llamadas[0].cuerpo).toEqual({ token: 'ExponentPushToken[abcdefghijklmnop]', plataforma: 'ios' });
  });
});

describe('MOB-002: recuperar contraseña', () => {
  it('pide el código y restablece', async () => {
    const { llamadas } = backendFalso([
      { metodo: 'POST', ruta: /\/auth\/password\/olvide$/, status: 202, cuerpo: { message: 'Si el email está registrado, te enviamos un código.' } },
      { metodo: 'POST', ruta: /\/auth\/password\/restablecer$/, status: 200, cuerpo: { message: 'ok' } },
    ]);
    await renderConProveedores(<RecuperarScreen />);

    await fireEvent.press(screen.getByTestId('recuperar-enviar'));
    expect(screen.getByText('Ingresá un correo electrónico válido.')).toBeOnTheScreen();

    await fireEvent.changeText(screen.getByTestId('recuperar-email'), 'ana@ejemplo.test');
    await fireEvent.press(screen.getByTestId('recuperar-enviar'));
    expect(await screen.findByText(/te enviamos un código/)).toBeOnTheScreen();

    await fireEvent.changeText(screen.getByTestId('recuperar-codigo'), '12a3456');
    await fireEvent.changeText(screen.getByTestId('recuperar-password'), 'nueva-clave-1');
    await fireEvent.changeText(screen.getByTestId('recuperar-confirmacion'), 'nueva-clave-1');
    await fireEvent.press(screen.getByTestId('recuperar-restablecer'));

    expect(await screen.findByTestId('recuperar-ir-login')).toBeOnTheScreen();
    const restablecer = llamadas.find((l) => l.url.endsWith('/auth/password/restablecer'));
    expect(restablecer?.cuerpo).toEqual({ email: 'ana@ejemplo.test', codigo: '123456', password: 'nueva-clave-1', password_confirmation: 'nueva-clave-1' });
  });

  it('muestra el error del código', async () => {
    backendFalso([
      { metodo: 'POST', ruta: /\/auth\/password\/olvide$/, status: 202, cuerpo: { message: 'Enviado.' } },
      { metodo: 'POST', ruta: /\/auth\/password\/restablecer$/, status: 422, cuerpo: { message: 'x', errors: { codigo: ['El código es inválido o venció. Pedí uno nuevo.'] } } },
    ]);
    await renderConProveedores(<RecuperarScreen />);
    await fireEvent.changeText(screen.getByTestId('recuperar-email'), 'ana@ejemplo.test');
    await fireEvent.press(screen.getByTestId('recuperar-enviar'));
    await fireEvent.changeText(await screen.findByTestId('recuperar-codigo'), '000000');
    await fireEvent.changeText(screen.getByTestId('recuperar-password'), 'nueva-clave-1');
    await fireEvent.changeText(screen.getByTestId('recuperar-confirmacion'), 'nueva-clave-1');
    await fireEvent.press(screen.getByTestId('recuperar-restablecer'));
    expect(await screen.findByText(/inválido o venció/)).toBeOnTheScreen();
  });
});

describe('MOB-002: cambiar contraseña y datos', () => {
  it('cambia la contraseña y guarda el token nuevo', async () => {
    const { llamadas } = backendFalso([
      { metodo: 'GET', ruta: /\/auth\/me$/, status: 200, cuerpo: { data: cuentaCliente } },
      { metodo: 'PUT', ruta: /\/auth\/password$/, status: 200, cuerpo: { message: 'ok', data: { token: 'token-nuevo', token_type: 'Bearer' } } },
    ]);
    await conSesion(<CambiarClave />);
    await fireEvent.changeText(await screen.findByTestId('clave-actual'), 'vieja-clave');
    await fireEvent.changeText(screen.getByTestId('clave-nueva'), 'nueva-clave-1');
    await fireEvent.changeText(screen.getByTestId('clave-confirmacion'), 'nueva-clave-1');
    await fireEvent.press(screen.getByTestId('clave-guardar'));

    expect(await screen.findByTestId('clave-volver')).toBeOnTheScreen();
    await waitFor(() => expect(almacen.get('remiserialh.sesion.token')).toBe('token-nuevo'));
    expect(llamadas.find((l) => l.metodo === 'PUT')?.cuerpo).toEqual({ password_actual: 'vieja-clave', password: 'nueva-clave-1', password_confirmation: 'nueva-clave-1' });
  });

  it('valida antes de enviar', async () => {
    const { llamadas } = backendFalso([{ metodo: 'GET', ruta: /\/auth\/me$/, status: 200, cuerpo: { data: cuentaCliente } }]);
    await conSesion(<CambiarClave />);
    await fireEvent.changeText(await screen.findByTestId('clave-actual'), 'x');
    await fireEvent.changeText(screen.getByTestId('clave-nueva'), 'corta');
    await fireEvent.press(screen.getByTestId('clave-guardar'));
    expect(screen.getByText('La contraseña debe tener al menos 8 caracteres.')).toBeOnTheScreen();
    expect(llamadas.some((l) => l.metodo === 'PUT')).toBe(false);
  });

  it('edita el teléfono y pide la contraseña solo si cambia el correo', async () => {
    const actualizada = { ...cuentaCliente, persona: { ...cuentaCliente.persona, telefono: '221 555-0000' } };
    const { llamadas } = backendFalso([
      { metodo: 'GET', ruta: /\/auth\/me$/, status: 200, cuerpo: { data: cuentaCliente } },
      { metodo: 'PATCH', ruta: /\/auth\/me$/, status: 200, cuerpo: { message: 'ok', data: { cuenta: actualizada } } },
    ]);
    await conSesion(<MisDatos />);
    await fireEvent.press(await screen.findByTestId('datos-editar'));
    expect(screen.queryByTestId('datos-password')).toBeNull();
    await fireEvent.changeText(screen.getByTestId('datos-telefono'), '221 555-0000');
    await fireEvent.press(screen.getByTestId('datos-guardar'));

    expect(await screen.findByText('Tus datos se actualizaron.')).toBeOnTheScreen();
    expect(screen.getByText('221 555-0000')).toBeOnTheScreen();
    expect(llamadas.find((l) => l.metodo === 'PATCH')?.cuerpo).toEqual({ telefono: '221 555-0000' });

    await fireEvent.press(screen.getByTestId('datos-editar'));
    await fireEvent.changeText(screen.getByTestId('datos-email'), 'otro@ejemplo.test');
    expect(screen.getByTestId('datos-password')).toBeOnTheScreen();
    await fireEvent.press(screen.getByTestId('datos-guardar'));
    expect(screen.getByText('Para cambiar el correo, ingresá tu contraseña.')).toBeOnTheScreen();
  });
});
