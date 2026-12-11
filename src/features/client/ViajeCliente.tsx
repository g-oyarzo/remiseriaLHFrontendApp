import { useQueryClient } from '@tanstack/react-query';
import { router, useLocalSearchParams } from 'expo-router';
import { useState } from 'react';
import { Pressable, ScrollView, StyleSheet, View } from 'react-native';

import { claves } from '@/app-config/queryClient';
import { useDialogo } from '@/components/dialogo';
import { Aviso, Cargando, Encabezado, Pantalla, VistaError } from '@/components/layout';
import { Boton, FilaDato, Icono, Insignia, Recorrido, Separador, Tarjeta, Texto } from '@/components/ui';
import { useCuenta } from '@/features/auth/session';
import { MapaViaje } from '@/features/maps/MapaViaje';
import { PagoViajeCliente } from '@/features/payments/PagoViajeCliente';
import { useDescargaComprobante } from '@/features/receipts/comprobantes';
import { InsigniaEstado, TarjetaConductor } from '@/features/trips/componentes';
import { chatHabilitado, clientePuedeCancelar, pagoConfirmado } from '@/features/trips/reglas';
import { useViajeEnVivo } from '@/features/trips/useViajeEnVivo';
import { esApiError, mensajeDeError } from '@/services/api/client';
import { viajes } from '@/services/api/endpoints';
import { colors, elevation, radius, spacing, typography } from '@/theme/tokens';
import type { Viaje } from '@/types/api';
import {
  direccionDestino,
  direccionOrigen,
  ETIQUETA_METODO_PAGO,
  formatearFechaHora,
  formatearMonto,
  importeDelViaje,
} from '@/utils/formato';

const TITULO: Record<Viaje['estado'], string> = {
  reservado: 'Reserva confirmada',
  solicitado: 'Buscando un conductor…',
  aceptado: 'El conductor está en camino',
  en_curso: 'Estás en viaje',
  finalizado: '¡Viaje finalizado!',
  cancelado: 'Viaje cancelado',
};

