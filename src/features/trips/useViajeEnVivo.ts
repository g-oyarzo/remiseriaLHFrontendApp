import { useQuery, useQueryClient } from '@tanstack/react-query';
import { useCallback, useState } from 'react';

import { claves } from '@/app-config/queryClient';
import { mensajes as apiMensajes, viajes } from '@/services/api/endpoints';
import { useAlReconectar, useEventoCanal } from '@/services/realtime/realtime';
import type {
  Coordenada,
  EventoMensajeNuevo,
  EventoPagoActualizado,
  EventoUbicacion,
  EventoViajeEstado,
  Mensaje,
  Viaje,
} from '@/types/api';

import { chatHabilitado, esPosicionMasNueva } from './reglas';

/** Marca como leídos, en la caché, los mensajes que recibió `personaId` (el servidor ya los marcó o los marcará el chat). */
export function marcarRecibidosComoLeidos(mensajes: Mensaje[] | undefined, personaId: number): Mensaje[] | undefined {
  return mensajes?.map((m) => (m.receptor_persona_id === personaId && !m.leido ? { ...m, leido: true } : m));
}

/**
 * Estado de un viaje en tiempo real.
 *
 * Datos: `GET /viajes/{id}` (fuente de verdad). Eventos de
 * `private-viaje.{id}`:
 * - `viaje.estado` y `pago.actualizado` → se vuelve a pedir el viaje (el
 *   evento trae solo el estado; el resto de los datos llega por REST);
 * - `busqueda.agotada` → no se encontró conductor: se vuelve a pedir el viaje,
 *   que trae `busqueda_agotada_en` (backend, 2026-12-04);
 * - `ubicacion.actualizada` → posición del conductor, descartando las más
 *   viejas que la última mostrada (`registrado_en`);
 * - `mensaje.nuevo` → se agrega al historial de mensajes en caché.
 * Los mensajes sin leer salen del historial (`leido === false` y dirigidos a
 * mí), no de un contador: así no se cuentan los que llegan mientras el chat
 * está abierto encima de esta pantalla (visto en el emulador el 2026-11-26).
 * Al reconectar el WebSocket se resincroniza por REST.
 */
export function useViajeEnVivo(id: number, personaId: number) {
  const queryClient = useQueryClient();
  const [posicionConductor, setPosicionConductor] = useState<{ coordenada: Coordenada; registradoEn: string } | null>(null);

  const consulta = useQuery({
    queryKey: claves.viaje(id),
    queryFn: () => viajes.ver(id),
    enabled: Number.isFinite(id) && id > 0,
  });

  const refrescar = useCallback(() => {
    void queryClient.invalidateQueries({ queryKey: claves.viaje(id) });
    void queryClient.invalidateQueries({ queryKey: ['viajes'] });
  }, [id, queryClient]);

  const canal = consulta.data ? `viaje.${id}` : null;
  const historial = useQuery({
    queryKey: claves.mensajes(id),
    queryFn: () => apiMensajes.listar(id),
    enabled: Boolean(consulta.data && chatHabilitado(consulta.data)),
  });
  const mensajesSinLeer = (historial.data ?? []).filter((m) => m.receptor_persona_id === personaId && !m.leido).length;

  useEventoCanal<EventoViajeEstado>(canal, 'viaje.estado', (evento) => {
    queryClient.setQueryData<Viaje>(claves.viaje(id), (actual) =>
      actual ? { ...actual, estado: evento.estado, conductor_id: evento.conductor_id } : actual,
    );
    refrescar();
  });
  useEventoCanal<EventoPagoActualizado>(canal, 'pago.actualizado', () => refrescar());
  useEventoCanal<{ viaje_id: number }>(canal, 'busqueda.agotada', () => refrescar());
  useEventoCanal<EventoUbicacion>(canal, 'ubicacion.actualizada', (evento) => {
    setPosicionConductor((anterior) =>
      esPosicionMasNueva(evento.registrado_en, anterior?.registradoEn ?? null)
        ? { coordenada: evento.ubicacion, registradoEn: evento.registrado_en }
        : anterior,
    );
  });
  useEventoCanal<EventoMensajeNuevo>(canal, 'mensaje.nuevo', (evento) => {
    queryClient.setQueryData<Mensaje[]>(claves.mensajes(id), (actuales = []) =>
      actuales.some((m) => m.id === evento.id) ? actuales : [...actuales, { ...evento }],
    );
  });

  useAlReconectar(refrescar);

  return {
    ...consulta,
    viaje: consulta.data,
    posicionConductor: posicionConductor?.coordenada ?? null,
    mensajesSinLeer,
    limpiarSinLeer: () =>
      queryClient.setQueryData<Mensaje[]>(claves.mensajes(id), (actuales) => marcarRecibidosComoLeidos(actuales, personaId)),
    refrescar,
  };
}
