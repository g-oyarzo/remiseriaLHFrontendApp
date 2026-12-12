import { fireEvent, screen } from '@testing-library/react-native';

import { CobroConductor } from '@/features/driver/CobroConductor';
import { llegadaEstimada } from '@/features/driver/componentes';
import { TarjetaOferta } from '@/features/driver/InicioConductor';
import { PerfilConductor } from '@/features/driver/PerfilConductor';
import { resumirDia } from '@/features/driver/useResumenDia';
import { backendFalso, esperarConsultas, renderConProveedores, viajeBase } from '@/test-utils';
import type { OfertaViaje, Viaje } from '@/types/api';
import { descripcionVehiculo, formatearMinutos, lineasDireccion, nombreCorto } from '@/utils/formato';

jest.mock('@/features/auth/session', () => ({
  ...jest.requireActual('@/features/auth/session'),
  useSesion: () => ({ cerrarSesion: jest.fn(), recargarCuenta: jest.fn() }),
  useCuenta: () => ({
    ...require('@/test-utils').cuentaConductor,
    conductor: {
      ...require('@/test-utils').cuentaConductor.conductor,
      en_servicio: true,
      vehiculo: { id: 5, modelo: 'Onix', patente: 'ab123cd', color: 'Gris', anio: 2020 },
    },
  }),
}));

const ahora = new Date(2026, 10, 16, 18, 0);
const hoy = new Date(2026, 10, 16, 10, 0).toISOString();
const ayer = new Date(2026, 10, 15, 10, 0).toISOString();

function viaje(extra: Record<string, unknown>): Viaje {
  return viajeBase(extra) as unknown as Viaje;
}

describe('utilidades del chofer', () => {
  it('resumen del día: solo viajes finalizados hoy, sumando el importe final', () => {
    const lista = [
      viaje({ estado: 'finalizado', finalizado_en: hoy, costo_final: '2500.00' }),
      viaje({ estado: 'finalizado', finalizado_en: hoy, costo_final: null, costo: '1000.50' }),
      viaje({ estado: 'finalizado', finalizado_en: ayer, costo_final: '9999.00' }),
      viaje({ estado: 'cancelado', finalizado_en: hoy, costo_final: '5000.00' }),
    ];
    expect(resumirDia(lista, ahora)).toEqual({ viajes: 2, facturado: 3500.5 });
  });

  it('dirección en dos líneas, nombre corto y minutos', () => {
    expect(lineasDireccion(viaje({}), 'origen')).toEqual({ principal: 'Calle 7 1234', secundaria: 'La Plata' });
    expect(lineasDireccion(viaje({ destino_calle: null, destino_numero: null, destino_localidad: null }), 'destino')).toEqual({ principal: 'Punto elegido en el mapa', secundaria: null });
    expect(nombreCorto({ nombre: 'María', apellido: 'González' })).toBe('María G.');
    expect(nombreCorto(undefined)).toBe('Pasajero');
    expect(formatearMinutos(14.4)).toBe('14 min');
    expect(formatearMinutos(80)).toBe('1 h 20 min');
  });

  it('vehículo con la marca que manda el backend (BK-13) y sin ella', () => {
    expect(descripcionVehiculo({ marca: { nombre: 'Chevrolet' }, modelo: 'Onix', color: 'Gris' })).toBe('Chevrolet Onix · Gris');
    expect(descripcionVehiculo({ marca: null, modelo: 'Onix', color: 'Gris' })).toBe('Onix · Gris');
    expect(descripcionVehiculo({ modelo: null, color: null })).toBe('Vehículo');
    expect(descripcionVehiculo(null)).toBe('Vehículo');
  });

  it('llegada estimada = inicio + duración estimada', () => {
    expect(llegadaEstimada({ iniciado_en: '2026-11-16T14:00:00Z', duracion_estimada_min: 15 })?.toISOString()).toBe('2026-11-16T14:15:00.000Z');
    expect(llegadaEstimada({ iniciado_en: null, duracion_estimada_min: 15 })).toBeNull();
  });
});

describe('pantallas del chofer', () => {
  it('oferta vencida: no se puede aceptar y se puede cerrar', async () => {
    backendFalso([]);
    const alResolver = jest.fn();
    const oferta = { ...viaje({ cliente: { persona_id: 10, persona: { id: 10, nombre: 'María', apellido: 'González' } } }), asignacion: { id: 5, expira_en: new Date(Date.now() - 1000).toISOString(), distancia_metros: 1200 } } as OfertaViaje;
    await renderConProveedores(<TarjetaOferta oferta={oferta} alResolver={alResolver} />);
    expect(screen.getByText('Solicitud vencida')).toBeOnTheScreen();
    expect(screen.getByText('María G.')).toBeOnTheScreen();
    expect(screen.getByText('ORIGEN (A 1,2 KM)')).toBeOnTheScreen();
    expect(screen.getByTestId('aceptar-oferta')).toBeDisabled();
    await fireEvent.press(screen.getByText('Cerrar'));
    expect(alResolver).toHaveBeenCalled();
  });

  it('perfil: vehículo, estado de servicio y resumen del día', async () => {
    const finalizadoHoy = viaje({ estado: 'finalizado', finalizado_en: new Date().toISOString(), costo_final: '2500.00' });
    backendFalso([{ metodo: 'GET', ruta: /\/viajes\?/, status: 200, cuerpo: { data: [finalizadoHoy], total: 1, current_page: 1, last_page: 1, per_page: 100 } }]);
    await esperarConsultas(await renderConProveedores(<PerfilConductor />));
    expect(screen.getByText('AB123CD')).toBeOnTheScreen();
    expect(screen.getByText('Onix')).toBeOnTheScreen();
    expect(screen.getByText('En servicio · Aceptando viajes')).toBeOnTheScreen();
    expect(screen.getByLabelText('Facturado: $ 2.500')).toBeOnTheScreen();
    expect(screen.getByText(/1 viajes/)).toBeOnTheScreen();
  });

  it('cobro: total, km y minutos; con QR pide el número de operación', async () => {
    backendFalso([{ metodo: 'GET', ruta: /configuracion$/, status: 200, cuerpo: { data: { habilitado: false } } }]);
    const finalizado = viaje({ estado: 'finalizado', costo_final: '2500.00', distancia_final_km: 5.2, duracion_final_min: 18 });
    await esperarConsultas(await renderConProveedores(<CobroConductor viaje={finalizado} alActualizar={jest.fn()} />));
    expect(screen.getByTestId('total-a-cobrar')).toHaveTextContent('$ 2.500,00');
    expect(screen.getByText('5,2 km')).toBeOnTheScreen();
    expect(screen.getByText('18 min')).toBeOnTheScreen();
    expect(screen.queryByText('Número de operación')).toBeNull();
    await fireEvent.press(screen.getByLabelText('QR'));
    expect(screen.getByText('Número de operación')).toBeOnTheScreen();
    expect(screen.getByText('Confirmar cobro')).toBeOnTheScreen();
  });
});
