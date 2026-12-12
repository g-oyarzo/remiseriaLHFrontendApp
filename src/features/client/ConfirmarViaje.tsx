import DateTimePicker, { type DateTimePickerEvent } from '@react-native-community/datetimepicker';
import { useQueryClient } from '@tanstack/react-query';
import { Redirect, router } from 'expo-router';
import { useState } from 'react';
import { ActivityIndicator, Platform, ScrollView, StyleSheet, View } from 'react-native';

import { Aviso, Encabezado, Pantalla } from '@/components/layout';
import { Boton, Chip, Recorrido, Separador, Texto } from '@/components/ui';
import { MapaViaje } from '@/features/maps/MapaViaje';
import { fechaReservaSugerida, validarFechaReserva } from '@/features/trips/reglas';
import { direccionParaApi, useBorradorViaje } from '@/features/trips/tripDraft';
import { esApiError, mensajeDeError } from '@/services/api/client';
import { viajes } from '@/services/api/endpoints';
import { colors, spacing, typography } from '@/theme/tokens';
import type { MetodoPago } from '@/types/api';
import { formatearDistanciaKm, formatearFechaHora, formatearMonto } from '@/utils/formato';

import { useCotizacion } from './useCotizacion';

const METODOS: { valor: MetodoPago; texto: string; icono: 'payments' | 'qr-code-scanner' | 'credit-card' }[] = [
  { valor: 'efectivo', texto: 'Efectivo', icono: 'payments' },
  { valor: 'qr', texto: 'QR Pago', icono: 'qr-code-scanner' },
  { valor: 'tarjetaDebito', texto: 'Débito', icono: 'credit-card' },
  { valor: 'tarjetaCredito', texto: 'Crédito', icono: 'credit-card' },
];

const AYUDA_METODO: Record<MetodoPago, string> = {
  efectivo: 'Le pagás al conductor al llegar.',
  qr: 'Al llegar pagás con Mercado Pago (enlace o QR).',
  tarjetaDebito: 'Al llegar pagás con Mercado Pago o con una tarjeta guardada.',
  tarjetaCredito: 'Al llegar pagás con Mercado Pago o con una tarjeta guardada.',
};

