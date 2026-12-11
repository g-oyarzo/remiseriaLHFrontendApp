import * as SecureStore from 'expo-secure-store';

/**
 * Persistencia del token de sesión en el almacenamiento seguro del sistema
 * (Keychain en iOS, Keystore + EncryptedSharedPreferences en Android).
 *
 * Solo se guarda el token y la fecha de emisión. Los datos de la cuenta se
 * vuelven a pedir con `/auth/me` al abrir la app: así no quedan datos
 * personales en el dispositivo y el backend valida el token en cada inicio.
 *
 * Accesibilidad AFTER_FIRST_UNLOCK_THIS_DEVICE_ONLY: el token no se copia a
 * backups ni a otro dispositivo, y la tarea de GPS en segundo plano del
 * conductor puede leerlo con la pantalla bloqueada (con WHEN_UNLOCKED la
 * tarea fallaría al bloquearse el teléfono durante un viaje).
 */
const CLAVE_TOKEN = 'remiserialh.sesion.token';
const CLAVE_EMITIDO = 'remiserialh.sesion.emitido_en';
const CLAVE_ROL = 'remiserialh.sesion.rol';

const opciones: SecureStore.SecureStoreOptions = {
  keychainAccessible: SecureStore.AFTER_FIRST_UNLOCK_THIS_DEVICE_ONLY,
};

export interface SesionGuardada {
  token: string;
  emitidoEn: number;
  rol: string | null;
}

export async function guardarSesion(token: string, rol: string, emitidoEn = Date.now()): Promise<void> {
  await SecureStore.setItemAsync(CLAVE_TOKEN, token, opciones);
  await SecureStore.setItemAsync(CLAVE_EMITIDO, String(emitidoEn), opciones);
  await SecureStore.setItemAsync(CLAVE_ROL, rol, opciones);
}

export async function leerSesion(): Promise<SesionGuardada | null> {
  try {
    const token = await SecureStore.getItemAsync(CLAVE_TOKEN, opciones);
    if (!token) return null;
    const emitido = Number(await SecureStore.getItemAsync(CLAVE_EMITIDO, opciones));
    const rol = await SecureStore.getItemAsync(CLAVE_ROL, opciones);
    return { token, emitidoEn: Number.isFinite(emitido) && emitido > 0 ? emitido : 0, rol };
  } catch {
    // Keystore corrupto o clave invalidada (por ejemplo, cambio de bloqueo de
    // pantalla en Android): se trata como sesión inexistente.
    return null;
  }
}

export async function borrarSesion(): Promise<void> {
  await Promise.allSettled([
    SecureStore.deleteItemAsync(CLAVE_TOKEN, opciones),
    SecureStore.deleteItemAsync(CLAVE_EMITIDO, opciones),
    SecureStore.deleteItemAsync(CLAVE_ROL, opciones),
  ]);
}
