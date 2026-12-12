import { fireEvent, screen, waitFor } from '@testing-library/react-native';
import { useState } from 'react';
import { Text } from 'react-native';

import { useDialogo, type OpcionesDialogo } from '@/components/dialogo';
import { ViajeCliente } from '@/features/client/ViajeCliente';
import { backendFalso, renderConProveedores, viajeBase } from '@/test-utils';

jest.mock('@/features/auth/session', () => ({
  ...jest.requireActual('@/features/auth/session'),
  useCuenta: () => require('@/test-utils').cuentaCliente,
}));

const expoRouter = jest.requireMock('expo-router') as { __params: { actuales: Record<string, string> } };

const OPCIONES: OpcionesDialogo = { titulo: 'Eliminar tarjeta', mensaje: '¿Querés desvincularla?', textoConfirmar: 'Eliminar', tono: 'peligro', icono: 'credit-card-off' };

/** Abre el diálogo y muestra el resultado de la confirmación. */
function Prueba({ opciones = OPCIONES }: { opciones?: OpcionesDialogo }) {
  const { confirmar } = useDialogo();
  const [resultado, setResultado] = useState('');
  return (
    <>
      <Text onPress={() => void confirmar(opciones).then((r) => setResultado(String(r)))}>abrir</Text>
      <Text testID="resultado">{resultado}</Text>
    </>
  );
}

const resultado = () => screen.getByTestId('resultado');

describe('diálogo de confirmación', () => {
  it('muestra título, mensaje y acciones; confirmar devuelve true', async () => {
    await renderConProveedores(<Prueba />);
    await fireEvent.press(screen.getByText('abrir'));
    expect(screen.getByText('Eliminar tarjeta')).toBeOnTheScreen();
    expect(screen.getByText('¿Querés desvincularla?')).toBeOnTheScreen();
    expect(screen.getByText('Cancelar')).toBeOnTheScreen();
    await fireEvent.press(screen.getByTestId('dialogo-confirmar'));
    await waitFor(() => expect(resultado()).toHaveTextContent('true'));
    expect(screen.queryByTestId('dialogo')).toBeNull();
  });

  it('el botón secundario devuelve false', async () => {
    await renderConProveedores(<Prueba opciones={{ ...OPCIONES, textoCancelar: 'No, volver' }} />);
    await fireEvent.press(screen.getByText('abrir'));
    await fireEvent.press(screen.getByText('No, volver'));
    await waitFor(() => expect(resultado()).toHaveTextContent('false'));
    expect(screen.queryByTestId('dialogo')).toBeNull();
  });

  it('el botón "atrás" de Android cancela', async () => {
    await renderConProveedores(<Prueba />);
    await fireEvent.press(screen.getByText('abrir'));
    await fireEvent(screen.getByTestId('dialogo-modal'), 'requestClose');
    await waitFor(() => expect(resultado()).toHaveTextContent('false'));
  });
});

describe('cancelar viaje con el diálogo', () => {
  beforeEach(() => {
    expoRouter.__params.actuales = { id: '77' };
  });

  it('pide confirmación y cancela al confirmar', async () => {
    let estado = 'solicitado';
    const { llamadas } = backendFalso([
      { metodo: 'GET', ruta: /\/viajes\/77$/, status: 200, cuerpo: () => ({ data: viajeBase({ estado }) }) },
      {
        metodo: 'PATCH',
        ruta: /\/viajes\/77\/cancelar$/,
        status: 200,
        cuerpo: () => {
          estado = 'cancelado';
          return { data: viajeBase({ estado }) };
        },
      },
    ]);
    await renderConProveedores(<ViajeCliente />);
    await fireEvent.press(await screen.findByText('Cancelar viaje'));
    expect(screen.getByText('¿Querés cancelar el viaje?')).toBeOnTheScreen();
    await fireEvent.press(screen.getByTestId('dialogo-confirmar'));
    expect(await screen.findByText('Viaje cancelado')).toBeOnTheScreen();
    expect(llamadas.some((l) => l.metodo === 'PATCH' && l.url.endsWith('/viajes/77/cancelar'))).toBe(true);
  });

  it('si se elige "No, volver" no llama al backend', async () => {
    const { llamadas } = backendFalso([{ metodo: 'GET', ruta: /\/viajes\/77$/, status: 200, cuerpo: { data: viajeBase({ estado: 'solicitado' }) } }]);
    await renderConProveedores(<ViajeCliente />);
    await fireEvent.press(await screen.findByText('Cancelar viaje'));
    await fireEvent.press(screen.getByText('No, volver'));
    await waitFor(() => expect(screen.queryByTestId('dialogo')).toBeNull());
    expect(llamadas.some((l) => l.metodo === 'PATCH')).toBe(false);
  });
});
