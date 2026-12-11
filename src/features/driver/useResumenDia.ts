import { useQuery } from '@tanstack/react-query';

import { esApiError } from '@/services/api/client';
import { conductor, viajes } from '@/services/api/endpoints';
import type { Viaje } from '@/types/api';
import { importeDelViaje } from '@/utils/formato';

export interface ResumenDia {
  viajes: number;
  /** Lo cobrado hoy (pagos confirmados según el backend; no es la ganancia neta del conductor). */
  facturado: number;
}

function esDeHoy(iso: string | null | undefined, ahora: Date): boolean {
  if (!iso) return false;
  const d = new Date(iso);
  return d.getFullYear() === ahora.getFullYear() && d.getMonth() === ahora.getMonth() && d.getDate() === ahora.getDate();
}

/** Calcula el resumen a partir de los viajes finalizados (fecha de finalización o, si falta, del viaje). */
export function resumirDia(lista: Viaje[], ahora: Date = new Date()): ResumenDia {
  const deHoy = lista.filter((v) => v.estado === 'finalizado' && esDeHoy(v.finalizado_en ?? v.fecha_viaje, ahora));
  const facturado = deHoy.reduce((total, v) => total + (Number(importeDelViaje(v)) || 0), 0);
  return { viajes: deHoy.length, facturado };
}

/**
 * Resumen del día del conductor. El backend no tiene un endpoint de
 * ganancias para el conductor (BK-04), así que se arma con
 * `GET /viajes?estado=finalizado` (los más recientes primero; alcanza con
 * la primera página de 100 para un día de trabajo).
 */
export function useResumenDia() {
  return useQuery({
    queryKey: ['viajes', 'resumen-dia'],
    queryFn: async (): Promise<ResumenDia> => {
      // MOB-004 (2026-12-01): resumen calculado por el backend (BK-04):
      // cuenta los cobros confirmados. Si el backend no tiene el endpoint
      // (versión anterior, 404), se usa el cálculo local de siempre.
      try {
        const resumen = await conductor.resumen();
        return { viajes: resumen.viajes_finalizados, facturado: Number(resumen.monto_cobrado) || 0 };
      } catch (error) {
        if (!(esApiError(error) && error.status === 404)) throw error;
        return resumirDia((await viajes.listar({ estado: 'finalizado', per_page: 100 })).data);
      }
    },
    staleTime: 60_000,
  });
}
