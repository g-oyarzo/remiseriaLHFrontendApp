import { router, useFocusEffect } from 'expo-router';
import { useCallback, useEffect, useRef, useState } from 'react';
import { Linking, Pressable, StyleSheet, View } from 'react-native';
import { SafeAreaView } from 'react-native-safe-area-context';

import { Aviso, BannerConexion } from '@/components/layout';
import { Boton, Icono, Logo, Texto } from '@/components/ui';
import { useCuenta } from '@/features/auth/session';
import { MapaViaje, type MapaViajeRef } from '@/features/maps/MapaViaje';
import { InsigniaEstado } from '@/features/trips/componentes';
import { useBorradorViaje } from '@/features/trips/tripDraft';
import { useViajesActivos } from '@/features/trips/useViajesActivos';
import { lugarDeMiUbicacion, pedirPermisoUbicacion, posicionActual, tienePermisoUbicacion } from '@/services/location/geo';
import { colors, elevation, radius, spacing } from '@/theme/tokens';
import { direccionDestino, formatearFechaHora } from '@/utils/formato';

/**
 * Inicio del pasajero. Referencia: Diseño/solicitar_viaje.
 * Los accesos "Casa"/"Trabajo" y la pestaña "Favoritos" del diseño no se
 * implementan: el backend no guarda lugares favoritos (PENDIENTES.md, BK-02).
 */
