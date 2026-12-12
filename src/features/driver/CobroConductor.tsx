import { useQuery } from '@tanstack/react-query';
import * as Clipboard from 'expo-clipboard';
import { useState, type ReactNode } from 'react';
import { Pressable, Share, StyleSheet, View } from 'react-native';

import { claves } from '@/app-config/queryClient';
import { CodigoQR } from '@/components/CodigoQR';
import { Aviso, Pantalla } from '@/components/layout';
import { Boton, CampoTexto, Icono, Separador, Tarjeta, Texto, type NombreIcono } from '@/components/ui';
import { useDescargaComprobante } from '@/features/receipts/comprobantes';
import { esMetodoDigital } from '@/features/trips/reglas';
import { esApiError, mensajeDeError } from '@/services/api/client';
import { conductor, pagos } from '@/services/api/endpoints';
import { colors, radius, spacing } from '@/theme/tokens';
import type { CobroMercadoPago, MetodoPago, Viaje } from '@/types/api';
import { ETIQUETA_ESTADO_PAGO, ETIQUETA_METODO_PAGO, formatearDistanciaKm, formatearHora, formatearMinutos, formatearMonto, importeDelViaje } from '@/utils/formato';

import { ICONO_METODO, RecorridoChofer } from './componentes';

const METODOS: { metodo: MetodoPago; texto: string }[] = [
  { metodo: 'efectivo', texto: 'Efectivo' },
  { metodo: 'qr', texto: 'QR' },
  { metodo: 'tarjetaDebito', texto: 'Débito' },
  { metodo: 'tarjetaCredito', texto: 'Crédito' },
];

/**
 * Cobro del viaje por el chofer (referencia: DiseñoChofer/cierre_de_pago_conductor;
 * `POST /conductor/viajes/{id}/pago`).
 *
 * - El monto enviado es siempre el importe final del backend: si no
 *   coincide al centavo, el backend responde 422 con `importe_esperado`.
 *   Por eso no se ofrece "Ajustar tarifa" del diseño, ni "Cta. Cte." (no
 *   existe ese medio en el backend).
 * - Efectivo queda confirmado; QR o tarjeta cobrados fuera de Mercado Pago
 *   requieren el número de operación y quedan pendientes hasta que la
 *   administración los concilia.
 * - Mercado Pago: se genera el enlace de Checkout Pro y se muestra como QR
 *   para que el pasajero lo escanee (o se comparte); la confirmación llega
 *   por `pago.actualizado`.
 */
