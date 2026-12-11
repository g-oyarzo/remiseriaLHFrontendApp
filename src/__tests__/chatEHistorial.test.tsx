import { fireEvent, screen, waitFor } from '@testing-library/react-native';

import { ChatViaje } from '@/features/chat/ChatViaje';
import { HistorialViajes } from '@/features/trips/HistorialViajes';
import { backendFalso, renderConProveedores, viajeBase } from '@/test-utils';

jest.mock('@/features/auth/session', () => ({
  ...jest.requireActual('@/features/auth/session'),
  useCuenta: () => require('@/test-utils').cuentaCliente,
}));

const expoRouter = jest.requireMock('expo-router') as { __params: { actuales: Record<string, string> } };

const conductor = { persona_id: 20, calificacion: '4.80', foto: null, persona: { id: 20, nombre: 'Juan', apellido: 'Demo' } };
const mensaje = { id: 1, viaje_id: 77, emisor_persona_id: 20, receptor_persona_id: 10, contenido: 'Estoy a 3 cuadras', leido: true, created_at: '2026-11-15T14:32:00-03:00' };

beforeEach(() => {
  jest.clearAllMocks();
  expoRouter.__params.actuales = { id: '77' };
});

describe('chat', () => {
  it('muestra el historial, marca leídos y envía', async () => {
    const { llamadas } = backendFalso([
      { metodo: 'GET', ruta: /\/viajes\/77$/, status: 200, cuerpo: { data: viajeBase({ estado: 'aceptado', conductor_id: 20, conductor }) } },
      { metodo: 'GET', ruta: /\/viajes\/77\/mensajes/, status: 200, cuerpo: { data: [{ ...mensaje, leido: false }] } },
      { metodo: 'PATCH', ruta: /marcar-leidos$/, status: 200, cuerpo: { message: 'ok' } },
      { metodo: 'POST', ruta: /\/viajes\/77\/mensajes$/, status: 201, cuerpo: { data: { ...mensaje, id: 2, emisor_persona_id: 10, receptor_persona_id: 20, contenido: 'Te espero en la puerta', leido: false } } },
    ]);
    await renderConProveedores(<ChatViaje />);
    expect(await screen.findByText('Estoy a 3 cuadras')).toBeOnTheScreen();
    expect(screen.getByText('Juan Demo')).toBeOnTheScreen();
    await waitFor(() => expect(llamadas.some((l) => l.url.endsWith('/marcar-leidos'))).toBe(true));
    await fireEvent.changeText(screen.getByTestId('chat-entrada'), 'Te espero en la puerta');
    await fireEvent.press(screen.getByTestId('chat-enviar'));
    expect(await screen.findByText('Te espero en la puerta')).toBeOnTheScreen();
    expect(llamadas.find((l) => l.metodo === 'POST')?.cuerpo).toEqual({ contenido: 'Te espero en la puerta' });
  });

  it('si el envío falla conserva el texto para reintentar', async () => {
    backendFalso([
      { metodo: 'GET', ruta: /\/viajes\/77$/, status: 200, cuerpo: { data: viajeBase({ estado: 'en_curso', conductor_id: 20, conductor }) } },
      { metodo: 'GET', ruta: /mensajes/, status: 200, cuerpo: { data: [] } },
      { metodo: 'POST', ruta: /mensajes$/, status: 409, cuerpo: { message: 'Solo se puede chatear en viajes activos (aceptado o en curso).' } },
    ]);
    await renderConProveedores(<ChatViaje />);
    await fireEvent.changeText(await screen.findByTestId('chat-entrada'), 'Hola');
    await fireEvent.press(screen.getByTestId('chat-enviar'));
    expect(await screen.findByText(/Solo se puede chatear/)).toBeOnTheScreen();
    expect(screen.getByTestId('chat-entrada')).toHaveDisplayValue('Hola');
  });

  it('con el viaje terminado no permite escribir', async () => {
    backendFalso([
      { metodo: 'GET', ruta: /\/viajes\/77$/, status: 200, cuerpo: { data: viajeBase({ estado: 'finalizado', conductor_id: 20, conductor }) } },
      { metodo: 'GET', ruta: /mensajes/, status: 200, cuerpo: { data: [mensaje] } },
    ]);
    await renderConProveedores(<ChatViaje />);
    expect(await screen.findByText(/El chat está disponible mientras/)).toBeOnTheScreen();
    expect(screen.queryByTestId('chat-entrada')).toBeNull();
  });

  it('chat de un viaje ajeno (403): no muestra datos', async () => {
    backendFalso([
      { metodo: 'GET', ruta: /\/viajes\/77$/, status: 403, cuerpo: { message: 'This action is unauthorized.' } },
      { metodo: 'GET', ruta: /mensajes/, status: 403, cuerpo: { message: 'This action is unauthorized.' } },
    ]);
    await renderConProveedores(<ChatViaje />);
    expect(await screen.findByText('No pudimos cargar la información')).toBeOnTheScreen();
  });
});

describe('historial', () => {
  it('lista los viajes con fecha, estado, precio y medio de pago', async () => {
    backendFalso([
      {
        metodo: 'GET',
        ruta: /\/viajes\?/,
        status: 200,
        cuerpo: { current_page: 1, last_page: 1, per_page: 15, total: 1, data: [viajeBase({ estado: 'finalizado', costo_final: '2500.00', pago: { estado: 'confirmado' } })] },
      },
    ]);
    await renderConProveedores(<HistorialViajes />);
    expect(await screen.findByText('Finalizado')).toBeOnTheScreen();
    expect(screen.getByText('$ 2.500,00')).toBeOnTheScreen();
    expect(screen.getByText(/Efectivo · Pagado/)).toBeOnTheScreen();
    expect(screen.getByText('1 viaje')).toBeOnTheScreen();
  });

  it('vacío: explica y ofrece pedir un viaje', async () => {
    backendFalso([{ metodo: 'GET', ruta: /\/viajes\?/, status: 200, cuerpo: { current_page: 1, last_page: 1, per_page: 15, total: 0, data: [] } }]);
    await renderConProveedores(<HistorialViajes />);
    expect(await screen.findByText('Todavía no hay viajes')).toBeOnTheScreen();
    expect(screen.getByText('Pedir un viaje')).toBeOnTheScreen();
  });

  it('filtra reservas por tipo programado', async () => {
    const { llamadas } = backendFalso([{ metodo: 'GET', ruta: /\/viajes\?/, status: 200, cuerpo: { current_page: 1, last_page: 1, per_page: 15, total: 0, data: [] } }]);
    await renderConProveedores(<HistorialViajes />);
    await screen.findByText('Todavía no hay viajes');
    await fireEvent.press(screen.getByText('Reservas'));
    await waitFor(() => expect(llamadas.some((l) => l.url.includes('tipo=programado'))).toBe(true));
  });
});