/** Seguimiento, cierre, pago y calificación de un viaje del pasajero. */
export function ViajeCliente() {
  const { id } = useLocalSearchParams<{ id: string }>();
  const viajeId = Number(id);
  const cuenta = useCuenta();
  const queryClient = useQueryClient();
  const { viaje, isLoading, error, refetch, posicionConductor, mensajesSinLeer, limpiarSinLeer, refrescar, isRefetching } =
    useViajeEnVivo(viajeId, cuenta.persona.id);
  const [cancelando, setCancelando] = useState(false);
  const [errorAccion, setErrorAccion] = useState<string | null>(null);
  const { confirmar } = useDialogo();

  if (isLoading) return <Pantalla encabezado={<Encabezado titulo="Tu viaje" />}><Cargando /></Pantalla>;
  if (error || !viaje) {
    return (
      <Pantalla encabezado={<Encabezado titulo="Tu viaje" />}>
        <VistaError error={error} alReintentar={() => refetch()} titulo={esApiError(error) && error.status === 403 ? 'Este viaje no es tuyo' : undefined} />
      </Pantalla>
    );
  }

  const cancelar = async () => {
    const esReserva = viaje.estado === 'reservado';
    const confirmado = await confirmar({
      titulo: esReserva ? 'Cancelar reserva' : 'Cancelar viaje',
      mensaje: esReserva ? '¿Querés cancelar esta reserva?' : '¿Querés cancelar el viaje?',
      icono: 'close',
      tono: 'peligro',
      textoConfirmar: 'Sí, cancelar',
      textoCancelar: 'No, volver',
    });
    if (!confirmado) return;
    setCancelando(true);
    setErrorAccion(null);
    try {
      const actualizado = await viajes.cancelar(viaje.id);
      queryClient.setQueryData(claves.viaje(viaje.id), (v: Viaje | undefined) => (v ? { ...v, ...actualizado } : actualizado));
      refrescar();
    } catch (e) {
      setErrorAccion(mensajeDeError(e));
      refrescar();
    } finally {
      setCancelando(false);
    }
  };

  const abrirChat = () => {
    limpiarSinLeer();
    router.push({ pathname: '/cliente/chat/[id]', params: { id: String(viaje.id) } });
  };

  const enMovimiento = viaje.estado === 'aceptado' || viaje.estado === 'en_curso';

  return (
    <Pantalla desplazable={false} encabezado={<Encabezado titulo="Remisería LH" alVolver={() => (router.canGoBack() ? router.back() : router.replace('/cliente'))} />}>
      {viaje.estado !== 'finalizado' ? (
        <MapaViaje
          origen={viaje.origen}
          destino={viaje.destino}
          conductor={enMovimiento ? posicionConductor : null}
          estilo={{ flex: 1, minHeight: 220 }}
        />
      ) : null}
      <ScrollView
        style={viaje.estado === 'finalizado' ? { flex: 1 } : estilos.hoja}
        contentContainerStyle={estilos.contenidoHoja}>
        {viaje.estado === 'finalizado' ? (
          <Finalizado viaje={viaje} alActualizar={refrescar} />
        ) : (
          <>
            <View style={{ alignItems: 'center', gap: spacing.sm }} accessibilityLiveRegion="polite">
              <Texto variante="headlineMdMobile" alineacion="center" accessibilityRole="header">
                {TITULO[viaje.estado]}
              </Texto>
              <InsigniaEstado estado={viaje.estado} />
            </View>

            {viaje.estado === 'solicitado' && viaje.busqueda_agotada_en ? (
              <Aviso icono="support-agent" tono="alerta" texto="No encontramos conductores disponibles por ahora. La central puede reasignar el viaje o podés cancelarlo." />
            ) : null}
            {viaje.estado === 'reservado' ? (
              <Aviso icono="event" tono="info" texto={`Pasamos a buscarte: ${formatearFechaHora(viaje.fecha_viaje)}. Te asignaremos un conductor antes de esa hora.`} />
            ) : null}
            {enMovimiento && !posicionConductor ? (
              <Texto variante="labelSm" color={colors.onSurfaceVariant} alineacion="center">
                La ubicación del conductor aparece cuando la comparte.
              </Texto>
            ) : null}

            {viaje.conductor && enMovimiento ? (
              <View style={estilos.cajaConductor}>
                <TarjetaConductor viaje={viaje} onChat={chatHabilitado(viaje) ? abrirChat : undefined} sinLeer={mensajesSinLeer} />
              </View>
            ) : null}

            <Recorrido origen={direccionOrigen(viaje)} destino={direccionDestino(viaje)} />
            <Separador />
            <FilaDato etiqueta="Precio cerrado" valor={formatearMonto(importeDelViaje(viaje))} fuerte />
            <FilaDato etiqueta="Medio de pago" valor={viaje.metodo_pago ? ETIQUETA_METODO_PAGO[viaje.metodo_pago] : '—'} />

            {errorAccion ? <Aviso icono="error-outline" tono="error" texto={errorAccion} /> : null}
            {clientePuedeCancelar(viaje) ? (
              <Boton titulo={viaje.estado === 'reservado' ? 'Cancelar reserva' : 'Cancelar viaje'} variante="secundario" onPress={() => void cancelar()} cargando={cancelando} />
            ) : null}
            {viaje.estado === 'en_curso' ? (
              <Texto variante="labelSm" color={colors.onSurfaceVariant} alineacion="center">
                Un viaje en curso solo puede cancelarlo la central.
              </Texto>
            ) : null}
            {viaje.estado === 'cancelado' ? <Boton titulo="Volver al inicio" onPress={() => router.replace('/cliente')} /> : null}
            {isRefetching ? (
              <Texto variante="labelSm" color={colors.onSurfaceVariant} alineacion="center">
                Actualizando…
              </Texto>
            ) : null}
          </>
        )}
      </ScrollView>
    </Pantalla>
  );
}

