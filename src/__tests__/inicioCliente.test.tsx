import { fireEvent, screen, waitFor } from '@testing-library/react-native';
import * as Location from 'expo-location';

import { InicioCliente } from '@/features/client/InicioCliente';
import { direccionParaApi, TripDraftProvider, useBorradorViaje, type Lugar } from '@/features/trips/tripDraft';
import { backendFalso, renderConProveedores } from '@/test-utils';

jest.mock('@/features/auth/session', () => ({
  ...jest.requireActual('@/features/auth/session'),
  useCuenta: () => require('@/test-utils').cuentaCliente,
}));

const permisoActual = Location.getForegroundPermissionsAsync as unknown as jest.Mock;
const pedirPermiso = Location.requestForegroundPermissionsAsync as unknown as jest.Mock;
const reverso = Location.reverseGeocodeAsync as unknown as jest.Mock;

/** Expone el origen del borrador para revisar qué se guardaría en el viaje. */
let origenActual: Lugar | null = null;
function EspiaOrigen() {
  origenActual = useBorradorViaje().origen;
  return null;
}

function renderInicio() {
  backendFalso([{ metodo: 'GET', ruta: /\/viajes\?/, status: 200, cuerpo: { data: [] } }]);
  return renderConProveedores(<InicioCliente />, (hijos) => (
    <TripDraftProvider>
      {hijos}
      <EspiaOrigen />
    </TripDraftProvider>
  ));
}

describe('inicio del pasajero: permiso de ubicación (P-20)', () => {
  beforeEach(() => {
    pedirPermiso.mockClear();
    reverso.mockClear();
    origenActual = null;
  });

  it('sin permiso concedido no lo pide al abrir; lo pide al tocar "mi ubicación"', async () => {
    permisoActual.mockResolvedValue({ granted: false, canAskAgain: true });
    await renderInicio();
    await waitFor(() => expect(screen.getByText('Elegí el punto de partida')).toBeOnTheScreen());
    expect(pedirPermiso).not.toHaveBeenCalled();

    pedirPermiso.mockResolvedValueOnce({ granted: true, canAskAgain: true });
    await fireEvent.press(screen.getByLabelText('Centrar en mi ubicación'));
    expect(pedirPermiso).toHaveBeenCalledTimes(1);
    await waitFor(() => expect(screen.getByText('Tu ubicación actual')).toBeOnTheScreen());
    permisoActual.mockReset();
    permisoActual.mockResolvedValue({ granted: true, canAskAgain: true });
  });

  it('con permiso ya concedido usa la ubicación al abrir sin mostrar el pedido', async () => {
    permisoActual.mockResolvedValue({ granted: true, canAskAgain: true });
    await renderInicio();
    await waitFor(() => expect(screen.getByText('Tu ubicación actual')).toBeOnTheScreen());
    expect(pedirPermiso).not.toHaveBeenCalled();
  });
});

describe('origen tomado del GPS (MOB-008)', () => {
  it('guarda las coordenadas exactas sin calle inventada y sin usar el geocodificador inverso', async () => {
    // En La Plata el inverso nombra Plaza Moreno como "Diag. 684 1, Villa Elvira".
    reverso.mockResolvedValue([{ street: 'Diag. 684', streetNumber: '1', city: 'Villa Elvira' }]);
    permisoActual.mockResolvedValue({ granted: true, canAskAgain: true });
    await renderInicio();
    await waitFor(() => expect(screen.getByText('Tu ubicación actual')).toBeOnTheScreen());
    expect(screen.queryByText(/Diag\. 684/)).toBeNull();
    expect(reverso).not.toHaveBeenCalled();
    expect(origenActual?.coordenada).toEqual({ lat: -34.92, lng: -57.95 });
    expect(direccionParaApi('origen', origenActual!)).toEqual({ origen_calle: null, origen_numero: null, origen_localidad: null });
    reverso.mockReset();
    reverso.mockResolvedValue([{ street: 'Calle 7', streetNumber: '1234', city: 'La Plata' }]);
  });
});
