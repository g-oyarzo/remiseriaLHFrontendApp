import { fireEvent, screen, waitFor } from '@testing-library/react-native';

import { ViajeCliente } from '@/features/client/ViajeCliente';
import { backendFalso, renderConProveedores, viajeBase } from '@/test-utils';

jest.mock('@/features/auth/session', () => ({
  ...jest.requireActual('@/features/auth/session'),
  useCuenta: () => require('@/test-utils').cuentaCliente,
}));

const expoRouter = jest.requireMock('expo-router') as { __params: { actuales: Record<string, string> } };

const SIN_MERCADO_PAGO = { metodo: 'GET', ruta: /configuracion$/, status: 200, cuerpo: { data: { habilitado: false } } };

function conViaje(extra: Record<string, unknown>, otras: Parameters<typeof backendFalso>[0] = []) {
  return backendFalso([{ metodo: 'GET', ruta: /\/viajes\/77$/, status: 200, cuerpo: { data: viajeBase(extra) } }, SIN_MERCADO_PAGO, ...otras]);
}

describe('ViajeCliente', () => {
  beforeEach(() => {
    expoRouter.__params.actuales = { id: '77' };
  });

  it('reserva: muestra cuándo lo pasan a buscar y permite cancelarla', async () => {
    conViaje({ estado: 'reservado', tipo: 'reserva' });
    await renderConProveedores(<ViajeCliente />);
    expect(await screen.findByText('Reserva confirmada')).toBeOnTheScreen();
    expect(screen.getByText(/^Pasamos a buscarte: /)).toBeOnTheScreen();
    expect(screen.getByText('Cancelar reserva')).toBeOnTheScreen();
  });

  it('búsqueda agotada: avisa que no hay conductores', async () => {
    conViaje({ estado: 'solicitado', busqueda_agotada_en: '2026-11-15T15:05:00-03:00' });
    await renderConProveedores(<ViajeCliente />);
    expect(await screen.findByText(/No encontramos conductores disponibles/)).toBeOnTheScreen();
  });

  it('en curso: no se puede cancelar desde la app', async () => {
    conViaje({ estado: 'en_curso' });
    await renderConProveedores(<ViajeCliente />);
    expect(await screen.findByText('Estás en viaje')).toBeOnTheScreen();
    expect(screen.getByText('Un viaje en curso solo puede cancelarlo la central.')).toBeOnTheScreen();
    expect(screen.queryByText('Cancelar viaje')).toBeNull();
  });

  it('origen por GPS sin calle: no muestra coordenadas', async () => {
    conViaje({ estado: 'solicitado', origen_calle: null, origen_numero: null, origen_localidad: null });
    await renderConProveedores(<ViajeCliente />);
    expect(await screen.findByText('Ubicación por GPS')).toBeOnTheScreen();
    expect(screen.queryByText(/-34\.92/)).toBeNull();
  });

  it('si cancelar falla muestra el error del backend', async () => {
    conViaje({ estado: 'solicitado' }, [
      { metodo: 'PATCH', ruta: /\/viajes\/77\/cancelar$/, status: 409, cuerpo: { message: 'El viaje ya fue aceptado.' } },
    ]);
    await renderConProveedores(<ViajeCliente />);
    await fireEvent.press(await screen.findByText('Cancelar viaje'));
    await fireEvent.press(screen.getByTestId('dialogo-confirmar'));
    expect(await screen.findByText('El viaje ya fue aceptado.')).toBeOnTheScreen();
  });

  it('viaje de otro pasajero: lo dice claramente', async () => {
    backendFalso([{ metodo: 'GET', ruta: /\/viajes\/77$/, status: 403, cuerpo: { message: 'This action is unauthorized.' } }]);
    await renderConProveedores(<ViajeCliente />);
    expect(await screen.findByText('Este viaje no es tuyo')).toBeOnTheScreen();
  });

  describe('finalizado', () => {
    const FINALIZADO = { estado: 'finalizado', costo_final: '2600.00', pago: { estado: 'confirmado', monto: '2600.00', proveedor: 'efectivo' } };

    it('califica con estrellas y agradece', async () => {
      const { llamadas } = conViaje(FINALIZADO, [
        { metodo: 'PATCH', ruta: /\/viajes\/77\/calificar$/, status: 200, cuerpo: { data: viajeBase({ ...FINALIZADO, calificacion: 4 }) } },
      ]);
      await renderConProveedores(<ViajeCliente />);
      expect(await screen.findByText('¡Viaje finalizado!')).toBeOnTheScreen();
      expect(screen.getByText('Descargar comprobante')).toBeOnTheScreen();
      expect(screen.getByRole('button', { name: 'Enviar calificación' })).toBeDisabled();

      await fireEvent.press(screen.getByLabelText('4 estrellas'));
      await fireEvent.press(screen.getByText('Enviar calificación'));

      expect(await screen.findByText('Calificaste este viaje con 4 estrellas. ¡Gracias!')).toBeOnTheScreen();
      const patch = llamadas.find((l) => l.metodo === 'PATCH');
      expect(patch?.cuerpo).toEqual({ calificacion: 4 });
    });

    it('si calificar falla muestra el error y deja reintentar', async () => {
      conViaje(FINALIZADO, [
        { metodo: 'PATCH', ruta: /\/viajes\/77\/calificar$/, status: 422, cuerpo: { message: 'El viaje ya fue calificado.' } },
      ]);
      await renderConProveedores(<ViajeCliente />);
      await fireEvent.press(await screen.findByLabelText('5 estrellas'));
      await fireEvent.press(screen.getByText('Enviar calificación'));
      expect(await screen.findByText('El viaje ya fue calificado.')).toBeOnTheScreen();
      await waitFor(() => expect(screen.getByRole('button', { name: 'Enviar calificación' })).toBeEnabled());
    });

    it('ya calificado: no vuelve a pedir estrellas', async () => {
      conViaje({ ...FINALIZADO, calificacion: 1 });
      await renderConProveedores(<ViajeCliente />);
      expect(await screen.findByText('Calificaste este viaje con 1 estrella. ¡Gracias!')).toBeOnTheScreen();
      expect(screen.queryByText('¿Cómo calificarías tu viaje?')).toBeNull();
    });
  });
});
