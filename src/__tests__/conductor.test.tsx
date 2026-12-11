import { act, fireEvent, screen, waitFor } from '@testing-library/react-native';
import { router } from 'expo-router';
import * as Location from 'expo-location';

import { CobroConductor } from '@/features/driver/CobroConductor';
import { TarjetaOferta } from '@/features/driver/InicioConductor';
import { urlNavegacion, ViajeConductor } from '@/features/driver/ViajeConductor';
import { marcarRecibidosComoLeidos } from '@/features/trips/useViajeEnVivo';
import { claves } from '@/app-config/queryClient';
import { backendFalso, cuentaConductor, esperarConsultas, renderConProveedores, viajeBase } from '@/test-utils';
import type { OfertaViaje, Viaje } from '@/types/api';

jest.mock('@/features/auth/session', () => ({
  ...jest.requireActual('@/features/auth/session'),
  useCuenta: () => require('@/test-utils').cuentaConductor,
}));

const expoRouter = jest.requireMock('expo-router') as { __params: { actuales: Record<string, string> } };

function oferta(segundos: number): OfertaViaje {
  return {
    ...(viajeBase() as unknown as Viaje),
    asignacion: { id: 5, expira_en: new Date(Date.now() + segundos * 1000).toISOString(), distancia_metros: 850 },
  };
}

beforeEach(() => jest.clearAllMocks());

describe('ofertas de viaje', () => {
  it('muestra la oferta con su cuenta regresiva y la acepta', async () => {
    const { llamadas } = backendFalso([
      { metodo: 'POST', ruta: /\/conductor\/viajes\/77\/aceptar$/, status: 200, cuerpo: { data: viajeBase({ estado: 'aceptado', conductor_id: 20 }) } },
    ]);
    const alResolver = jest.fn();
    await renderConProveedores(<TarjetaOferta oferta={oferta(30)} alResolver={alResolver} />);
    expect(screen.getByText('$ 2.500,00')).toBeOnTheScreen();
    expect(screen.getByText('ORIGEN (A 850 M)')).toBeOnTheScreen();
    expect(screen.getByText('¡NUEVA SOLICITUD!')).toBeOnTheScreen();
    await fireEvent.press(screen.getByTestId('aceptar-oferta'));
    await waitFor(() => expect(router.push).toHaveBeenCalledWith({ pathname: '/conductor/viaje/[id]', params: { id: '77' } }));
    expect(llamadas[0]).toMatchObject({ metodo: 'POST' });
  });

  it('si otro la tomó o venció (409) lo informa', async () => {
    backendFalso([{ metodo: 'POST', ruta: /aceptar$/, status: 409, cuerpo: { message: 'La oferta expiró.' } }]);
    await renderConProveedores(<TarjetaOferta oferta={oferta(30)} alResolver={jest.fn()} />);
    await fireEvent.press(screen.getByTestId('aceptar-oferta'));
    expect(await screen.findByText('La oferta ya no está disponible.')).toBeOnTheScreen();
    expect(router.push).not.toHaveBeenCalled();
  });

  it('si el chofer ya no tiene la oferta (403) también lo informa sin el mensaje crudo', async () => {
    backendFalso([{ metodo: 'POST', ruta: /aceptar$/, status: 403, cuerpo: { message: 'This action is unauthorized.' } }]);
    await renderConProveedores(<TarjetaOferta oferta={oferta(30)} alResolver={jest.fn()} />);
    await fireEvent.press(screen.getByTestId('aceptar-oferta'));
    expect(await screen.findByText('La oferta ya no está disponible.')).toBeOnTheScreen();
    expect(screen.queryByText('This action is unauthorized.')).toBeNull();
  });

  it('rechaza la oferta', async () => {
    const { llamadas } = backendFalso([{ metodo: 'POST', ruta: /rechazar$/, status: 200, cuerpo: { message: 'Oferta rechazada.' } }]);
    const alResolver = jest.fn();
    await renderConProveedores(<TarjetaOferta oferta={oferta(30)} alResolver={alResolver} />);
    await fireEvent.press(screen.getByText('Rechazar'));
    await waitFor(() => expect(alResolver).toHaveBeenCalled());
    expect(llamadas[0].url).toMatch(/\/conductor\/viajes\/77\/rechazar$/);
  });

  it('una oferta vencida no se puede aceptar', async () => {
    backendFalso([]);
    await renderConProveedores(<TarjetaOferta oferta={oferta(-1)} alResolver={jest.fn()} />);
    expect(screen.getByTestId('aceptar-oferta')).toBeDisabled();
  });
});

