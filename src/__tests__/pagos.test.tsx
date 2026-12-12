import { act, fireEvent, screen, waitFor } from '@testing-library/react-native';
import { File } from 'expo-file-system';
import * as Sharing from 'expo-sharing';
import * as WebBrowser from 'expo-web-browser';

import { motivoRechazo, tipoDeTarjeta } from '@/features/payments/mercadoPago';
import { PagoViajeCliente } from '@/features/payments/PagoViajeCliente';
import { descargarComprobante, useDescargaComprobante } from '@/features/receipts/comprobantes';
import { backendFalso, esperarConsultas, renderConProveedores, viajeBase } from '@/test-utils';
import type { Viaje } from '@/types/api';

const CONFIG_MP = { data: { habilitado: true, public_key: 'TEST-public-key', tarjetas_guardadas: true, pagos_automaticos: false, consentimiento_version: '2026-11' } };
const TARJETA = { id: 9, card_id: '123456789', marca: 'visa', tipo: 'credit_card', ultimos_cuatro: '4242', vencimiento_mes: 11, vencimiento_anio: 2030, emisor: null, predeterminado: true, cobro_automatico: false, vinculado_en: null };
const TOKEN = 'abcdef0123456789abcdef0123456789';

function viaje(extra: Record<string, unknown> = {}) {
  return viajeBase({ estado: 'finalizado', conductor_id: 20, metodo_pago: 'tarjetaCredito', costo_final: '2500.00', pago: null, ...extra }) as unknown as Viaje;
}

beforeEach(() => jest.clearAllMocks());

