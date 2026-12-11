import { useQueryClient } from '@tanstack/react-query';
import * as Notifications from 'expo-notifications';
import { useRouter, type Href } from 'expo-router';
import { useEffect, useRef } from 'react';

import { claves } from '@/app-config/queryClient';
import { alCerrarSesion, alRenovarCredenciales, useSesion } from '@/features/auth/session';

import { configurarPresentacion, leerDatosPush, olvidarDispositivo, registrarDispositivo, type DatosPush } from './push';

configurarPresentacion();

/**
 * MOB-001 (2026-12-01): registra el dispositivo al iniciar sesión, lo vuelve
 * a registrar cuando el backend renueva las credenciales (cambio de clave o
 * de email) y abre la pantalla que corresponde al tocar una notificación.
 * No dibuja nada.
 */
export function PushNotificaciones() {
  const { estado, cuenta } = useSesion();
  const router = useRouter();
  const queryClient = useQueryClient();
  const rol = cuenta?.rol;
  const rolRef = useRef(rol);
  useEffect(() => {
    rolRef.current = rol;
  }, [rol]);

  // Registro del token mientras haya sesión.
  useEffect(() => {
    if (estado !== 'autenticado') return;
    void registrarDispositivo(true);
    const quitarRenovar = alRenovarCredenciales(async () => {
      await registrarDispositivo(false);
    });
    const quitarCierre = alCerrarSesion(() => olvidarDispositivo());
    return () => {
      quitarRenovar();
      quitarCierre();
    };
  }, [estado]);

  // Al tocar una notificación (o si abrió la app desde ella).
  useEffect(() => {
    const abrir = (datos: DatosPush | null) => {
      if (!datos || !rolRef.current) return;
      if (datos.tipo === 'asignacion.ofrecida' && rolRef.current === 'conductor') {
        void queryClient.invalidateQueries({ queryKey: claves.ofertas });
        router.navigate('/conductor' as Href);
      } else if (datos.tipo === 'viaje.estado' && rolRef.current === 'cliente') {
        void queryClient.invalidateQueries({ queryKey: claves.viaje(datos.viaje_id) });
        void queryClient.invalidateQueries({ queryKey: claves.viajesActivos });
        router.navigate(`/cliente/viaje/${datos.viaje_id}` as Href);
      }
    };

    const suscripcion = Notifications.addNotificationResponseReceivedListener((respuesta) =>
      abrir(leerDatosPush(respuesta.notification.request.content.data)),
    );

    if (estado === 'autenticado') {
      const ultima = Notifications.getLastNotificationResponse();
      if (ultima) {
        abrir(leerDatosPush(ultima.notification.request.content.data));
        Notifications.clearLastNotificationResponse();
      }
    }

    return () => suscripcion.remove();
  }, [estado, queryClient, router]);

  // Con la app abierta, una oferta recibida por push refresca la lista
  // (por si el WebSocket estaba desconectado).
  useEffect(() => {
    const suscripcion = Notifications.addNotificationReceivedListener((notificacion) => {
      const datos = leerDatosPush(notificacion.request.content.data);
      if (datos?.tipo === 'asignacion.ofrecida') void queryClient.invalidateQueries({ queryKey: claves.ofertas });
      if (datos?.tipo === 'viaje.estado') void queryClient.invalidateQueries({ queryKey: claves.viaje(datos.viaje_id) });
    });
    return () => suscripcion.remove();
  }, [queryClient]);

  return null;
}
