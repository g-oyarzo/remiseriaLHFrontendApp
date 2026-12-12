import { useQuery } from '@tanstack/react-query';
import { useEffect, useState } from 'react';

import { segundosRestantes } from '@/features/trips/reglas';
import type { Lugar } from '@/features/trips/tripDraft';
import { viajes } from '@/services/api/endpoints';

/**
 * Cotización con precio cerrado (`POST /viajes/cotizar`).
 *
 * El monto lo calcula y lo guarda el backend; la app nunca lo modifica. La
 * cotización vence en 5 minutos (`vigente_hasta`) y es de un solo uso: al
 * vencer se pide una nueva. Las reservas se cotizan con `reserva: true`
 * (sin recargo dinámico) y solo sirven para reservar.
 *
 * No se recotiza sola (ni al volver al primer plano ni al reconectar): el
 * precio que ve el pasajero no cambia sin que él lo pida.
 */
export function useCotizacion(origen: Lugar | null, destino: Lugar | null, reserva: boolean) {
  const consulta = useQuery({
    queryKey: [
      'cotizacion',
      origen?.coordenada.lat,
      origen?.coordenada.lng,
      destino?.coordenada.lat,
      destino?.coordenada.lng,
      reserva,
    ],
    enabled: Boolean(origen && destino),
    queryFn: () =>
      viajes.cotizar(
        {
          origen_lat: origen!.coordenada.lat,
          origen_lng: origen!.coordenada.lng,
          destino_lat: destino!.coordenada.lat,
          destino_lng: destino!.coordenada.lng,
        },
        reserva,
      ),
    staleTime: Infinity,
    gcTime: 0,
    retry: false,
    refetchOnWindowFocus: false,
    refetchOnReconnect: false,
  });

  const cotizacion = consulta.data ?? null;
  // Cuenta regresiva asociada a la cotización que la produjo, para no
  // mezclar el valor de una cotización anterior con la nueva.
  const [cuenta, setCuenta] = useState<{ id: string; restantes: number } | null>(null);
  useEffect(() => {
    if (!cotizacion) return;
    const actualizar = () =>
      setCuenta({ id: cotizacion.cotizacion_id, restantes: segundosRestantes(cotizacion.vigente_hasta) });
    const primero = setTimeout(actualizar, 0);
    const intervalo = setInterval(actualizar, 1000);
    return () => {
      clearTimeout(primero);
      clearInterval(intervalo);
    };
  }, [cotizacion]);

  const restantes = cotizacion && cuenta?.id === cotizacion.cotizacion_id ? cuenta.restantes : null;

  return {
    cotizacion,
    error: consulta.error,
    cargando: consulta.isFetching,
    vencida: restantes === 0,
    restantes: restantes ?? 0,
    recotizar: () => void consulta.refetch(),
  };
}