describe('pago del pasajero', () => {
  it('nunca muestra "pagado" sin confirmación del backend; con confirmado sí', async () => {
    backendFalso([{ metodo: 'GET', ruta: /configuracion$/, status: 200, cuerpo: CONFIG_MP }, { metodo: 'GET', ruta: /medios-pago$/, status: 200, cuerpo: { data: [] } }]);
    await esperarConsultas(await renderConProveedores(<PagoViajeCliente viaje={viaje({ pago: { estado: 'pendiente', proveedor: 'mercadopago' } })} alActualizar={jest.fn()} />));
    expect(screen.getByText(/Pendiente de verificación/)).toBeOnTheScreen();
    expect(screen.queryByText(/Pago confirmado/)).toBeNull();
  });

  it('pago confirmado y reintegrado', async () => {
    backendFalso([{ metodo: 'GET', ruta: /configuracion$/, status: 200, cuerpo: CONFIG_MP }]);
    const r = await renderConProveedores(<PagoViajeCliente viaje={viaje({ pago: { estado: 'confirmado', monto: '2500.00' } })} alActualizar={jest.fn()} />);
    await esperarConsultas(r);
    expect(screen.getByText('Pago confirmado: $ 2.500,00.')).toBeOnTheScreen();
    await r.unmount();
    await esperarConsultas(await renderConProveedores(<PagoViajeCliente viaje={viaje({ pago: { estado: 'reintegrado' } })} alActualizar={jest.fn()} />));
    expect(screen.getByText(/reintegrado/)).toBeOnTheScreen();
    expect(screen.queryByText(/Pago confirmado/)).toBeNull();
  });

  it('efectivo: indica pagarle al conductor', async () => {
    backendFalso([{ metodo: 'GET', ruta: /configuracion$/, status: 200, cuerpo: CONFIG_MP }]);
    await esperarConsultas(await renderConProveedores(<PagoViajeCliente viaje={viaje({ metodo_pago: 'efectivo' })} alActualizar={jest.fn()} />));
    expect(screen.getByText(/en efectivo al conductor/)).toBeOnTheScreen();
  });

  it('Checkout Pro: genera el enlace y lo abre', async () => {
    backendFalso([
      { metodo: 'GET', ruta: /configuracion$/, status: 200, cuerpo: CONFIG_MP },
      { metodo: 'GET', ruta: /medios-pago$/, status: 200, cuerpo: { data: [] } },
      { metodo: 'POST', ruta: /\/viajes\/77\/pago\/mercadopago$/, status: 201, cuerpo: { data: { pago_id: 1, viaje_id: 77, monto: '2500.00', moneda: 'ARS', estado: 'pendiente', enlace_pago: 'https://www.mercadopago.com.ar/checkout/v1/redirect?pref_id=x', vigente_hasta: null } } },
    ]);
    const alActualizar = jest.fn();
    await renderConProveedores(<PagoViajeCliente viaje={viaje()} alActualizar={alActualizar} />);
    await fireEvent.press(await screen.findByTestId('pagar-mercadopago'));
    await waitFor(() => expect(WebBrowser.openBrowserAsync).toHaveBeenCalledWith('https://www.mercadopago.com.ar/checkout/v1/redirect?pref_id=x', expect.anything()));
    expect(alActualizar).toHaveBeenCalled();
  });

  it('Mercado Pago no disponible (503): ofrece otro medio', async () => {
    backendFalso([
      { metodo: 'GET', ruta: /configuracion$/, status: 200, cuerpo: CONFIG_MP },
      { metodo: 'GET', ruta: /medios-pago$/, status: 200, cuerpo: { data: [] } },
      { metodo: 'POST', ruta: /pago\/mercadopago$/, status: 503, cuerpo: { message: 'No se pudo generar el cobro.' } },
    ]);
    await renderConProveedores(<PagoViajeCliente viaje={viaje()} alActualizar={jest.fn()} />);
    await fireEvent.press(await screen.findByTestId('pagar-mercadopago'));
    expect(await screen.findByText(/Mercado Pago no está disponible ahora/)).toBeOnTheScreen();
  });

  it('tarjeta guardada rechazada: muestra el motivo y ofrece alternativas', async () => {
    const { llamadas } = backendFalso([
      { metodo: 'GET', ruta: /configuracion$/, status: 200, cuerpo: CONFIG_MP },
      { metodo: 'GET', ruta: /medios-pago$/, status: 200, cuerpo: { data: [TARJETA] } },
      { metodo: 'POST', ruta: /\/cliente\/viajes\/77\/pago\/tarjeta$/, status: 200, cuerpo: { data: { id: 1, estado: 'pendiente', mp_status: 'rejected', mp_status_detail: 'cc_rejected_insufficient_amount' } } },
    ]);
    await renderConProveedores(<PagoViajeCliente viaje={viaje()} alActualizar={jest.fn()} />);
    await fireEvent.press(await screen.findByText('Visa •••• 4242'));
    // El WebView de Mercado Pago devuelve solo el token (sin datos de la tarjeta).
    await fireEvent(screen.getByTestId('mercadopago-webview'), 'message', { nativeEvent: { data: JSON.stringify({ tipo: 'token', token: TOKEN }) } });
    expect(await screen.findByText(/fondos insuficientes/)).toBeOnTheScreen();
    expect(llamadas.find((l) => l.url.endsWith('/pago/tarjeta'))?.cuerpo).toEqual({ medio_pago_id: 9, token: TOKEN });
  });

  it('tarjeta guardada aprobada', async () => {
    backendFalso([
      { metodo: 'GET', ruta: /configuracion$/, status: 200, cuerpo: CONFIG_MP },
      { metodo: 'GET', ruta: /medios-pago$/, status: 200, cuerpo: { data: [TARJETA] } },
      { metodo: 'POST', ruta: /pago\/tarjeta$/, status: 200, cuerpo: { data: { id: 1, estado: 'confirmado', mp_status: 'approved', mp_status_detail: 'accredited' } } },
    ]);
    const alActualizar = jest.fn();
    await renderConProveedores(<PagoViajeCliente viaje={viaje()} alActualizar={alActualizar} />);
    await fireEvent.press(await screen.findByText('Visa •••• 4242'));
    await fireEvent(screen.getByTestId('mercadopago-webview'), 'message', { nativeEvent: { data: JSON.stringify({ tipo: 'token', token: TOKEN }) } });
    expect(await screen.findByText('Pago aprobado.')).toBeOnTheScreen();
    expect(alActualizar).toHaveBeenCalled();
  });

  it('descarta tokens con formato inválido que vengan del WebView', async () => {
    const { llamadas } = backendFalso([
      { metodo: 'GET', ruta: /configuracion$/, status: 200, cuerpo: CONFIG_MP },
      { metodo: 'GET', ruta: /medios-pago$/, status: 200, cuerpo: { data: [TARJETA] } },
    ]);
    await renderConProveedores(<PagoViajeCliente viaje={viaje()} alActualizar={jest.fn()} />);
    await fireEvent.press(await screen.findByText('Visa •••• 4242'));
    await fireEvent(screen.getByTestId('mercadopago-webview'), 'message', { nativeEvent: { data: JSON.stringify({ tipo: 'token', token: '4111 1111 1111 1111' }) } });
    expect(llamadas.some((l) => l.url.endsWith('/pago/tarjeta'))).toBe(false);
  });

  it('utilidades de Mercado Pago', () => {
    expect(motivoRechazo('cc_rejected_bad_filled_security_code')).toBe('código de seguridad incorrecto.');
    expect(motivoRechazo('desconocido')).toBe('el banco rechazó el pago.');
    expect(tipoDeTarjeta('debit_card')).toBe('debit_card');
    expect(tipoDeTarjeta('account_money')).toBeNull();
  });
});

describe('comprobantes', () => {
  const descargar = File.downloadFileAsync as unknown as jest.Mock;

  it('descarga con el token y abre la hoja de compartir', async () => {
    descargar.mockResolvedValueOnce({ uri: 'file:///cache/comprobante-viaje-77.pdf' });
    let api!: ReturnType<typeof useDescargaComprobante>;
    function Prueba() {
      api = useDescargaComprobante();
      return null;
    }
    await renderConProveedores(<Prueba />);
    await act(() => api.descargar(77));
    expect(descargar.mock.calls[0][0]).toBe('https://api.test/api/v1/viajes/77/comprobante');
    expect(descargar.mock.calls[0][2].headers.Accept).toBe('application/json');
    expect(Sharing.shareAsync).toHaveBeenCalledWith('file:///cache/comprobante-viaje-77.pdf', expect.objectContaining({ mimeType: 'application/pdf' }));
  });

  it('pago no confirmado (409): mensaje claro', async () => {
    descargar.mockRejectedValueOnce(new Error('Unable to download file: 409'));
    await expect(descargarComprobante(77)).rejects.toMatchObject({ status: 409, message: 'El comprobante está disponible cuando el pago está confirmado.' });
  });

  it('viaje ajeno (403)', async () => {
    descargar.mockRejectedValueOnce(new Error('HTTP 403'));
    await expect(descargarComprobante(77)).rejects.toMatchObject({ status: 403 });
  });
});
