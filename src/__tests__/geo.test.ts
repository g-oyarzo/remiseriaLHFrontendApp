import * as Location from 'expo-location';

import { direccionParaApi } from '@/features/trips/tripDraft';
import { buscarDireccion, direccionEscrita, lugarDesdeCoordenada, reiniciarCentroDeRegion, variantesDeConsulta } from '@/services/location/geo';

const reverso = Location.reverseGeocodeAsync as unknown as jest.Mock;
const punto = { lat: -34.9057, lng: -57.9542 };

describe('geocodificación inversa', () => {
  it('usa calle y número cuando el sistema los separa', async () => {
    reverso.mockResolvedValueOnce([{ street: 'Calle 7', streetNumber: '1234', city: 'La Plata' }]);
    const lugar = await lugarDesdeCoordenada(punto);
    expect(lugar).toMatchObject({ calle: 'Calle 7', numero: '1234', localidad: 'La Plata', etiqueta: 'Calle 7 1234, La Plata' });
  });

  it('sin `street`, toma la calle de `name` para que el viaje no quede sin dirección', async () => {
    reverso.mockResolvedValueOnce([{ street: null, streetNumber: null, name: 'Calle 42 401-449, B1902AGQ', city: 'La Plata' }]);
    const lugar = await lugarDesdeCoordenada(punto);
    expect(lugar).toMatchObject({ calle: 'Calle 42 401-449', numero: null, localidad: 'La Plata', etiqueta: 'Calle 42 401-449, La Plata' });
    expect(direccionParaApi('destino', lugar)).toEqual({ destino_calle: 'Calle 42 401-449', destino_numero: null, destino_localidad: 'La Plata' });
  });

  it('sin datos de dirección muestra las coordenadas', async () => {
    reverso.mockResolvedValueOnce([]);
    const lugar = await lugarDesdeCoordenada(punto);
    expect(lugar).toMatchObject({ calle: null, numero: null, etiqueta: '-34.90570, -57.95420' });
  });
});

