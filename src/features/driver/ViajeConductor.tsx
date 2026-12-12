import { useQueryClient } from '@tanstack/react-query';
import { router, useLocalSearchParams } from 'expo-router';
import { useState } from 'react';
import { Linking, Platform, Pressable, ScrollView, StyleSheet, View } from 'react-native';

import { claves } from '@/app-config/queryClient';
import { Aviso, Cargando, Encabezado, Pantalla, VistaError, VistaVacia } from '@/components/layout';
import { Avatar, Boton, Icono, Separador, Texto } from '@/components/ui';
import { useCuenta } from '@/features/auth/session';
import { MapaViaje } from '@/features/maps/MapaViaje';
import { chatHabilitado } from '@/features/trips/reglas';
import { useViajeEnVivo } from '@/features/trips/useViajeEnVivo';
import { esApiError, mensajeDeError } from '@/services/api/client';
import { conductor } from '@/services/api/endpoints';
import { pedirPermisoUbicacion, posicionActual } from '@/services/location/geo';
import { colors, elevation, fonts, radius, spacing } from '@/theme/tokens';
import type { Coordenada, Viaje } from '@/types/api';
import { ETIQUETA_METODO_PAGO, formatearHora, formatearMetros, formatearMinutos, formatearMonto, importeDelViaje, iniciales, lineasDireccion, nombreCorto } from '@/utils/formato';

import { CobroConductor } from './CobroConductor';
import { BotonRedondo, ICONO_METODO, llegadaEstimada, RecorridoChofer, useAhora } from './componentes';

/** Abre la app de navegación del teléfono (sin costo para la remisería). */
export function urlNavegacion(destino: Coordenada, plataforma: string = Platform.OS): string {
  const punto = `${destino.lat},${destino.lng}`;
  return plataforma === 'ios'
    ? `http://maps.apple.com/?daddr=${punto}&dirflg=d`
    : `https://www.google.com/maps/dir/?api=1&destination=${punto}&travelmode=driving`;
}

/**
 * Viaje del chofer (referencias: DiseñoChofer/viaje_asignado, viaje_en_curso
 * y cierre_de_pago_conductor).
 *
 * Diferencias con los diseños, por el backend:
 * - "Llegué al origen" no existe como estado: de `aceptado` se pasa a
 *   `en_curso` al iniciar, así que el botón es "Pasajero a bordo".
 * - No hay botón de llamar (el backend no expone el teléfono del pasajero)
 *   ni de cancelar (el chofer no puede cancelar; solo el pasajero o la central).
 * - No se dibuja la ruta: el backend no entrega su geometría (DT-05/DT-17).
 */
