import { QueryClient, QueryClientProvider } from '@tanstack/react-query';
import { render, waitFor } from '@testing-library/react-native';
import type { ReactElement, ReactNode } from 'react';
import { SafeAreaProvider } from 'react-native-safe-area-context';

import { DialogoProvider } from '@/components/dialogo';

/** Respuesta HTTP sintética para `globalThis.fetch`. */
export function respuesta(status: number, cuerpo?: unknown, headers: Record<string, string> = {}): Response {
  return {
    ok: status >= 200 && status < 300,
    status,
    headers: { get: (k: string) => headers[k] ?? null },
    text: async () => (cuerpo === undefined ? '' : JSON.stringify(cuerpo)),
    json: async () => cuerpo,
  } as unknown as Response;
}

type Ruta = { metodo: string; ruta: RegExp; status: number; cuerpo?: unknown | ((body: unknown) => unknown) };

/**
 * Backend simulado: responde según método y ruta, y registra cada llamada.
 * Es un mock: nada de lo que pasa acá valida el backend real.
 */
export function backendFalso(rutas: Ruta[]) {
  const llamadas: { metodo: string; url: string; cuerpo: unknown; headers: Record<string, string> }[] = [];
  const fetchMock = jest.fn(async (url: string, init: RequestInit = {}) => {
    const metodo = (init.method ?? 'GET').toUpperCase();
    const cuerpo = init.body ? JSON.parse(String(init.body)) : undefined;
    llamadas.push({ metodo, url, cuerpo, headers: (init.headers ?? {}) as Record<string, string> });
    const ruta = rutas.find((r) => r.metodo === metodo && r.ruta.test(url));
    if (!ruta) return respuesta(404, { message: `Sin mock para ${metodo} ${url}` });
    const datos = typeof ruta.cuerpo === 'function' ? (ruta.cuerpo as (b: unknown) => unknown)(cuerpo) : ruta.cuerpo;
    return respuesta(ruta.status, datos);
  });
  globalThis.fetch = fetchMock as unknown as typeof fetch;
  return { llamadas, fetchMock };
}

// gcTime: Infinity evita el temporizador de limpieza (5 min por defecto) que
// deja vivo al worker de Jest después de las pruebas.
export function crearQueryClient() {
  return new QueryClient({ defaultOptions: { queries: { retry: false, gcTime: Infinity }, mutations: { retry: false, gcTime: Infinity } } });
}

export async function renderConProveedores(ui: ReactElement, envoltorio?: (hijos: ReactNode) => ReactNode) {
  const queryClient = crearQueryClient();
  const resultado = await render(
    <SafeAreaProvider initialMetrics={{ frame: { x: 0, y: 0, width: 390, height: 844 }, insets: { top: 0, left: 0, right: 0, bottom: 0 } }}>
      <QueryClientProvider client={queryClient}>
        <DialogoProvider>{envoltorio ? envoltorio(ui) : ui}</DialogoProvider>
      </QueryClientProvider>
    </SafeAreaProvider>,
  );
  return { ...resultado, queryClient };
}

/**
 * Espera a que terminen las consultas en curso, para que sus resultados se
 * apliquen dentro de act y no después de las aserciones síncronas.
 */
export async function esperarConsultas({ queryClient }: { queryClient: QueryClient }) {
  await waitFor(() => expect(queryClient.isFetching()).toBe(0));
}

export const personaCliente = { id: 10, nombre: 'Ana', apellido: 'Prueba', dni: '30111222', telefono: null };
export const cuentaCliente = { id: 1, email: 'ana@ejemplo.test', rol: 'cliente' as const, persona: personaCliente };
export const personaConductor = { id: 20, nombre: 'Juan', apellido: 'Demo', dni: '28111222', telefono: null };
export const cuentaConductor = {
  id: 2,
  email: 'juan@ejemplo.test',
  rol: 'conductor' as const,
  persona: personaConductor,
  conductor: { persona_id: 20, calificacion: '4.80', foto: null, en_servicio: false, vehiculo_id: 5, vehiculo: null },
};

export function viajeBase(extra: Record<string, unknown> = {}) {
  return {
    id: 77,
    cliente_id: 10,
    conductor_id: null,
    vehiculo_id: null,
    origen: { lat: -34.92, lng: -57.95 },
    destino: { lat: -34.9, lng: -57.93 },
    origen_localidad: 'La Plata',
    origen_calle: 'Calle 7',
    origen_numero: '1234',
    destino_localidad: 'La Plata',
    destino_calle: 'Calle 12',
    destino_numero: '600',
    estado: 'solicitado',
    tipo: 'actual',
    metodo_pago: 'efectivo',
    costo: '2500.00',
    calificacion: null,
    fecha_viaje: '2026-11-15T15:00:00-03:00',
    costo_final: null,
    ...extra,
  };
}