describe('viaje del conductor', () => {
  it('finalizar lejos del destino: informa la distancia (geocerca de 100 m)', async () => {
    expoRouter.__params.actuales = { id: '77' };
    const { llamadas } = backendFalso([
      { metodo: 'GET', ruta: /\/viajes\/77$/, status: 200, cuerpo: { data: viajeBase({ estado: 'en_curso', conductor_id: 20 }) } },
      { metodo: 'POST', ruta: /\/finalizar$/, status: 422, cuerpo: { message: 'Todavía no llegó al destino del viaje.', distancia_al_destino_metros: 450 } },
    ]);
    await renderConProveedores(<ViajeConductor />);
    await fireEvent.press(await screen.findByTestId('finalizar-viaje'));
    expect(await screen.findByText(/Todavía estás a 450 m del destino/)).toBeOnTheScreen();
    const finalizar = llamadas.find((l) => l.url.endsWith('/finalizar'));
    expect(finalizar?.cuerpo).toEqual({ lat: -34.92, lng: -57.95, precision_metros: 8 });
    expect(Location.getCurrentPositionAsync).toHaveBeenCalled();
  });

  it('inicia un viaje aceptado', async () => {
    expoRouter.__params.actuales = { id: '77' };
    let estado = 'aceptado';
    const { llamadas } = backendFalso([
      { metodo: 'GET', ruta: /\/viajes\/77$/, status: 200, cuerpo: () => ({ data: viajeBase({ estado, conductor_id: 20 }) }) },
      {
        metodo: 'PATCH',
        ruta: /\/iniciar$/,
        status: 200,
        cuerpo: () => {
          estado = 'en_curso';
          return { data: viajeBase({ estado, conductor_id: 20 }) };
        },
      },
    ]);
    await renderConProveedores(<ViajeConductor />);
    await fireEvent.press(await screen.findByTestId('iniciar-viaje'));
    expect(await screen.findByTestId('finalizar-viaje')).toBeOnTheScreen();
    expect(llamadas.some((l) => l.metodo === 'PATCH' && l.url.endsWith('/conductor/viajes/77/iniciar'))).toBe(true);
  });

  it('los mensajes sin leer salen del historial y se limpian cuando el chat los marca leídos', async () => {
    // Regresión (emulador 2026-11-26): un mensaje leído con el chat abierto seguía contando al volver.
    expoRouter.__params.actuales = { id: '77' };
    backendFalso([
      { metodo: 'GET', ruta: /\/viajes\/77$/, status: 200, cuerpo: { data: viajeBase({ estado: 'aceptado', conductor_id: 20 }) } },
      {
        metodo: 'GET',
        ruta: /\/viajes\/77\/mensajes/,
        status: 200,
        cuerpo: { data: [{ id: 1, viaje_id: 77, emisor_persona_id: 10, receptor_persona_id: 20, contenido: 'Hola', leido: false, created_at: null }] },
      },
    ]);
    const { queryClient } = await renderConProveedores(<ViajeConductor />);
    expect(await screen.findByLabelText('Chat, 1 mensajes nuevos')).toBeOnTheScreen();
    await act(async () => {
      queryClient.setQueryData(claves.mensajes(77), (actuales: Parameters<typeof marcarRecibidosComoLeidos>[0]) => marcarRecibidosComoLeidos(actuales, 20));
    });
    expect(await screen.findByLabelText('Chat con el pasajero')).toBeOnTheScreen();
  });

  it('abre la navegación externa con el punto correcto', () => {
    expect(urlNavegacion({ lat: -34.9, lng: -57.9 }, 'android')).toBe('https://www.google.com/maps/dir/?api=1&destination=-34.9,-57.9&travelmode=driving');
    expect(urlNavegacion({ lat: -34.9, lng: -57.9 }, 'ios')).toBe('http://maps.apple.com/?daddr=-34.9,-57.9&dirflg=d');
  });
});