export function CobroConductor({ viaje, alActualizar, alCerrar }: { viaje: Viaje; alActualizar: () => void; alCerrar?: () => void }) {
  const configuracion = useQuery({ queryKey: claves.configuracionMp, queryFn: pagos.configuracionMercadoPago, staleTime: 5 * 60_000 });
  const [metodo, setMetodo] = useState<MetodoPago>(viaje.metodo_pago ?? 'efectivo');
  const [referencia, setReferencia] = useState('');
  const [registrando, setRegistrando] = useState(false);
  const [cobro, setCobro] = useState<CobroMercadoPago | null>(null);
  const [generando, setGenerando] = useState(false);
  const [mensaje, setMensaje] = useState<{ texto: string; tono: 'error' | 'exito' | 'info' | 'alerta' } | null>(null);
  const comprobante = useDescargaComprobante();

  const importe = importeDelViaje(viaje);
  const estado = viaje.pago?.estado ?? null;
  const pagoManualPendiente = estado === 'pendiente' && viaje.pago?.proveedor !== 'mercadopago';
  const mpHabilitado = Boolean(configuracion.data?.habilitado);
  const puedeRegistrar = estado !== 'confirmado' && estado !== 'reintegrado' && !pagoManualPendiente;

  const registrar = async () => {
    if (!importe) return;
    if (metodo !== 'efectivo' && !/^[A-Za-z0-9._-]{4,100}$/.test(referencia.trim())) {
      setMensaje({ texto: 'Ingresá el número de operación (4 a 100 letras o números).', tono: 'error' });
      return;
    }
    setRegistrando(true);
    setMensaje(null);
    try {
      const pago = await conductor.registrarPago(viaje.id, {
        metodo_pago: metodo,
        monto: importe,
        ...(metodo !== 'efectivo' ? { referencia_externa: referencia.trim() } : {}),
      });
      setMensaje(
        pago.estado === 'confirmado'
          ? { texto: 'Cobro registrado.', tono: 'exito' }
          : { texto: 'Cobro registrado. Queda pendiente de verificación por la administración.', tono: 'info' },
      );
      alActualizar();
    } catch (e) {
      if (esApiError(e) && e.cuerpo.importe_esperado) {
        setMensaje({ texto: `El importe no coincide. Importe del viaje: ${formatearMonto(String(e.cuerpo.importe_esperado))}.`, tono: 'error' });
      } else {
        setMensaje({ texto: esApiError(e) ? (e.errorDe('referencia_externa') ?? mensajeDeError(e)) : mensajeDeError(e), tono: 'error' });
      }
      alActualizar();
    } finally {
      setRegistrando(false);
    }
  };

  const generarEnlace = async () => {
    setGenerando(true);
    setMensaje(null);
    try {
      setCobro(await pagos.cobroMercadoPago(viaje.id));
      alActualizar();
    } catch (e) {
      setMensaje({
        texto: esApiError(e) && e.status === 503 ? 'Mercado Pago no está disponible. Cobrá por otro medio.' : mensajeDeError(e),
        tono: esApiError(e) && e.status === 503 ? 'alerta' : 'error',
      });
    } finally {
      setGenerando(false);
    }
  };

  const distancia = viaje.distancia_final_km ?? viaje.distancia_estimada_km ?? null;
  const duracion = viaje.duracion_final_min ?? viaje.duracion_estimada_min ?? null;

  let cuerpo: ReactNode;
  if (estado === 'confirmado') {
    cuerpo = (
      <View style={{ gap: spacing.lg, alignItems: 'stretch' }}>
        <View style={estilos.exito}>
          <View style={estilos.circuloExito}>
            <Icono nombre="check" tamano={40} color={colors.white} />
          </View>
          <Texto variante="headlineSm" alineacion="center">
            ¡Cobro confirmado!
          </Texto>
          <Texto color={colors.onSurfaceVariant} alineacion="center">
            {`Cobrado: ${formatearMonto(viaje.pago?.monto ?? importe)} (${viaje.pago?.metodo_pago ? ETIQUETA_METODO_PAGO[viaje.pago.metodo_pago] : '—'}).`}
          </Texto>
        </View>
        <Boton titulo="Descargar comprobante" icono="receipt-long" variante="secundario" onPress={() => void comprobante.descargar(viaje.id)} cargando={comprobante.descargando} />
        {comprobante.error ? <Aviso icono="error-outline" tono="error" texto={comprobante.error} /> : null}
        {alCerrar ? <Boton titulo="Volver al tablero" onPress={alCerrar} /> : null}
      </View>
    );
  } else if (estado === 'reintegrado') {
    cuerpo = <Aviso icono="undo" tono="info" texto="El cobro fue reintegrado por Mercado Pago." />;
  } else {
    cuerpo = (
      <>
        {estado === 'pendiente' ? (
          <Aviso icono="hourglass-top" tono="alerta" texto={`${ETIQUETA_ESTADO_PAGO.pendiente}${viaje.pago?.proveedor === 'mercadopago' ? ' (esperando el pago del pasajero en Mercado Pago)' : ''}.`} />
        ) : null}
        {estado === 'rechazado' ? <Aviso icono="error-outline" tono="error" texto="El cobro registrado fue rechazado por la administración. Registralo de nuevo." /> : null}

        {puedeRegistrar ? (
          <View style={{ gap: spacing.md }}>
            <Texto variante="headlineSm">Método de pago</Texto>
            <View style={estilos.grilla} accessibilityRole="radiogroup">
              {METODOS.map(({ metodo: m, texto }) => (
                <OpcionMetodo key={m} texto={texto} icono={ICONO_METODO[m]} seleccionado={metodo === m} onPress={() => setMetodo(m)} />
              ))}
            </View>
            {metodo !== 'efectivo' ? (
              <CampoTexto
                etiqueta="Número de operación"
                icono="tag"
                value={referencia}
                onChangeText={setReferencia}
                autoCapitalize="none"
                maxLength={100}
                placeholder="Lo encontrás en el comprobante del posnet o del QR"
              />
            ) : null}
          </View>
        ) : null}

        {esMetodoDigital(viaje.metodo_pago) && mpHabilitado && !pagoManualPendiente ? (
          <Tarjeta>
            <View style={{ flexDirection: 'row', alignItems: 'center', gap: spacing.sm }}>
              <Icono nombre="qr-code-2" color={colors.primaryContainer} />
              <Texto variante="labelMd" estilo={{ flex: 1, fontSize: 16 }}>
                Cobro con Mercado Pago
              </Texto>
            </View>
            <Texto variante="labelSm" color={colors.onSurfaceVariant}>
              Generá un código para que el pasajero pague desde su teléfono.
            </Texto>
            <Boton titulo={cobro ? 'Actualizar enlace' : 'Cobrar con Mercado Pago'} icono="qr-code" variante="secundario" onPress={() => void generarEnlace()} cargando={generando} />
            {cobro ? (
              <View style={{ gap: spacing.sm }}>
                <CodigoQR valor={cobro.enlace_pago} etiqueta={`Código QR para pagar ${formatearMonto(cobro.monto)} con Mercado Pago`} testID="qr-cobro" />
                <Texto variante="labelSm" color={colors.onSurfaceVariant} alineacion="center">
                  El pasajero escanea el código con la cámara o con la app de Mercado Pago. También podés compartirle el enlace.
                  {cobro.vigente_hasta ? ` Vence a las ${formatearHora(cobro.vigente_hasta)}; después, generá uno nuevo.` : ' Si vence, generá uno nuevo.'}
                </Texto>
                <View style={{ flexDirection: 'row', gap: spacing.sm }}>
                  <Boton titulo="Compartir" icono="share" variante="neutro" compacto estilo={{ flex: 1 }} onPress={() => void Share.share({ message: `Pagá tu viaje de Remisería LH: ${cobro.enlace_pago}` })} />
                  <Boton titulo="Copiar" icono="content-copy" variante="neutro" compacto estilo={{ flex: 1 }} onPress={() => void Clipboard.setStringAsync(cobro.enlace_pago)} />
                </View>
              </View>
            ) : null}
          </Tarjeta>
        ) : null}
      </>
    );
  }

  return (
    <Pantalla
      encabezado={
        <View style={estilos.cabecera}>
          {alCerrar ? (
            <Pressable accessibilityRole="button" accessibilityLabel="Cerrar" onPress={alCerrar} hitSlop={8} style={estilos.botonCerrar}>
              <Icono nombre="close" color={colors.onSurfaceVariant} />
            </Pressable>
          ) : (
            <View style={estilos.botonCerrar} />
          )}
          <Texto variante="headlineSm" alineacion="center" estilo={{ flex: 1 }} accessibilityRole="header">
            Cobro de viaje
          </Texto>
          <View style={estilos.botonCerrar} />
        </View>
      }
      pie={
        puedeRegistrar ? (
          <Boton
            titulo={metodo === 'efectivo' ? `Cobré ${formatearMonto(importe)} en efectivo` : 'Confirmar cobro'}
            icono="check-circle-outline"
            variante="exito"
            onPress={() => void registrar()}
            cargando={registrando}
            estilo={{ minHeight: 56 }}
            testID="registrar-cobro"
          />
        ) : undefined
      }>
      <Tarjeta>
        <RecorridoChofer viaje={viaje} etiquetaOrigen="Origen" etiquetaDestino="Destino" />
        <Separador />
        <View style={estilos.filaEntre}>
          <View style={estilos.filaIcono}>
            <Icono nombre="route" color={colors.onSurfaceVariant} />
            <Texto>{formatearDistanciaKm(distancia)}</Texto>
          </View>
          <View style={estilos.filaIcono}>
            <Icono nombre="schedule" color={colors.onSurfaceVariant} />
            <Texto>{formatearMinutos(duracion)}</Texto>
          </View>
        </View>
      </Tarjeta>

      <View style={estilos.total}>
        <Texto variante="labelMd" color={colors.onSurfaceVariant} estilo={{ letterSpacing: 3 }}>
          TOTAL A COBRAR
        </Texto>
        <View style={{ flexDirection: 'row', alignItems: 'baseline', gap: spacing.sm }}>
          <Texto variante="displayLg" color={colors.primary} estilo={{ fontSize: 40, lineHeight: 48 }} testID="total-a-cobrar">
            {formatearMonto(importe)}
          </Texto>
          <Texto variante="bodyLg" color={colors.onSurfaceVariant}>
            ARS
          </Texto>
        </View>
      </View>

      {cuerpo}

      {mensaje ? <Aviso icono={mensaje.tono === 'exito' ? 'check-circle' : 'info'} tono={mensaje.tono} texto={mensaje.texto} /> : null}
    </Pantalla>
  );
}

