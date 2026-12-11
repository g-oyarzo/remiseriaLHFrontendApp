import { useQuery } from '@tanstack/react-query';

import { claves } from '@/app-config/queryClient';
import { viajes } from '@/services/api/endpoints';
import type { EstadoViaje, Viaje } from '@/types/api';

/** Orden de prioridad del "viaje activo": el primero que exista gana. */
const ESTADOS: EstadoViaje[] = ['en_curso', 'aceptado', 'solicitado', 'reservado'];

/**
 * Viajes en curso o próximos del usuario, en una sola consulta con
 * `estado[]` (BK-07 / MOB-003, 2026-12-01; antes eran 4 consultas).
 */
export function useViajesActivos(habilitado = true) {
  return useQuery({
    queryKey: claves.viajesActivos,
    enabled: habilitado,
    queryFn: async () => {
      const todos = (await viajes.listar({ estado: ESTADOS, per_page: 40 })).data;
      let activo: Viaje | undefined;
      for (const estado of ESTADOS.slice(0, 3)) {
        activo = todos.find((v) => v.estado === estado);
        if (activo) break;
      }
      const reservas = todos
        .filter((v) => v.estado === 'reservado')
        .sort((a, b) => (a.fecha_viaje ?? '').localeCompare(b.fecha_viaje ?? ''));
      return { activo: activo ?? null, reservas };
    },
  });
}