export function ViajeConductor() {
  const { id } = useLocalSearchParams<{ id: string }>();
  const viajeId = Number(id);
  const cuenta = useCuenta();
  const queryClient = useQueryClient();
  const { viaje, isLoading, error, refetch, mensajesSinLeer, limpiarSinLeer, refrescar } = useViajeEnVivo(viajeId, cuenta.persona.id);
  const [accion, setAccion] = useState<'iniciar' | 'finalizar' | null>(null);
  const [aviso, setAviso] = useState<{ texto: string; tono: 'error' | 'alerta' } | null>(null);
  const ahora = useAhora(30_000);

  const volverAlTablero = () => (router.canGoBack() ? router.back() : router.replace('/conductor'));

  if (isLoading) return <Pantalla encabezado={<Encabezado titulo="Viaje" />}><Cargando /></Pantalla>;
  if (error || !viaje) return <Pantalla encabezado={<Encabezado titulo="Viaje" />}><VistaError error={error} alReintentar={() => refetch()} /></Pantalla>;

  if (viaje.estado === 'finalizado') return <CobroConductor viaje={viaje} alActualizar={refrescar} alCerrar={() => router.replace('/conductor')} />;
  if (viaje.estado !== 'aceptado' && viaje.estado !== 'en_curso') {
    return (
      <Pantalla encabezado={<Encabezado titulo={`Viaje #${viaje.id}`} alVolver={volverAlTablero} />}>
        <VistaVacia
          icono="cancel"
          titulo={viaje.estado === 'cancelado' ? 'El viaje fue cancelado' : 'Este viaje ya no está asignado'}
          accion={<Boton titulo="Volver al tablero" onPress={() => router.replace('/conductor')} />}
        />
      </Pantalla>
    );
  }

  const actualizarLocal = (v: Viaje) => {
    queryClient.setQueryData(claves.viaje(viaje.id), (anterior: Viaje | undefined) => (anterior ? { ...anterior, ...v } : v));
    refrescar();
  };

  const iniciar = async () => {
    setAccion('iniciar');
    setAviso(null);
    try {
      actualizarLocal(await conductor.iniciar(viaje.id));
    } catch (e) {
      setAviso({ texto: mensajeDeError(e), tono: 'error' });
      refrescar();
    } finally {
      setAccion(null);
    }
  };

  const finalizar = async () => {
    setAccion('finalizar');
    setAviso(null);
    try {
      if ((await pedirPermisoUbicacion()) !== 'concedido') {
        setAviso({ texto: 'Para finalizar necesitamos tu ubicación actual.', tono: 'error' });
        return;
      }
      const posicion = await posicionActual();
      actualizarLocal(await conductor.finalizar(viaje.id, { lat: posicion.lat, lng: posicion.lng, precision_metros: posicion.precision }));
    } catch (e) {
      if (esApiError(e) && typeof e.cuerpo.distancia_al_destino_metros === 'number') {
        setAviso({
          texto: `Todavía estás a ${formatearMetros(e.cuerpo.distancia_al_destino_metros)} del destino. Podés finalizar a menos de 100 m.`,
          tono: 'alerta',
        });
      } else if (esApiError(e) && e.status === 409) {
        setAviso({ texto: e.message, tono: 'alerta' });
        refrescar();
      } else {
        setAviso({ texto: mensajeDeError(e, 'No se pudo obtener tu ubicación.'), tono: 'error' });
      }
    } finally {
      setAccion(null);
    }
  };

  const navegar = (destino: Coordenada | null) => {
    if (destino) void Linking.openURL(urlNavegacion(destino));
  };

  const abrirChat = () => {
    limpiarSinLeer();
    router.push({ pathname: '/conductor/chat/[id]', params: { id: String(viaje.id) } });
  };

  const enCurso = viaje.estado === 'en_curso';
  const pasajero = viaje.cliente?.persona;
  const llegada = enCurso ? llegadaEstimada(viaje) : null;
  const minutosRestantes = llegada ? Math.max(0, (llegada.getTime() - ahora) / 60_000) : null;
  const destino = lineasDireccion(viaje, 'destino');

  return (
    <Pantalla
      desplazable={false}
      encabezado={
        <View style={estilos.cabecera}>
          <Pressable accessibilityRole="button" accessibilityLabel="Volver" onPress={volverAlTablero} hitSlop={8} style={estilos.botonCabecera}>
            <Icono nombre="arrow-back" color={colors.onSurfaceVariant} />
          </Pressable>
          <View style={{ flex: 1 }}>
            <Texto variante="headlineSm" color={colors.primaryContainer} estilo={{ fontFamily: fonts.bold }} accessibilityRole="header">
              Remisería LH
            </Texto>
            <View style={estilos.filaEstado}>
              <View style={[estilos.punto, { backgroundColor: enCurso ? colors.success : colors.warning }]} />
              <Texto variante="labelSm" color={colors.onSurfaceVariant}>
                {enCurso ? 'En viaje' : 'Viaje asignado'}
              </Texto>
            </View>
          </View>
          {minutosRestantes != null ? (
            <View accessible accessibilityLabel={`Faltan unos ${formatearMinutos(minutosRestantes)}`}>
              <Texto variante="headlineSm">{formatearMinutos(minutosRestantes)}</Texto>
            </View>
          ) : null}
        </View>
      }>
      <View style={{ flex: 1 }}>
        <MapaViaje origen={viaje.origen} destino={viaje.destino} estilo={StyleSheet.absoluteFill} />
        <View style={estilos.pildoraMapa} pointerEvents="none">
          <View style={[estilos.punto, { backgroundColor: enCurso ? colors.success : colors.primaryContainer }]} />
          <Texto variante="labelMd">{enCurso ? 'Llevando al pasajero' : 'Buscando al pasajero'}</Texto>
        </View>
        <View style={estilos.botonesMapa}>
          <BotonRedondo
            icono="navigation"
            etiqueta={enCurso ? 'Navegar al destino' : 'Navegar al origen'}
            onPress={() => navegar(enCurso ? viaje.destino : viaje.origen)}
            testID="navegar"
          />
        </View>
      </View>

      <ScrollView style={estilos.hoja} contentContainerStyle={estilos.contenidoHoja}>
        <View style={estilos.asa} />

        <View style={estilos.filaPasajero}>
          <Avatar texto={iniciales(pasajero?.nombre, pasajero?.apellido)} tamano={56} destacado />
          <View style={{ flex: 1, gap: spacing.xxs }}>
            <Texto variante="headlineSm" lineas={1}>
              {nombreCorto(pasajero)}
            </Texto>
            {viaje.metodo_pago ? (
              <View style={estilos.filaEstado}>
                <Icono nombre={ICONO_METODO[viaje.metodo_pago]} tamano={18} color={colors.onSurfaceVariant} />
                <Texto color={colors.onSurfaceVariant}>{ETIQUETA_METODO_PAGO[viaje.metodo_pago]}</Texto>
              </View>
            ) : null}
          </View>
          {llegada ? (
            <View style={{ alignItems: 'flex-end' }}>
              <Texto variante="labelSm" color={colors.onSurfaceVariant} estilo={{ letterSpacing: 1 }}>
                LLEGADA EST.
              </Texto>
              <Texto variante="headlineMdMobile">{formatearHora(llegada)}</Texto>
            </View>
          ) : null}
          {chatHabilitado(viaje) ? (
            <BotonRedondo icono="chat" etiqueta={mensajesSinLeer ? `Chat, ${mensajesSinLeer} mensajes nuevos` : 'Chat con el pasajero'} onPress={abrirChat} insignia={mensajesSinLeer} />
          ) : null}
        </View>

        <Separador />

        {enCurso ? (
          <>
            <View style={estilos.tarjetaDestino}>
              <View style={estilos.circuloIcono}>
                <Icono nombre="location-on" color={colors.onSurface} />
              </View>
              <View style={{ flex: 1, gap: spacing.xxs }}>
                <Texto variante="labelSm" color={colors.onSurfaceVariant}>
                  Destino final
                </Texto>
                <Texto variante="bodyLg" estilo={{ fontFamily: fonts.semibold }} lineas={2}>
                  {destino.principal}
                </Texto>
                {destino.secundaria ? <Texto color={colors.onSurfaceVariant}>{destino.secundaria}</Texto> : null}
              </View>
            </View>
            <View style={estilos.filaEntre}>
              {viaje.metodo_pago ? (
                <View style={estilos.chipPago}>
                  <Icono nombre={ICONO_METODO[viaje.metodo_pago]} tamano={18} color={colors.onSurfaceVariant} />
                  <Texto variante="labelMd">{ETIQUETA_METODO_PAGO[viaje.metodo_pago]}</Texto>
                </View>
              ) : (
                <View />
              )}
              <Texto variante="headlineSm">{formatearMonto(importeDelViaje(viaje))}</Texto>
            </View>
          </>
        ) : (
          <>
            <RecorridoChofer viaje={viaje} etiquetaOrigen="RECOGER EN" etiquetaDestino="DESTINO" grande />
            <View style={estilos.filaEntre}>
              <Texto color={colors.onSurfaceVariant}>Precio cerrado</Texto>
              <Texto variante="headlineSm">{formatearMonto(importeDelViaje(viaje))}</Texto>
            </View>
          </>
        )}

        {aviso ? <Aviso icono={aviso.tono === 'error' ? 'error-outline' : 'info'} tono={aviso.tono} texto={aviso.texto} /> : null}

        {enCurso ? (
          <>
            <Boton titulo="Finalizar viaje" iconoFinal="stop-circle" onPress={() => void finalizar()} cargando={accion === 'finalizar'} estilo={estilos.botonGrande} testID="finalizar-viaje" />
            <Texto variante="labelSm" color={colors.onSurfaceVariant} alineacion="center">
              Podés finalizar a menos de 100 m del destino.
            </Texto>
          </>
        ) : (
          <>
            <Boton titulo="Pasajero a bordo · Iniciar viaje" icono="play-arrow" onPress={() => void iniciar()} cargando={accion === 'iniciar'} estilo={estilos.botonGrande} testID="iniciar-viaje" />
            <Boton titulo="Navegar al origen" icono="navigation" variante="texto" onPress={() => navegar(viaje.origen)} />
          </>
        )}
      </ScrollView>
    </Pantalla>
  );
}