function OpcionMetodo({ texto, icono, seleccionado, onPress }: { texto: string; icono: NombreIcono; seleccionado: boolean; onPress: () => void }) {
  const color = seleccionado ? colors.onPrimary : colors.onSurface;
  return (
    <Pressable
      accessibilityRole="radio"
      accessibilityState={{ selected: seleccionado }}
      accessibilityLabel={texto}
      onPress={onPress}
      style={({ pressed }) => [estilos.opcion, seleccionado && estilos.opcionActiva, pressed && { opacity: 0.85 }]}>
      <Icono nombre={icono} color={color} />
      <Texto variante="labelMd" color={color} estilo={{ fontSize: 16 }}>
        {texto}
      </Texto>
    </Pressable>
  );
}

const estilos = StyleSheet.create({
  cabecera: {
    minHeight: 56,
    flexDirection: 'row',
    alignItems: 'center',
    paddingHorizontal: spacing.sm,
    borderBottomWidth: 1,
    borderBottomColor: colors.divider,
    backgroundColor: colors.surface,
  },
  botonCerrar: { width: 48, height: 48, alignItems: 'center', justifyContent: 'center' },
  filaEntre: { flexDirection: 'row', alignItems: 'center', justifyContent: 'space-between' },
  filaIcono: { flexDirection: 'row', alignItems: 'center', gap: spacing.sm },
  total: {
    alignItems: 'center',
    gap: spacing.sm,
    paddingVertical: spacing.xl,
    borderRadius: radius.xl,
    backgroundColor: colors.surfaceContainerLow,
  },
  grilla: { flexDirection: 'row', flexWrap: 'wrap', gap: spacing.md },
  opcion: {
    flexBasis: '47%',
    flexGrow: 1,
    minHeight: 56,
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'center',
    gap: spacing.sm,
    borderRadius: radius.md,
    borderWidth: 1,
    borderColor: colors.outlineVariant,
    backgroundColor: colors.surfaceContainer,
  },
  opcionActiva: { backgroundColor: colors.primaryContainer, borderColor: colors.primaryContainer },
  exito: { alignItems: 'center', gap: spacing.sm, paddingVertical: spacing.lg },
  circuloExito: {
    width: 72,
    height: 72,
    borderRadius: 36,
    backgroundColor: colors.success,
    alignItems: 'center',
    justifyContent: 'center',
  },
});
