import { useQuery } from '@tanstack/react-query';
import * as WebBrowser from 'expo-web-browser';
import { useState } from 'react';
import { Modal, Pressable, View } from 'react-native';
import { SafeAreaView } from 'react-native-safe-area-context';

import { claves } from '@/app-config/queryClient';
import { Aviso, Encabezado } from '@/components/layout';
import { Boton, Chip, Icono, Texto } from '@/components/ui';
import { esMetodoDigital } from '@/features/trips/reglas';
import { esApiError, mensajeDeError } from '@/services/api/client';
import { pagos } from '@/services/api/endpoints';
import { colors, spacing } from '@/theme/tokens';
import type { MedioPagoGuardado, Viaje } from '@/types/api';
import { ETIQUETA_ESTADO_PAGO, formatearMonto, importeDelViaje } from '@/utils/formato';

import { CamposSegurosMercadoPago } from './CamposSegurosMercadoPago';
import { etiquetaTarjeta, motivoRechazo } from './mercadoPago';

/**
 * Cobro de un viaje finalizado desde la app del pasajero.
 *
 * - Efectivo: lo registra el conductor; acá solo se informa el estado.
 * - QR/tarjetas: Checkout Pro (`POST /viajes/{id}/pago/mercadopago`) o una
 *   tarjeta guardada con CVV (`POST /cliente/viajes/{id}/pago/tarjeta`).
 * Nunca se muestra "pagado" sin `estado: confirmado` del backend, que llega
 * por `pago.actualizado` (el padre vuelve a pedir el viaje).
 */
