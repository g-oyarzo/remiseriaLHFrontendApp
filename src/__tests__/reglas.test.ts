import {
  chatHabilitado,
  clientePuedeCancelar,
  esPosicionMasNueva,
  fechaReservaSugerida,
  segundosRestantes,
  validarFechaReserva,
} from '@/features/trips/reglas';
import { direccionDestino, direccionOrigen, formatearMonto, importeDelViaje, lineasDireccion } from '@/utils/formato';

const ahora = new Date('2026-11-15T12:00:00-03:00');
const minutos = (m: number) => new Date(ahora.getTime() + m * 60_000);

describe('reservas (anticipación mínima de 60 minutos y máxima de 30 días)', () => {
  it('rechaza una reserva con menos de 60 minutos', () => {
    expect(validarFechaReserva(minutos(59), ahora).valido).toBe(false);
    expect(validarFechaReserva(minutos(60), ahora).valido).toBe(false); // margen de red de 2 min
  });
  it('acepta una reserva con anticipación suficiente', () => {
    expect(validarFechaReserva(minutos(63), ahora)).toEqual({ valido: true });
    expect(validarFechaReserva(minutos(29 * 24 * 60), ahora)).toEqual({ valido: true });
  });
  it('rechaza una reserva a más de 30 días', () => {
    const r = validarFechaReserva(minutos(30 * 24 * 60 + 1), ahora);
    expect(r.valido).toBe(false);
  });
  it('sugiere una fecha válida', () => {
    expect(validarFechaReserva(fechaReservaSugerida(ahora), ahora).valido).toBe(true);
  });
});

describe('reglas de estado del viaje', () => {
  it('el pasajero no puede cancelar un viaje en curso ni terminado', () => {
    expect(clientePuedeCancelar({ estado: 'solicitado' })).toBe(true);
    expect(clientePuedeCancelar({ estado: 'reservado' })).toBe(true);
    expect(clientePuedeCancelar({ estado: 'aceptado' })).toBe(true);
    expect(clientePuedeCancelar({ estado: 'en_curso' })).toBe(false);
    expect(clientePuedeCancelar({ estado: 'finalizado' })).toBe(false);
  });
  it('el chat solo con conductor y viaje aceptado o en curso', () => {
    expect(chatHabilitado({ estado: 'aceptado', conductor_id: 3 })).toBe(true);
    expect(chatHabilitado({ estado: 'en_curso', conductor_id: 3 })).toBe(true);
    expect(chatHabilitado({ estado: 'solicitado', conductor_id: null })).toBe(false);
    expect(chatHabilitado({ estado: 'finalizado', conductor_id: 3 })).toBe(false);
  });
  it('cuenta los segundos hasta el vencimiento de una oferta', () => {
    const base = Date.parse('2026-11-15T12:00:00Z');
    expect(segundosRestantes('2026-11-15T12:00:30Z', base)).toBe(30);
    expect(segundosRestantes('2026-11-15T11:59:00Z', base)).toBe(0);
    expect(segundosRestantes(null, base)).toBe(0);
  });
  it('descarta posiciones GPS más viejas que la última mostrada', () => {
    expect(esPosicionMasNueva('2026-11-15T13:20:05.123-03:00', null)).toBe(true);
    expect(esPosicionMasNueva('2026-11-15T13:20:05.123-03:00', '2026-11-15T13:20:05.100-03:00')).toBe(true);
    expect(esPosicionMasNueva('2026-11-15T13:20:04.000-03:00', '2026-11-15T13:20:05.100-03:00')).toBe(false);
  });
});

describe('formatos', () => {
  it('formatea montos en pesos sin recalcularlos', () => {
    expect(formatearMonto('2500.00')).toBe('$ 2.500,00');
    expect(formatearMonto('1234567.5')).toBe('$ 1.234.567,50');
    expect(formatearMonto(null)).toBe('—');
  });
  it('usa el costo final y si no existe el cotizado', () => {
    expect(importeDelViaje({ costo_final: '3000.00', costo: '2800.00' })).toBe('3000.00');
    expect(importeDelViaje({ costo_final: null, costo: '2800.00' })).toBe('2800.00');
  });
  it('arma la dirección o, sin calle, un texto legible en vez de coordenadas', () => {
    expect(direccionOrigen({ origen_calle: 'Calle 7', origen_numero: '1234', origen_localidad: 'La Plata', origen: null })).toBe(
      'Calle 7 1234, La Plata',
    );
    expect(direccionOrigen({ origen_calle: null, origen_numero: null, origen_localidad: null, origen: { lat: -34.9, lng: -57.9 } })).toBe(
      'Ubicación por GPS',
    );
    expect(
      direccionDestino({ destino_calle: null, destino_numero: null, destino_localidad: null, destino: { lat: -34.9, lng: -57.9 } }),
    ).toBe('Punto elegido en el mapa');
    const viaje = {
      origen_calle: null,
      origen_numero: null,
      origen_localidad: 'La Plata',
      origen: { lat: -34.9, lng: -57.9 },
      destino_calle: 'Calle 50',
      destino_numero: null,
      destino_localidad: null,
      destino: null,
    };
    expect(lineasDireccion(viaje, 'origen')).toEqual({ principal: 'Ubicación por GPS', secundaria: 'La Plata' });
    expect(lineasDireccion(viaje, 'destino')).toEqual({ principal: 'Calle 50', secundaria: null });
  });
});