function Finalizado({ viaje, alActualizar }: { viaje: Viaje; alActualizar: () => void }) {
  const queryClient = useQueryClient();
  const [estrellas, setEstrellas] = useState(0);
  const [calificando, setCalificando] = useState(false);
  const [errorCalificacion, setErrorCalificacion] = useState<string | null>(null);
  const comprobante = useDescargaComprobante();

  const calificar = async () => {
    setCalificando(true);
    setErrorCalificacion(null);
    try {
      const actualizado = await viajes.calificar(viaje.id, estrellas);
      queryClient.setQueryData(claves.viaje(viaje.id), (v: Viaje | undefined) => (v ? { ...v, calificacion: actualizado.calificacion } : v));
    } catch (e) {
      setErrorCalificacion(mensajeDeError(e));
      alActualizar();
    } finally {
      setCalificando(false);
    }
  };

  return (
    <>
      <View style={{ alignItems: 'center', gap: spacing.md, paddingTop: spacing.lg }}>
        <View style={estilos.check}>
          <Icono nombre="check-circle-outline" tamano={64} color={colors.successSoft} />
        </View>
        <Texto estilo={typography.displayLg} alineacion="center" accessibilityRole="header">
          ¡Viaje finalizado!
        </Texto>
        <Texto color={colors.onSurfaceVariant}>Gracias por viajar con Remisería LH</Texto>
      </View>

      <Tarjeta>
        <FilaDato etiqueta="Costo final" valor={formatearMonto(importeDelViaje(viaje))} fuerte />
        <Separador />
        <FilaDato etiqueta="Método de pago" valor={<Insignia texto={viaje.metodo_pago ? ETIQUETA_METODO_PAGO[viaje.metodo_pago] : '—'} />} />
      </Tarjeta>

      <PagoViajeCliente viaje={viaje} alActualizar={alActualizar} />

      {pagoConfirmado(viaje) ? (
        <>
          <Boton titulo="Descargar comprobante" icono="receipt-long" variante="secundario" onPress={() => comprobante.descargar(viaje.id)} cargando={comprobante.descargando} />
          {comprobante.error ? <Aviso icono="error-outline" tono="error" texto={comprobante.error} /> : null}
        </>
      ) : null}

      {viaje.calificacion == null ? (
        <View style={{ gap: spacing.md, alignItems: 'center' }}>
          <Texto variante="headlineSm">¿Cómo calificarías tu viaje?</Texto>
          <View style={{ flexDirection: 'row', gap: spacing.sm }} accessibilityRole="adjustable" accessibilityLabel={`Calificación: ${estrellas} de 5`}>
            {[1, 2, 3, 4, 5].map((n) => (
              <Pressable key={n} accessibilityRole="button" accessibilityLabel={`${n} estrellas`} onPress={() => setEstrellas(n)} hitSlop={6}>
                <Icono nombre={n <= estrellas ? 'star' : 'star-border'} tamano={44} color={n <= estrellas ? colors.star : colors.outlineVariant} />
              </Pressable>
            ))}
          </View>
          {errorCalificacion ? <Aviso icono="error-outline" tono="error" texto={errorCalificacion} /> : null}
          <Boton titulo="Enviar calificación" onPress={calificar} deshabilitado={estrellas === 0} cargando={calificando} estilo={{ alignSelf: 'stretch' }} />
        </View>
      ) : (
        <Aviso icono="star" tono="exito" texto={`Calificaste este viaje con ${viaje.calificacion} ${viaje.calificacion === 1 ? 'estrella' : 'estrellas'}. ¡Gracias!`} />
      )}
      <Boton titulo="Volver al inicio" variante="texto" onPress={() => router.replace('/cliente')} />
    </>
  );
}

const estilos = StyleSheet.create({
  hoja: {
    maxHeight: '60%',
    marginTop: -spacing.lg,
    backgroundColor: colors.surface,
    borderTopLeftRadius: radius.xxl,
    borderTopRightRadius: radius.xxl,
    ...elevation.level2,
  },
  contenidoHoja: { padding: spacing.margin, gap: spacing.lg, paddingBottom: spacing.xxl },
  cajaConductor: {
    padding: spacing.lg,
    borderRadius: radius.lg,
    borderWidth: 1,
    borderColor: colors.divider,
    backgroundColor: colors.surfaceContainerLow,
  },
  check: {
    width: 104,
    height: 104,
    borderRadius: 52,
    backgroundColor: colors.success,
    alignItems: 'center',
    justifyContent: 'center',
    ...elevation.level1,
  },
});