const estilos = StyleSheet.create({
  cabecera: {
    minHeight: 64,
    flexDirection: 'row',
    alignItems: 'center',
    gap: spacing.sm,
    paddingHorizontal: spacing.md,
    backgroundColor: colors.surface,
    borderBottomWidth: 1,
    borderBottomColor: colors.divider,
  },
  botonCabecera: { width: 44, height: 44, borderRadius: 22, alignItems: 'center', justifyContent: 'center', backgroundColor: colors.surfaceContainer },
  filaEstado: { flexDirection: 'row', alignItems: 'center', gap: spacing.xs },
  punto: { width: 10, height: 10, borderRadius: 5 },
  pildoraMapa: {
    position: 'absolute',
    top: spacing.lg,
    alignSelf: 'center',
    flexDirection: 'row',
    alignItems: 'center',
    gap: spacing.sm,
    paddingHorizontal: spacing.lg,
    paddingVertical: spacing.sm,
    borderRadius: radius.full,
    backgroundColor: colors.surface,
    borderWidth: 1,
    borderColor: colors.outlineVariant,
    ...elevation.level1,
  },
  botonesMapa: { position: 'absolute', right: spacing.margin, bottom: spacing.xxl, gap: spacing.md },
  hoja: {
    maxHeight: '58%',
    flexGrow: 0,
    marginTop: -spacing.xl,
    backgroundColor: colors.surface,
    borderTopLeftRadius: radius.xxl,
    borderTopRightRadius: radius.xxl,
    ...elevation.level2,
  },
  contenidoHoja: { padding: spacing.margin, paddingTop: spacing.sm, gap: spacing.lg, paddingBottom: spacing.xl },
  asa: { alignSelf: 'center', width: 44, height: 5, borderRadius: 3, backgroundColor: colors.surfaceContainerHighest },
  filaPasajero: { flexDirection: 'row', alignItems: 'center', gap: spacing.md },
  filaEntre: { flexDirection: 'row', alignItems: 'center', justifyContent: 'space-between', gap: spacing.md },
  tarjetaDestino: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: spacing.md,
    padding: spacing.lg,
    borderRadius: radius.xl,
    borderWidth: 1,
    borderColor: colors.divider,
    backgroundColor: colors.surfaceContainerLowest,
  },
  circuloIcono: { width: 48, height: 48, borderRadius: 24, backgroundColor: colors.surfaceContainer, alignItems: 'center', justifyContent: 'center' },
  chipPago: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: spacing.sm,
    paddingHorizontal: spacing.md,
    paddingVertical: spacing.sm,
    borderRadius: radius.md,
    backgroundColor: colors.surfaceContainer,
  },
  botonGrande: { minHeight: 60 },
});