describe('calles numeradas de La Plata (P-19 b)', () => {
  const directo = Location.geocodeAsync as unknown as jest.Mock;

  it.each([
    ['12 1000', ['Calle 12 1000', 'Calle 12 N° 1000', '12 1000']],
    ['calle 12 n° 1000', ['Calle 12 1000', 'Calle 12 N° 1000', '12 1000']],
    ['12 n 1000', ['Calle 12 1000', 'Calle 12 N° 1000', '12 1000']],
    ['Calle 7 nro. 1234', ['Calle 7 1234', 'Calle 7 N° 1234', '7 1234']],
    ['12 bis 345', ['Calle 12 bis 345', 'Calle 12 bis N° 345', '12 bis 345']],
    ['7 y 50', ['Calle 7 y Calle 50', '7 y 50']],
    ['calle 7 esquina 50', ['Calle 7 y Calle 50', '7 y 50']],
    ['Terminal de Ómnibus La Plata', ['Terminal de Ómnibus La Plata']],
  ])('"%s" se busca como %j', (texto, esperado) => {
    expect(variantesDeConsulta(texto)).toEqual(esperado);
  });

  // En las pruebas la región es "Argentina" (valor por defecto de env).
  // Lo que devolvió el emulador al buscar solo "La Plata, Buenos Aires, Argentina".
  const CENTRO = { latitude: -34.9204948, longitude: -57.9535657 };
  function responder(porConsulta: Record<string, { latitude: number; longitude: number }[]>) {
    directo.mockImplementation(async (consulta: string) => porConsulta[consulta] ?? []);
  }

  beforeEach(() => {
    directo.mockReset();
    reiniciarCentroDeRegion();
  });
  afterAll(() => {
    directo.mockReset();
    directo.mockResolvedValue([{ latitude: -34.91, longitude: -57.94 }]);
  });

  it('prueba variantes hasta encontrar un resultado dentro de la zona de servicio', async () => {
    responder({
      Argentina: [CENTRO],
      'Calle 12 1000, Argentina': [{ latitude: -31.4, longitude: -64.18 }], // Córdoba: fuera de zona
      'Calle 12 N° 1000, Argentina': [{ latitude: -34.925, longitude: -57.95 }], // La Plata
    });
    const lugares = await buscarDireccion('12 1000');
    const consultas = directo.mock.calls.map((c) => c[0]);
    expect(consultas).toEqual(['Argentina', 'Calle 12 1000, Argentina', 'Calle 12 N° 1000, Argentina']);
    expect(lugares).toHaveLength(1);
    expect(lugares[0].coordenada).toEqual({ lat: -34.925, lng: -57.95 });
  });

  it('si ninguna variante cae en la zona, devuelve lo de la primera', async () => {
    responder({ Argentina: [CENTRO], 'Calle 7 y Calle 50, Argentina': [{ latitude: -31.4, longitude: -64.18 }], '7 y 50, Argentina': [{ latitude: -31.4, longitude: -64.18 }] });
    const lugares = await buscarDireccion('7 y 50');
    expect(lugares[0].coordenada).toEqual({ lat: -31.4, lng: -64.18 });
  });

  it('descarta el centro de la ciudad (el sistema no entendió la altura) en lugar de ofrecerlo como destino', async () => {
    // Visto en el emulador: "12 1000" devolvía el centro de La Plata en todas las variantes.
    responder({
      Argentina: [CENTRO],
      'Calle 12 1000, Argentina': [CENTRO],
      'Calle 12 N° 1000, Argentina': [{ latitude: -34.92052, longitude: -57.95358 }], // a ~3 m del centro
      '12 1000, Argentina': [CENTRO],
    });
    expect(await buscarDireccion('12 1000')).toEqual([]);
  });

  it('una búsqueda que no es altura ni esquina no descarta el centro (por ejemplo, "Plaza Moreno")', async () => {
    responder({ 'Plaza Moreno, Argentina': [CENTRO] });
    const lugares = await buscarDireccion('Plaza Moreno');
    expect(lugares).toHaveLength(1);
    expect(directo.mock.calls.map((c) => c[0])).toEqual(['Plaza Moreno, Argentina']);
  });

  it.each([
    ['12 1000', { calle: 'Calle 12', numero: '1000' }],
    ['calle 7 nro. 1234', { calle: 'Calle 7', numero: '1234' }],
    ['7 y 50', { calle: 'Calle 7 y Calle 50', numero: null }],
    ['Plaza Moreno', null],
  ])('dirección escrita de "%s"', (texto, esperado) => {
    expect(direccionEscrita(texto)).toEqual(esperado);
  });

  it('muestra y guarda la altura escrita, no el nombre equivocado del geocodificador inverso', async () => {
    // Visto en el emulador: el punto de "Calle 12 1000" es correcto, pero el inverso lo llama "Diag. 684 1".
    responder({ Argentina: [CENTRO], 'Calle 12 1000, Argentina': [{ latitude: -34.92113, longitude: -57.95426 }] });
    reverso.mockResolvedValueOnce([{ street: 'Diag. 684', streetNumber: '1', city: 'La Plata' }]);
    const [lugar] = await buscarDireccion('12 1000');
    expect(lugar).toMatchObject({ calle: 'Calle 12', numero: '1000', localidad: 'La Plata', etiqueta: 'Calle 12 1000, La Plata' });
    expect(lugar.coordenada).toEqual({ lat: -34.92113, lng: -57.95426 });
    expect(direccionParaApi('destino', lugar)).toEqual({ destino_calle: 'Calle 12', destino_numero: '1000', destino_localidad: 'La Plata' });
  });

  it('el centro de la región se pide una sola vez', async () => {
    responder({ Argentina: [CENTRO], 'Calle 7 y Calle 50, Argentina': [{ latitude: -34.915, longitude: -57.95 }] });
    await buscarDireccion('7 y 50');
    await buscarDireccion('7 y 50');
    expect(directo.mock.calls.filter((c) => c[0] === 'Argentina')).toHaveLength(1);
  });
});