/** Confirmación del viaje. Referencia: Diseño/confirmaci_n_de_viaje. */
export function ConfirmarViaje() {
  const queryClient = useQueryClient();
  const { origen, destino, limpiar } = useBorradorViaje();
  const [reserva, setReserva] = useState(false);
  const [fecha, setFecha] = useState<Date>(() => fechaReservaSugerida());
  const [selector, setSelector] = useState<'date' | 'time' | null>(null);
  const [limitesFecha] = useState(() => ({ minima: new Date(), maxima: new Date(Date.now() + 30 * 24 * 3600 * 1000) }));
  const [metodo, setMetodo] = useState<MetodoPago>('efectivo');
  const [enviando, setEnviando] = useState(false);
  const [errorEnvio, setErrorEnvio] = useState<string | null>(null);
  const { cotizacion, error, cargando, vencida, restantes, recotizar } = useCotizacion(origen, destino, reserva);

  if (!origen || !destino) return <Redirect href="/cliente" />;

  const validacionFecha = reserva ? validarFechaReserva(fecha) : { valido: true as const };
  const sinRuta = esApiError(error) && error.status === 422;

  const alElegirFecha = (evento: DateTimePickerEvent, elegida?: Date) => {
    const modo = selector;
    setSelector(Platform.OS === 'ios' ? modo : null);
    if (evento.type !== 'set' || !elegida) return;
    setFecha((anterior) => {
      const nueva = new Date(anterior);
      if (modo === 'date') nueva.setFullYear(elegida.getFullYear(), elegida.getMonth(), elegida.getDate());
      else nueva.setHours(elegida.getHours(), elegida.getMinutes(), 0, 0);
      return nueva;
    });
  };

  const confirmar = async () => {
    if (!cotizacion || vencida) return;
    if (!validacionFecha.valido) return;
    setEnviando(true);
    setErrorEnvio(null);
    const datos = {
      origen_lat: origen.coordenada.lat,
      origen_lng: origen.coordenada.lng,
      destino_lat: destino.coordenada.lat,
      destino_lng: destino.coordenada.lng,
      ...direccionParaApi('origen', origen),
      ...direccionParaApi('destino', destino),
      metodo_pago: metodo,
      cotizacion_id: cotizacion.cotizacion_id,
    };
    try {
      const viaje = reserva
        ? await viajes.reservar({ ...datos, fecha_viaje: fecha.toISOString() })
        : await viajes.solicitar(datos);
      limpiar();
      void queryClient.invalidateQueries({ queryKey: ['viajes'] });
      router.replace({ pathname: '/cliente/viaje/[id]', params: { id: String(viaje.id) } });
    } catch (e) {
      if (esApiError(e) && e.status === 409 && e.errores.cotizacion_id) {
        setErrorEnvio('La cotización venció o ya se usó. Te mostramos el precio actualizado: revisalo y confirmá de nuevo.');
        void recotizar();
      } else if (esApiError(e) && e.status === 422) {
        setErrorEnvio(e.errorDe('fecha_viaje') ?? e.errorDe('cotizacion_id') ?? e.errorDe('destino_lat') ?? e.message);
      } else {
        setErrorEnvio(mensajeDeError(e));
      }
    } finally {
      setEnviando(false);
    }
  };

  const porcentajeRecargo = Number(cotizacion?.recargo.porcentaje ?? 0);

  return (
    <Pantalla
      desplazable={false}
      encabezado={<Encabezado titulo="Confirmar viaje" />}
      pie={
        <Boton
          titulo={reserva ? 'Confirmar reserva' : 'Confirmar viaje'}
          onPress={confirmar}
          cargando={enviando}
          deshabilitado={!cotizacion || vencida || cargando || !validacionFecha.valido}
          testID="confirmar-viaje"
        />
      }>
      <MapaViaje origen={origen.coordenada} destino={destino.coordenada} mostrarMiUbicacion={false} estilo={{ height: 200 }} />
      <ScrollView contentContainerStyle={estilos.contenido} keyboardShouldPersistTaps="handled">
        <View style={{ flexDirection: 'row', gap: spacing.sm }}>
          <Chip texto="Ahora" icono="bolt" seleccionado={!reserva} onPress={() => setReserva(false)} />
          <Chip texto="Programar" icono="event" seleccionado={reserva} onPress={() => setReserva(true)} />
        </View>

        {reserva ? (
          <View style={{ gap: spacing.sm }}>
            <Texto variante="labelMd">Fecha y hora del viaje</Texto>
            <View style={{ flexDirection: 'row', gap: spacing.sm }}>
              <Chip texto={formatearFechaHora(fecha).split(' · ')[0]} icono="calendar-today" onPress={() => setSelector('date')} />
              <Chip texto={formatearFechaHora(fecha).split(' · ')[1] ?? ''} icono="schedule" onPress={() => setSelector('time')} />
            </View>
            {selector ? (
              <DateTimePicker
                value={fecha}
                mode={selector}
                is24Hour
                minimumDate={limitesFecha.minima}
                maximumDate={limitesFecha.maxima}
                onChange={alElegirFecha}
              />
            ) : null}
            {!validacionFecha.valido ? <Aviso icono="schedule" texto={validacionFecha.mensaje} tono="alerta" /> : null}
          </View>
        ) : null}

        <View style={{ alignItems: 'center', gap: spacing.xs }} accessibilityLiveRegion="polite">
          <Texto variante="labelMd" color={colors.onSurfaceVariant}>
            Precio cerrado
          </Texto>
          {cargando ? (
            <ActivityIndicator color={colors.primaryContainer} />
          ) : cotizacion ? (
            <>
              <Texto testID="monto-cotizado" estilo={[typography.displayLg, { color: colors.primaryContainer }]}>
                {formatearMonto(cotizacion.monto)} <Texto variante="headlineSm">ARS</Texto>
              </Texto>
              <Texto variante="labelSm" color={colors.onSurfaceVariant} alineacion="center">
                Distancia: {formatearDistanciaKm(cotizacion.distancia_km)}
                {cotizacion.duracion_minutos != null ? ` · Tiempo est.: ${cotizacion.duracion_minutos} min` : ''}
              </Texto>
              {cotizacion.proveedor_mapas === 'ors' ? (
                // Atribución obligatoria de openrouteservice, solo si calculó el recorrido (BK-03, P-13).
                <Texto variante="labelSm" color={colors.onSurfaceVariant} alineacion="center" testID="atribucion-ors">
                  Recorrido: © openrouteservice.org by HeiGIT · Datos © colaboradores de OpenStreetMap
                </Texto>
              ) : null}
              {porcentajeRecargo > 0 ? (
                <Texto variante="labelSm" color={colors.warning} alineacion="center">
                  Incluye un recargo de {cotizacion.recargo.porcentaje}% sobre {formatearMonto(cotizacion.monto_base)}
                  {cotizacion.recargo.motivos.length ? ` (${cotizacion.recargo.motivos.join(', ')})` : ''}.
                </Texto>
              ) : null}
              {vencida ? (
                <Aviso icono="timer-off" texto="La cotización venció. Pedí una nueva para ver el precio actualizado." tono="alerta" />
              ) : (
                <Texto variante="labelSm" color={colors.onSurfaceVariant}>
                  Precio válido por {Math.floor(restantes / 60)}:{String(restantes % 60).padStart(2, '0')} min
                </Texto>
              )}
              {vencida ? <Boton titulo="Actualizar precio" variante="secundario" icono="refresh" onPress={recotizar} /> : null}
            </>
          ) : error ? (
            <View style={{ gap: spacing.sm, alignSelf: 'stretch' }}>
              <Aviso
                icono={sinRuta ? 'wrong-location' : 'error-outline'}
                tono="error"
                texto={
                  sinRuta
                    ? (esApiError(error) && error.errorDe('destino_lat')) ||
                      'No encontramos un recorrido por calles entre esos puntos. Mové el origen o el destino.'
                    : mensajeDeError(error)
                }
              />
              {sinRuta ? (
                <Boton titulo="Cambiar destino" variante="secundario" onPress={() => router.push({ pathname: '/cliente/direccion', params: { campo: 'destino' } })} />
              ) : (
                <Boton titulo="Reintentar" variante="secundario" icono="refresh" onPress={recotizar} />
              )}
            </View>
          ) : null}
        </View>

        <Separador />
        <Recorrido origen={origen.etiqueta} destino={destino.etiqueta} />
        <Separador />

        <Texto variante="headlineSm">Método de pago</Texto>
        <ScrollView horizontal showsHorizontalScrollIndicator={false} contentContainerStyle={{ gap: spacing.sm }} accessibilityRole="radiogroup">
          {METODOS.map((m) => (
            <Chip key={m.valor} texto={m.texto} icono={m.icono} seleccionado={metodo === m.valor} onPress={() => setMetodo(m.valor)} />
          ))}
        </ScrollView>
        <Texto variante="labelSm" color={colors.onSurfaceVariant}>
          {AYUDA_METODO[metodo]}
        </Texto>

        {errorEnvio ? <Aviso icono="error-outline" texto={errorEnvio} tono="error" /> : null}
      </ScrollView>
    </Pantalla>
  );
}

const estilos = StyleSheet.create({
  contenido: { padding: spacing.margin, gap: spacing.lg, paddingBottom: spacing.xxl },
});
