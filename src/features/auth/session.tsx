import { createContext, useCallback, useContext, useEffect, useMemo, useRef, useState, type ReactNode } from 'react';
import { AppState } from 'react-native';

import { ApiError, configurarApi, esApiError } from '@/services/api/client';
import { auth, type DatosRegistro } from '@/services/api/endpoints';
import { borrarSesion, guardarSesion, leerSesion } from '@/services/storage/sessionStorage';
import type { Cuenta, Rol } from '@/types/api';

/**
 * Sesión de la app.
 *
 * El backend emite tokens de Sanctum que vencen a las 24 h
 * (SANCTUM_TOKEN_EXPIRATION=1440) y admite una sola sesión activa por cuenta.
 * La app rota el token (`/auth/refresh-token`) cuando tiene más de 12 h, al
 * abrirse o al volver al primer plano, y ante cualquier 401 cierra la sesión
 * local y vuelve al login.
 *
 * La navegación por rol es solo experiencia de uso: la autorización real la
 * hace el backend (middleware `role:` y policies).
 */

export type EstadoSesion = 'cargando' | 'anonimo' | 'autenticado' | 'error';
export type RolMovil = Extract<Rol, 'cliente' | 'conductor'>;

const ROTAR_TOKEN_DESPUES_MS = 12 * 60 * 60 * 1000;

let tokenActual: string | null = null;
/** Lectura síncrona del token para el cliente HTTP y el WebSocket. */
export function obtenerToken(): string | null {
  return tokenActual;
}

type OyenteCierre = () => void | Promise<void>;
const oyentesCierre = new Set<OyenteCierre>();
/** Permite a otros módulos (GPS, WebSocket, caché) limpiar su estado al cerrar sesión. */
export function alCerrarSesion(oyente: OyenteCierre): () => void {
  oyentesCierre.add(oyente);
  return () => oyentesCierre.delete(oyente);
}

const oyentesTokenNuevo = new Set<OyenteCierre>();
/**
 * Avisa cuando el backend emitió un token nuevo por cambio de contraseña o de
 * email (por ejemplo, para volver a registrar el dispositivo de push).
 */
export function alRenovarCredenciales(oyente: OyenteCierre): () => void {
  oyentesTokenNuevo.add(oyente);
  return () => oyentesTokenNuevo.delete(oyente);
}

interface ValorSesion {
  estado: EstadoSesion;
  cuenta: Cuenta | null;
  aviso: string | null;
  iniciarSesion: (email: string, password: string) => Promise<void>;
  registrarse: (datos: DatosRegistro) => Promise<void>;
  cerrarSesion: () => Promise<void>;
  recargarCuenta: () => Promise<void>;
  /** BK-14 (2026-12-01): cambia la contraseña y guarda el token nuevo. */
  cambiarPassword: (datos: { password_actual: string; password: string; password_confirmation: string }) => Promise<void>;
  /** BK-14: teléfono y/o email; si cambia el email guarda el token nuevo. */
  actualizarDatos: (datos: { telefono?: string | null; email?: string; password_actual?: string }) => Promise<void>;
  /** Baja de la cuenta del pasajero; si sale bien cierra la sesión local. */
  eliminarCuenta: (password_actual: string) => Promise<void>;
  reintentar: () => void;
  limpiarAviso: () => void;
}

const ContextoSesion = createContext<ValorSesion | null>(null);

export function esRolMovil(rol: Rol): rol is RolMovil {
  return rol === 'cliente' || rol === 'conductor';
}

