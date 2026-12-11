import { fireEvent, screen, waitFor } from '@testing-library/react-native';
import { router } from 'expo-router';

import { ConfirmarViaje } from '@/features/client/ConfirmarViaje';
import { TripDraftProvider, type Lugar } from '@/features/trips/tripDraft';
import { backendFalso, renderConProveedores, viajeBase } from '@/test-utils';

const origen: Lugar = { coordenada: { lat: -34.92, lng: -57.95 }, etiqueta: 'Calle 7 1234, La Plata', calle: 'Calle 7', numero: '1234', localidad: 'La Plata' };
const destino: Lugar = { coordenada: { lat: -34.9, lng: -57.93 }, etiqueta: 'Calle 12 600, La Plata', calle: 'Calle 12', numero: '600', localidad: 'La Plata' };

function cotizacion(id: string, monto = '2500.00', proveedorMapas: 'ors' | null = null) {
  return {
    data: {
      cotizacion_id: id,
      vigente_hasta: new Date(Date.now() + 5 * 60_000).toISOString(),
      monto,
      monto_base: monto,
      recargo: { porcentaje: '0.00', demanda_porcentaje: '0.00', clima_porcentaje: '0.00', ratio_demanda: null, precipitacion_mm: null, motivos: [] },
      distancia_km: 5.2,
      duracion_minutos: 15,
      metodo: 'mapa',
      tarifa: { id: 1, precio_base: '800.00', precio_por_km: '300.00' },
      zona_tarifaria_id: null,
      proveedor_mapas: proveedorMapas,
    },
  };
}

async function montar() {
  await renderConProveedores(
    <TripDraftProvider inicial={{ origen, destino }}>
      <ConfirmarViaje />
    </TripDraftProvider>,
  );
}

// La cuenta regresiva de la cotización corre cada segundo: con temporizadores
// simulados solo avanza dentro de waitFor/findBy (envueltos en act).
beforeEach(() => {
  jest.clearAllMocks();
  jest.useFakeTimers();
});
afterEach(() => jest.useRealTimers());

describe('confirmación de viaje (cotización con precio cerrado)', () => {
  it('muestra el precio que devuelve el backend y solicita con cotizacion_id', async () => {
    const { llamadas } = backendFalso([
      { metodo: 'POST', ruta: /\/viajes\/cotizar$/, status: 200, cuerpo: cotizacion('11111111-1111-4111-8111-111111111111') },
      { metodo: 'POST', ruta: /\/cliente\/viajes\/solicitar$/, status: 201, cuerpo: { data: viajeBase() } },
    ]);
    await montar();
    expect(await screen.findByTestId('monto-cotizado')).toHaveTextContent(/\$ 2\.500,00/);
    expect(screen.getByText(/5,2 km · Tiempo est\.: 15 min/)).toBeOnTheScreen();
    expect(llamadas[0].cuerpo).toEqual({ origen_lat: -34.92, origen_lng: -57.95, destino_lat: -34.9, destino_lng: -57.93, reserva: false });

    await fireEvent.press(screen.getByTestId('confirmar-viaje'));
    await waitFor(() => expect(router.replace).toHaveBeenCalledWith({ pathname: '/cliente/viaje/[id]', params: { id: '77' } }));
    const solicitud = llamadas.find((l) => l.url.endsWith('/cliente/viajes/solicitar'));
    expect(solicitud?.cuerpo).toMatchObject({
      cotizacion_id: '11111111-1111-4111-8111-111111111111',
      metodo_pago: 'efectivo',
      origen_calle: 'Calle 7',
      destino_numero: '600',
    });
    // La app nunca envía un monto propio.
    expect(solicitud?.cuerpo).not.toHaveProperty('monto_confirmado');
  });

  it('sin recorrido por calles (422): explica y ofrece cambiar el destino, sin inventar precio', async () => {
    backendFalso([
      { metodo: 'POST', ruta: /\/viajes\/cotizar$/, status: 422, cuerpo: { message: 'No se encontró un recorrido por calles entre el origen y el destino.', errors: { destino_lat: ['No se encontró un recorrido por calles entre el origen y el destino.'] } } },
    ]);
    await montar();
    expect(await screen.findByText(/No se encontró un recorrido por calles/)).toBeOnTheScreen();
    expect(screen.queryByTestId('monto-cotizado')).toBeNull();
    expect(screen.getByTestId('confirmar-viaje')).toBeDisabled();
    await fireEvent.press(screen.getByText('Cambiar destino'));
    expect(router.push).toHaveBeenCalledWith({ pathname: '/cliente/direccion', params: { campo: 'destino' } });
  });

  it('cotización vencida al confirmar (409): pide una nueva y muestra el precio actualizado', async () => {
    let cotizaciones = 0;
    const { llamadas } = backendFalso([
      {
        metodo: 'POST',
        ruta: /\/viajes\/cotizar$/,
        status: 200,
        cuerpo: () => {
          cotizaciones += 1;
          return cotizacion(`2222222${cotizaciones}-2222-4222-8222-222222222222`, cotizaciones === 1 ? '2500.00' : '2700.00');
        },
      },
      { metodo: 'POST', ruta: /\/cliente\/viajes\/solicitar$/, status: 409, cuerpo: { message: 'La cotización venció.', errors: { cotizacion_id: ['La cotización venció.'] } } },
    ]);
    await montar();
    await screen.findByTestId('monto-cotizado');
    await fireEvent.press(screen.getByTestId('confirmar-viaje'));
    expect(await screen.findByText(/La cotización venció o ya se usó/)).toBeOnTheScreen();
    await waitFor(() => expect(screen.getByTestId('monto-cotizado')).toHaveTextContent(/\$ 2\.700,00/));
    expect(llamadas.filter((l) => l.url.endsWith('/viajes/cotizar'))).toHaveLength(2);
    expect(router.replace).not.toHaveBeenCalled();
  });

  it('muestra la atribución de openrouteservice solo si calculó el recorrido (BK-03)', async () => {
    backendFalso([{ metodo: 'POST', ruta: /\/viajes\/cotizar$/, status: 200, cuerpo: cotizacion('44444444-4444-4444-8444-444444444444', '2500.00', 'ors') }]);
    await montar();
    await screen.findByTestId('monto-cotizado');
    expect(screen.getByTestId('atribucion-ors')).toHaveTextContent(/openrouteservice\.org/);
  });

  it('sin proveedor de mapas (contingencia) no muestra la atribución', async () => {
    backendFalso([{ metodo: 'POST', ruta: /\/viajes\/cotizar$/, status: 200, cuerpo: cotizacion('55555555-5555-4555-8555-555555555555') }]);
    await montar();
    await screen.findByTestId('monto-cotizado');
    expect(screen.queryByTestId('atribucion-ors')).toBeNull();
  });

  it('reserva: cotiza con reserva=true', async () => {
    const { llamadas } = backendFalso([{ metodo: 'POST', ruta: /\/viajes\/cotizar$/, status: 200, cuerpo: cotizacion('33333333-3333-4333-8333-333333333333') }]);
    await montar();
    await screen.findByTestId('monto-cotizado');
    await fireEvent.press(screen.getByText('Programar'));
    await waitFor(() => expect(llamadas.some((l) => (l.cuerpo as { reserva?: boolean })?.reserva === true)).toBe(true));
    expect(screen.getByText('Confirmar reserva')).toBeOnTheScreen();
  });
});