export function PagoViajeCliente({ viaje, alActualizar }: { viaje: Viaje; alActualizar: () => void }) {
  const configuracion = useQuery({ queryKey: claves.configuracionMp, queryFn: pagos.configuracionMercadoPago, staleTime: 5 * 60_000 });
  const tarjetasHabilitadas = Boolean(configuracion.data?.tarjetas_guardadas && configuracion.data.public_key);
  const medios = useQuery({ queryKey: claves.mediosPago, queryFn: pagos.mediosGuardados, enabled: tarjetasHabilitadas });

  const [abriendoEnlace, setAbriendoEnlace] = useState(false);
  const [mensaje, setMensaje] = useState<{ texto: string; tono: 'error' | 'alerta' | 'exito' | 'info' } | null>(null);
  const [tarjetaCvv, setTarjetaCvv] = useState<MedioPagoGuardado | null>(null);
  const [cobrando, setCobrando] = useState(false);

  const pago = viaje.pago;
  const importe = importeDelViaje(viaje);
  const estado = pago?.estado ?? null;

  if (estado === 'confirmado' || estado === 'reintegrado') {
    return (
      <Aviso
        icono={estado === 'confirmado' ? 'check-circle' : 'undo'}
        tono={estado === 'confirmado' ? 'exito' : 'info'}
        texto={estado === 'confirmado' ? `Pago confirmado: ${formatearMonto(pago?.monto ?? importe)}.` : 'El cobro fue reintegrado por Mercado Pago.'}
      />
    );
  }

  const pagarConEnlace = async () => {
    setAbriendoEnlace(true);
    setMensaje(null);
    try {
      const cobro = await pagos.cobroMercadoPago(viaje.id);
      await WebBrowser.openBrowserAsync(cobro.enlace_pago, { showTitle: true, enableBarCollapsing: true });
      setMensaje({ texto: 'Si completaste el pago, la confirmación llega en unos segundos.', tono: 'info' });
      alActualizar();
    } catch (e) {
      if (esApiError(e) && e.status === 503) {
        setMensaje({ texto: 'Mercado Pago no está disponible ahora. Podés pagarle al conductor por otro medio.', tono: 'alerta' });
      } else {
        setMensaje({ texto: mensajeDeError(e), tono: 'error' });
        if (esApiError(e) && e.status === 409) alActualizar();
      }
    } finally {
      setAbriendoEnlace(false);
    }
  };

  const pagarConTarjeta = async (medio: MedioPagoGuardado, token: string) => {
    setCobrando(true);
    setMensaje(null);
    try {
      const resultado = await pagos.pagarConTarjeta(viaje.id, medio.id, token);
      setTarjetaCvv(null);
      if (resultado.estado === 'confirmado') {
        setMensaje({ texto: 'Pago aprobado.', tono: 'exito' });
      } else if (resultado.mp_status === 'rejected') {
        setMensaje({ texto: `Mercado Pago rechazó el pago: ${motivoRechazo(resultado.mp_status_detail)} Probá con otra tarjeta, el enlace de pago o efectivo.`, tono: 'error' });
      } else {
        setMensaje({ texto: 'El pago está en proceso. Te avisamos cuando se confirme.', tono: 'info' });
      }
      alActualizar();
    } catch (e) {
      if (esApiError(e) && e.status === 422) {
        setMensaje({ texto: 'Mercado Pago no aceptó el código de seguridad. Ingresalo de nuevo.', tono: 'error' });
      } else if (esApiError(e) && e.status === 503) {
        setTarjetaCvv(null);
        setMensaje({ texto: 'Mercado Pago no respondió. Antes de reintentar verificamos si el cobro se hizo.', tono: 'alerta' });
        alActualizar();
      } else {
        setTarjetaCvv(null);
        setMensaje({ texto: mensajeDeError(e), tono: 'error' });
        if (esApiError(e) && e.status === 409) alActualizar();
      }
    } finally {
      setCobrando(false);
    }
  };

  const digital = esMetodoDigital(viaje.metodo_pago);
  const mpHabilitado = Boolean(configuracion.data?.habilitado);
  const tarjetas = medios.data ?? [];

  return (
    <View style={{ gap: spacing.md }}>
      {estado === 'pendiente' ? (
        <Aviso icono="hourglass-top" tono="alerta" texto={`${ETIQUETA_ESTADO_PAGO.pendiente}. Te avisamos apenas se confirme.`} />
      ) : null}
      {estado === 'rechazado' ? <Aviso icono="error-outline" tono="error" texto="El pago registrado fue rechazado. Volvé a pagar." /> : null}

      {!digital ? (
        <Aviso icono="payments" tono="info" texto={`Pagale ${formatearMonto(importe)} en efectivo al conductor. Él registra el cobro.`} />
      ) : null}

      {digital && mpHabilitado ? (
        <View style={{ gap: spacing.sm }}>
          <Boton titulo="Pagar con Mercado Pago" icono="open-in-new" onPress={pagarConEnlace} cargando={abriendoEnlace} testID="pagar-mercadopago" />
          {tarjetasHabilitadas && tarjetas.length ? (
            <>
              <Texto variante="labelMd">O con una tarjeta guardada</Texto>
              <View style={{ flexDirection: 'row', flexWrap: 'wrap', gap: spacing.sm }}>
                {tarjetas.map((t) => (
                  <Chip key={t.id} texto={etiquetaTarjeta(t)} icono="credit-card" onPress={() => setTarjetaCvv(t)} />
                ))}
              </View>
            </>
          ) : null}
        </View>
      ) : null}
      {digital && configuracion.isSuccess && !mpHabilitado ? (
        <Aviso icono="info" tono="info" texto="Los pagos con Mercado Pago no están disponibles. Coordiná el pago con el conductor." />
      ) : null}

      {mensaje ? <Aviso icono={mensaje.tono === 'exito' ? 'check-circle' : 'info'} tono={mensaje.tono} texto={mensaje.texto} /> : null}

      <Modal visible={tarjetaCvv !== null} animationType="slide" onRequestClose={() => !cobrando && setTarjetaCvv(null)}>
        <SafeAreaView style={{ flex: 1, backgroundColor: colors.surface }}>
          <Encabezado titulo="Pagar con tarjeta" subtitulo={tarjetaCvv ? etiquetaTarjeta(tarjetaCvv) : undefined} alVolver={() => !cobrando && setTarjetaCvv(null)} />
          <View style={{ padding: spacing.margin, gap: spacing.sm }}>
            <Texto>
              Vas a pagar <Texto variante="labelMd">{formatearMonto(importe)}</Texto>. Mercado Pago pide el código de seguridad en cada pago.
            </Texto>
            {cobrando ? <Aviso icono="hourglass-top" tono="info" texto="Procesando el pago… No cierres la app." /> : null}
          </View>
          {tarjetaCvv && configuracion.data?.public_key ? (
            <CamposSegurosMercadoPago
              publicKey={configuracion.data.public_key}
              modo="cvv"
              cardId={tarjetaCvv.card_id}
              textoBoton={`Pagar ${formatearMonto(importe)}`}
              alResultado={(r) => {
                if (r.tipo === 'token') void pagarConTarjeta(tarjetaCvv, r.token);
                else setMensaje({ texto: r.mensaje, tono: 'error' });
              }}
            />
          ) : null}
          <Pressable accessibilityRole="button" onPress={() => !cobrando && setTarjetaCvv(null)} style={{ padding: spacing.lg, alignItems: 'center' }}>
            <View style={{ flexDirection: 'row', gap: spacing.xs, alignItems: 'center' }}>
              <Icono nombre="close" color={colors.primary} tamano={18} />
              <Texto variante="labelMd" color={colors.primary}>
                Cancelar
              </Texto>
            </View>
          </Pressable>
        </SafeAreaView>
      </Modal>
    </View>
  );
}