export function InicioCliente() {
  const cuenta = useCuenta();
  const { origen, destino, setOrigen } = useBorradorViaje();
  const mapa = useRef<MapaViajeRef>(null);
  const [permiso, setPermiso] = useState<'pendiente' | 'concedido' | 'denegado' | 'bloqueado'>('pendiente');
  const [ubicando, setUbicando] = useState(() => !origen);
  const activos = useViajesActivos();

  useFocusEffect(
    useCallback(() => {
      void activos.refetch();
      // eslint-disable-next-line react-hooks/exhaustive-deps
    }, []),
  );

  const usarMiUbicacion = useCallback(async () => {
    setUbicando(true);
    try {
      const resultado = await pedirPermisoUbicacion();
      setPermiso(resultado);
      if (resultado !== 'concedido') return;
      const posicion = await posicionActual();
      mapa.current?.centrarEn(posicion);
      setOrigen(lugarDeMiUbicacion(posicion));
    } catch {
      setPermiso('denegado');
    } finally {
      setUbicando(false);
    }
  }, [setOrigen]);

  useEffect(() => {
    // Solo al montar: si el usuario ya eligió un origen, no se pisa. El
    // permiso no se pide al abrir (P-20): si todavía no está concedido, se
    // pide recién cuando el usuario toca "Centrar en mi ubicación".
    if (origen) return;
    let vigente = true;
    void tienePermisoUbicacion().then((concedido) => {
      if (!vigente) return;
      if (concedido) void usarMiUbicacion();
      else setUbicando(false);
    });
    return () => {
      vigente = false;
    };
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, []);

  const activo = activos.data?.activo ?? null;
  const proximaReserva = activos.data?.reservas[0] ?? null;

  return (
    <View style={{ flex: 1, backgroundColor: colors.surface }}>
      <SafeAreaView edges={['top']} style={estilos.barraSuperior}>
        <View style={{ width: 40 }} />
        <Logo tamano={36} />
        <Pressable accessibilityRole="button" accessibilityLabel="Mi perfil" onPress={() => router.push('/cliente/perfil')} hitSlop={4} style={estilos.botonPerfil}>
          <Texto variante="labelMd" color={colors.onSurfaceVariant}>
            {`${cuenta.persona.nombre.charAt(0)}${cuenta.persona.apellido.charAt(0)}`.toUpperCase()}
          </Texto>
        </Pressable>
      </SafeAreaView>
      <BannerConexion />

      <View style={{ flex: 1 }}>
        <MapaViaje ref={mapa} origen={origen?.coordenada} destino={destino?.coordenada} estilo={StyleSheet.absoluteFill} />
        <Pressable
          accessibilityRole="button"
          accessibilityLabel="Centrar en mi ubicación"
          onPress={usarMiUbicacion}
          style={estilos.botonUbicacion}>
          <Icono nombre="my-location" color={ubicando ? colors.outline : colors.primary} />
        </Pressable>
      </View>

      <View style={estilos.hoja}>
        <View style={estilos.agarre} />
        {activo ? (
          <Pressable
            accessibilityRole="button"
            onPress={() => router.push({ pathname: '/cliente/viaje/[id]', params: { id: String(activo.id) } })}
            style={estilos.viajeActivo}>
            <View style={{ flex: 1, gap: spacing.xs }}>
              <InsigniaEstado estado={activo.estado} />
              <Texto variante="labelMd" lineas={1}>
                Hacia {direccionDestino(activo)}
              </Texto>
            </View>
            <Icono nombre="chevron-right" color={colors.primary} />
          </Pressable>
        ) : null}
        {!activo && proximaReserva ? (
          <Pressable
            accessibilityRole="button"
            onPress={() => router.push({ pathname: '/cliente/viaje/[id]', params: { id: String(proximaReserva.id) } })}
            style={estilos.viajeActivo}>
            <Icono nombre="event" color={colors.info} />
            <Texto variante="labelMd" estilo={{ flex: 1 }} lineas={1}>
              Próxima reserva: {formatearFechaHora(proximaReserva.fecha_viaje)}
            </Texto>
            <Icono nombre="chevron-right" color={colors.primary} />
          </Pressable>
        ) : null}

        <Texto variante="headlineSm" alineacion="center" accessibilityRole="header">
          ¿A dónde vas?
        </Texto>

        {permiso === 'bloqueado' ? (
          <Pressable onPress={() => Linking.openSettings()}>
            <Aviso icono="location-off" tono="alerta" texto="El permiso de ubicación está bloqueado. Tocá para abrir la configuración, o elegí el origen a mano." />
          </Pressable>
        ) : null}

        <View style={{ gap: spacing.sm }}>
          <CampoLugar
            icono="origen"
            texto={origen?.etiqueta ?? (ubicando ? 'Buscando tu ubicación…' : 'Elegí el punto de partida')}
            vacio={!origen}
            onPress={() => router.push({ pathname: '/cliente/direccion', params: { campo: 'origen' } })}
          />
          <CampoLugar
            icono="destino"
            texto={destino?.etiqueta ?? 'Dirección de destino'}
            vacio={!destino}
            onPress={() => router.push({ pathname: '/cliente/direccion', params: { campo: 'destino' } })}
          />
        </View>

        <Boton
          titulo="Buscar vehículo"
          onPress={() => router.push('/cliente/confirmar')}
          deshabilitado={!origen || !destino || Boolean(activo)}
          testID="buscar-vehiculo"
        />
        {activo ? (
          <Texto variante="labelSm" color={colors.onSurfaceVariant} alineacion="center">
            Ya tenés un viaje en curso. Podés reservar otro cuando termine.
          </Texto>
        ) : null}
      </View>
    </View>
  );
}

function CampoLugar({ icono, texto, vacio, onPress }: { icono: 'origen' | 'destino'; texto: string; vacio: boolean; onPress: () => void }) {
  return (
    <Pressable
      accessibilityRole="button"
      accessibilityLabel={`${icono === 'origen' ? 'Origen' : 'Destino'}: ${texto}`}
      onPress={onPress}
      style={estilos.campoLugar}>
      {icono === 'origen' ? <View style={estilos.marcaOrigen} /> : <View style={estilos.marcaDestino} />}
      <Texto lineas={1} color={vacio ? colors.onSurfaceVariant : colors.onSurface} estilo={{ flex: 1 }}>
        {texto}
      </Texto>
    </Pressable>
  );
}

const estilos = StyleSheet.create({
  barraSuperior: {
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'space-between',
    paddingHorizontal: spacing.lg,
    paddingBottom: spacing.sm,
    backgroundColor: colors.surface,
    borderBottomWidth: 1,
    borderBottomColor: colors.divider,
  },
  botonPerfil: {
    width: 40,
    height: 40,
    borderRadius: 20,
    backgroundColor: colors.surfaceContainerHighest,
    alignItems: 'center',
    justifyContent: 'center',
  },
  botonUbicacion: {
    position: 'absolute',
    right: spacing.lg,
    bottom: spacing.xl,
    width: 48,
    height: 48,
    borderRadius: 24,
    backgroundColor: colors.surfaceContainerLowest,
    alignItems: 'center',
    justifyContent: 'center',
    ...elevation.level1,
  },
  hoja: {
    marginTop: -spacing.lg,
    backgroundColor: colors.surface,
    borderTopLeftRadius: radius.xxl,
    borderTopRightRadius: radius.xxl,
    padding: spacing.margin,
    gap: spacing.lg,
    ...elevation.level2,
  },
  agarre: { alignSelf: 'center', width: 40, height: 4, borderRadius: 2, backgroundColor: colors.outlineVariant },
  viajeActivo: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: spacing.md,
    padding: spacing.md,
    borderRadius: radius.lg,
    backgroundColor: colors.surfaceContainerLow,
    borderWidth: 1,
    borderColor: colors.outlineVariant,
  },
  campoLugar: {
    minHeight: 52,
    flexDirection: 'row',
    alignItems: 'center',
    gap: spacing.md,
    paddingHorizontal: spacing.lg,
    borderRadius: radius.md,
    backgroundColor: colors.surfaceContainerLow,
  },
  marcaOrigen: { width: 14, height: 14, borderRadius: 7, borderWidth: 4, borderColor: colors.black },
  marcaDestino: { width: 12, height: 12, backgroundColor: colors.primaryContainer },
});