describe('cobro del conductor', () => {
  const finalizado = viajeBase({ estado: 'finalizado', conductor_id: 20, costo_final: '2500.00' }) as unknown as Viaje;

  it('registra efectivo por el importe exacto del backend', async () => {
    const { llamadas } = backendFalso([
      { metodo: 'GET', ruta: /mercadopago\/configuracion$/, status: 200, cuerpo: { data: { habilitado: false, public_key: null, tarjetas_guardadas: false, pagos_automaticos: false, consentimiento_version: '1' } } },
      { metodo: 'POST', ruta: /\/conductor\/viajes\/77\/pago$/, status: 201, cuerpo: { data: { id: 1, estado: 'confirmado' } } },
    ]);
    const alActualizar = jest.fn();
    await renderConProveedores(<CobroConductor viaje={finalizado} alActualizar={alActualizar} />);
    await fireEvent.press(screen.getByTestId('registrar-cobro'));
    expect(await screen.findByText('Cobro registrado.')).toBeOnTheScreen();
    expect(llamadas.find((l) => l.url.endsWith('/pago'))?.cuerpo).toEqual({ metodo_pago: 'efectivo', monto: '2500.00' });
  });

  it('si el importe no coincide (422) muestra el esperado', async () => {
    backendFalso([
      { metodo: 'GET', ruta: /configuracion$/, status: 200, cuerpo: { data: { habilitado: false } } },
      { metodo: 'POST', ruta: /\/pago$/, status: 422, cuerpo: { message: 'El monto no coincide con el importe del viaje.', importe_esperado: '2600.00' } },
    ]);
    await renderConProveedores(<CobroConductor viaje={finalizado} alActualizar={jest.fn()} />);
    await fireEvent.press(screen.getByTestId('registrar-cobro'));
    expect(await screen.findByText(/Importe del viaje: \$ 2\.600,00/)).toBeOnTheScreen();
  });

  it('un pago confirmado muestra el comprobante', async () => {
    backendFalso([{ metodo: 'GET', ruta: /configuracion$/, status: 200, cuerpo: { data: { habilitado: false } } }]);
    const pagado = { ...finalizado, pago: { estado: 'confirmado', monto: '2500.00', metodo_pago: 'efectivo' } } as unknown as Viaje;
    await esperarConsultas(await renderConProveedores(<CobroConductor viaje={pagado} alActualizar={jest.fn()} />));
    expect(screen.getByText(/Cobrado: \$ 2\.500,00/)).toBeOnTheScreen();
    expect(screen.getByText('Descargar comprobante')).toBeOnTheScreen();
  });

  it('Mercado Pago: genera el enlace y lo muestra como QR', async () => {
    const enlace = 'https://www.mercadopago.com.ar/checkout/v1/redirect?pref_id=123-abc';
    backendFalso([
      { metodo: 'GET', ruta: /configuracion$/, status: 200, cuerpo: { data: { habilitado: true } } },
      { metodo: 'POST', ruta: /\/viajes\/77\/pago\/mercadopago$/, status: 201, cuerpo: { data: { pago_id: 9, viaje_id: 77, monto: '2500.00', moneda: 'ARS', estado: 'pendiente', enlace_pago: enlace, vigente_hasta: null } } },
    ]);
    const conQr = { ...finalizado, metodo_pago: 'qr' } as Viaje;
    await renderConProveedores(<CobroConductor viaje={conQr} alActualizar={jest.fn()} />);
    await fireEvent.press(await screen.findByText('Cobrar con Mercado Pago'));
    expect(await screen.findByTestId('qr-cobro')).toBeOnTheScreen();
    expect(screen.getByLabelText(/QR para pagar \$ 2\.500,00/)).toBeOnTheScreen();
    expect(screen.getByText('Actualizar enlace')).toBeOnTheScreen();
  });

  it('cuenta de ejemplo usada en las pruebas', () => expect(cuentaConductor.rol).toBe('conductor'));
});