export function SessionProvider({ children }: { children: ReactNode }) {
  const [estado, setEstado] = useState<EstadoSesion>('cargando');
  const [cuenta, setCuenta] = useState<Cuenta | null>(null);
  const [aviso, setAviso] = useState<string | null>(null);
  const [intento, setIntento] = useState(0);
  const emitidoEn = useRef(0);
  const rotando = useRef(false);

  const limpiarLocal = useCallback(async (mensaje: string | null) => {
    tokenActual = null;
    emitidoEn.current = 0;
    await borrarSesion();
    await Promise.allSettled([...oyentesCierre].map((oyente) => oyente()));
    setCuenta(null);
    setAviso(mensaje);
    setEstado('anonimo');
  }, []);

  useEffect(() => {
    configurarApi({
      obtenerToken,
      alNoAutorizado: () => {
        if (tokenActual) void limpiarLocal('Tu sesión venció o se inició en otro dispositivo. Volvé a ingresar.');
      },
    });
  }, [limpiarLocal]);

  const aceptarCuenta = useCallback(
    async (token: string, nuevaCuenta: Cuenta, emitido: number) => {
      if (!esRolMovil(nuevaCuenta.rol)) {
        // El administrador usa el panel web; no se deja una sesión abierta acá.
        tokenActual = token;
        try {
          await auth.logout();
        } catch {
          /* el token igual se descarta localmente */
        }
        await limpiarLocal('Las cuentas de administración se usan desde el panel web.');
        return;
      }
      tokenActual = token;
      emitidoEn.current = emitido;
      await guardarSesion(token, nuevaCuenta.rol, emitido);
      setCuenta(nuevaCuenta);
      setAviso(null);
      setEstado('autenticado');
    },
    [limpiarLocal],
  );

  const rol = cuenta?.rol ?? '';
  const rotarSiCorresponde = useCallback(async () => {
    if (!tokenActual || rotando.current) return;
    if (Date.now() - emitidoEn.current < ROTAR_TOKEN_DESPUES_MS) return;
    rotando.current = true;
    try {
      const { token } = await auth.renovarToken();
      tokenActual = token;
      emitidoEn.current = Date.now();
      await guardarSesion(token, rol, emitidoEn.current);
    } catch {
      // Un 401 ya cerró la sesión; un error de red se reintenta en el
      // próximo regreso al primer plano.
    } finally {
      rotando.current = false;
    }
  }, [rol]);

  // Restaurar la sesión guardada al abrir la app.
  useEffect(() => {
    let cancelado = false;
    (async () => {
      setEstado('cargando');
      const guardada = await leerSesion();
      if (!guardada) {
        if (!cancelado) setEstado('anonimo');
        return;
      }
      tokenActual = guardada.token;
      emitidoEn.current = guardada.emitidoEn;
      try {
        const me = await auth.me();
        if (cancelado) return;
        await aceptarCuenta(guardada.token, me, guardada.emitidoEn);
      } catch (error) {
        if (cancelado) return;
        if (esApiError(error) && error.status === 401) return; // alNoAutorizado ya limpió
        // Sin conexión: se conserva el token y se ofrece reintentar.
        setEstado('error');
      }
    })();
    return () => {
      cancelado = true;
    };
  }, [aceptarCuenta, intento]);

  useEffect(() => {
    if (estado !== 'autenticado') return;
    void rotarSiCorresponde();
    const suscripcion = AppState.addEventListener('change', (nuevo) => {
      if (nuevo === 'active') void rotarSiCorresponde();
    });
    return () => suscripcion.remove();
  }, [estado, rotarSiCorresponde]);

  const iniciarSesion = useCallback(
    async (email: string, password: string) => {
      const datos = await auth.login(email.trim(), password);
      // El login no trae el perfil del conductor (vehículo, en_servicio).
      tokenActual = datos.token;
      let completa: Cuenta = datos.cuenta;
      try {
        completa = await auth.me();
      } catch (error) {
        if (!(error instanceof ApiError) || error.status === 401) throw error;
      }
      await aceptarCuenta(datos.token, completa, Date.now());
    },
    [aceptarCuenta],
  );

  const registrarse = useCallback(
    async (datosRegistro: DatosRegistro) => {
      const datos = await auth.registrar(datosRegistro);
      await aceptarCuenta(datos.token, datos.cuenta, Date.now());
    },
    [aceptarCuenta],
  );

  const cerrarSesion = useCallback(async () => {
    try {
      if (tokenActual) await auth.logout();
    } catch {
      /* se cierra localmente aunque el servidor no responda */
    }
    await limpiarLocal(null);
  }, [limpiarLocal]);

  const recargarCuenta = useCallback(async () => {
    const me = await auth.me();
    setCuenta(me);
  }, []);

  /** El backend revoca todas las sesiones y devuelve un token nuevo para este dispositivo. */
  const guardarTokenNuevo = useCallback(
    async (token: string) => {
      tokenActual = token;
      emitidoEn.current = Date.now();
      await guardarSesion(token, rol, emitidoEn.current);
      // Los dispositivos push de la cuenta se borran al cambiar la clave o
      // el email: se avisa para que se vuelva a registrar el token.
      await Promise.allSettled([...oyentesTokenNuevo].map((oyente) => oyente()));
    },
    [rol],
  );

  const cambiarPassword = useCallback(
    async (datos: { password_actual: string; password: string; password_confirmation: string }) => {
      const { token } = await auth.cambiarPassword(datos);
      await guardarTokenNuevo(token);
    },
    [guardarTokenNuevo],
  );

  const actualizarDatos = useCallback(
    async (datos: { telefono?: string | null; email?: string; password_actual?: string }) => {
      const respuesta = await auth.actualizarDatos(datos);
      if (respuesta.token) await guardarTokenNuevo(respuesta.token);
      // La respuesta trae el perfil completo; se mezcla con el actual por si
      // algún campo opcional (vehículo) no vino.
      setCuenta((actual) => (actual ? { ...actual, ...respuesta.cuenta } : respuesta.cuenta));
    },
    [guardarTokenNuevo],
  );

  const eliminarCuenta = useCallback(
    async (password_actual: string) => {
      await auth.eliminarCuenta(password_actual);
      // El backend ya borró el token, las sesiones y los dispositivos de push:
      // no se llama a /auth/logout (daría 401). Los oyentes de cierre solo
      // limpian estado local.
      await limpiarLocal('Tu cuenta se eliminó.');
    },
    [limpiarLocal],
  );

  const valor = useMemo<ValorSesion>(
    () => ({
      estado,
      cuenta,
      aviso,
      iniciarSesion,
      registrarse,
      cerrarSesion,
      recargarCuenta,
      cambiarPassword,
      actualizarDatos,
      eliminarCuenta,
      reintentar: () => setIntento((n) => n + 1),
      limpiarAviso: () => setAviso(null),
    }),
    [estado, cuenta, aviso, iniciarSesion, registrarse, cerrarSesion, recargarCuenta, cambiarPassword, actualizarDatos, eliminarCuenta],
  );

  return <ContextoSesion.Provider value={valor}>{children}</ContextoSesion.Provider>;
}

export function useSesion(): ValorSesion {
  const valor = useContext(ContextoSesion);
  if (!valor) throw new Error('useSesion debe usarse dentro de SessionProvider');
  return valor;
}

/** Cuenta autenticada; solo usar en pantallas protegidas. */
export function useCuenta(): Cuenta {
  const { cuenta } = useSesion();
  if (!cuenta) throw new Error('No hay una sesión activa');
  return cuenta;
}
