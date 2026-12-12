import { useNetInfo } from '@react-native-community/netinfo';
import { router } from 'expo-router';
import type { ReactNode } from 'react';
import {
  ActivityIndicator,
  KeyboardAvoidingView,
  Pressable,
  RefreshControl,
  ScrollView,
  StyleSheet,
  View,
  type StyleProp,
  type ViewStyle,
} from 'react-native';
import { SafeAreaView, type Edge } from 'react-native-safe-area-context';

import { mensajeDeError } from '@/services/api/client';
import { useEstadoTiempoReal } from '@/services/realtime/realtime';
import { colors, spacing } from '@/theme/tokens';

import { Boton, Icono, Texto, type NombreIcono } from './ui';

/** Encabezado con flecha de regreso y título rojo (como en los diseños). */
export function Encabezado({ titulo, subtitulo, alVolver, derecha }: { titulo: string; subtitulo?: string; alVolver?: () => void; derecha?: ReactNode }) {
  const volver = alVolver ?? (router.canGoBack() ? () => router.back() : undefined);
  return (
    <View style={estilos.encabezado}>
      {volver ? (
        <Pressable accessibilityRole="button" accessibilityLabel="Volver" onPress={volver} hitSlop={12} style={estilos.botonVolver}>
          <Icono nombre="arrow-back" color={colors.onSurfaceVariant} />
        </Pressable>
      ) : (
        <View style={estilos.botonVolver} />
      )}
      <View style={{ flex: 1 }}>
        <Texto variante="headlineSm" color={colors.primary} accessibilityRole="header" lineas={1}>
          {titulo}
        </Texto>
        {subtitulo ? (
          <Texto variante="labelSm" color={colors.onSurfaceVariant} lineas={1}>
            {subtitulo}
          </Texto>
        ) : null}
      </View>
      {derecha ?? <View style={estilos.botonVolver} />}
    </View>
  );
}

interface PropsPantalla {
  children: ReactNode;
  encabezado?: ReactNode;
  desplazable?: boolean;
  pie?: ReactNode;
  bordes?: Edge[];
  alRefrescar?: () => void;
  refrescando?: boolean;
  estiloContenido?: StyleProp<ViewStyle>;
}

/** Contenedor estándar: áreas seguras, teclado, scroll opcional y pie fijo. */
export function Pantalla({ children, encabezado, desplazable = true, pie, bordes = ['top', 'bottom'], alRefrescar, refrescando = false, estiloContenido }: PropsPantalla) {
  const contenido = desplazable ? (
    <ScrollView
      contentContainerStyle={[estilos.contenido, estiloContenido]}
      keyboardShouldPersistTaps="handled"
      refreshControl={alRefrescar ? <RefreshControl refreshing={refrescando} onRefresh={alRefrescar} tintColor={colors.primary} colors={[colors.primaryContainer]} /> : undefined}>
      {children}
    </ScrollView>
  ) : (
    <View style={[{ flex: 1 }, estiloContenido]}>{children}</View>
  );
  return (
    <SafeAreaView style={estilos.pantalla} edges={bordes}>
      {encabezado}
      <BannerConexion />
      {/* `padding` también en Android: la app es edge-to-edge (Expo SDK 57) y la
          ventana ya no se achica sola con el teclado, que tapaba el pie (el
          campo del chat, el botón del login). Visto en el emulador el 2026-11-26. */}
      <KeyboardAvoidingView style={{ flex: 1 }} behavior="padding">
        {contenido}
        {pie ? <View style={estilos.pie}>{pie}</View> : null}
      </KeyboardAvoidingView>
    </SafeAreaView>
  );
}

/** Aviso de "sin conexión" y de reconexión del tiempo real. */
export function BannerConexion() {
  const red = useNetInfo();
  const tiempoReal = useEstadoTiempoReal();
  if (red.isConnected === false) {
    return <Aviso icono="wifi-off" texto="Sin conexión a internet. Los datos pueden estar desactualizados." tono="error" />;
  }
  if (tiempoReal === 'esperando_reintento') {
    return <Aviso icono="sync" texto="Reconectando las actualizaciones en tiempo real…" tono="alerta" />;
  }
  return null;
}

export function Aviso({ icono, texto, tono = 'info' }: { icono: NombreIcono; texto: string; tono?: 'info' | 'alerta' | 'error' | 'exito' }) {
  const paleta = {
    info: [colors.infoContainer, colors.info],
    alerta: [colors.warningContainer, colors.warning],
    error: [colors.errorContainer, colors.onErrorContainer],
    exito: [colors.successContainer, colors.successStrong],
  }[tono];
  return (
    <View accessibilityRole="alert" style={[estilos.aviso, { backgroundColor: paleta[0] }]}>
      <Icono nombre={icono} color={paleta[1]} tamano={20} />
      <Texto variante="labelSm" color={paleta[1]} estilo={{ flex: 1 }}>
        {texto}
      </Texto>
    </View>
  );
}

export function Cargando({ texto = 'Cargando…' }: { texto?: string }) {
  return (
    <View style={estilos.centro} accessibilityRole="progressbar" accessibilityLabel={texto}>
      <ActivityIndicator size="large" color={colors.primaryContainer} />
      <Texto color={colors.onSurfaceVariant}>{texto}</Texto>
    </View>
  );
}

export function VistaError({ error, alReintentar, titulo = 'No pudimos cargar la información' }: { error: unknown; alReintentar?: () => void; titulo?: string }) {
  return (
    <View style={estilos.centro}>
      <Icono nombre="error-outline" tamano={48} color={colors.error} />
      <Texto variante="headlineSm" alineacion="center">
        {titulo}
      </Texto>
      <Texto color={colors.onSurfaceVariant} alineacion="center">
        {mensajeDeError(error)}
      </Texto>
      {alReintentar ? <Boton titulo="Reintentar" icono="refresh" variante="secundario" onPress={alReintentar} /> : null}
    </View>
  );
}

export function VistaVacia({ icono, titulo, texto, accion }: { icono: NombreIcono; titulo: string; texto?: string; accion?: ReactNode }) {
  return (
    <View style={estilos.centro}>
      <Icono nombre={icono} tamano={48} color={colors.outline} />
      <Texto variante="headlineSm" alineacion="center">
        {titulo}
      </Texto>
      {texto ? (
        <Texto color={colors.onSurfaceVariant} alineacion="center">
          {texto}
        </Texto>
      ) : null}
      {accion}
    </View>
  );
}

export const estilos = StyleSheet.create({
  pantalla: { flex: 1, backgroundColor: colors.surface },
  contenido: { padding: spacing.margin, gap: spacing.lg, paddingBottom: spacing.xxl },
  pie: {
    padding: spacing.margin,
    gap: spacing.sm,
    backgroundColor: colors.surface,
    borderTopWidth: 1,
    borderTopColor: colors.divider,
  },
  encabezado: {
    minHeight: 56,
    flexDirection: 'row',
    alignItems: 'center',
    gap: spacing.sm,
    paddingHorizontal: spacing.sm,
    borderBottomWidth: 1,
    borderBottomColor: colors.divider,
    backgroundColor: colors.surface,
  },
  botonVolver: { width: 48, height: 48, alignItems: 'center', justifyContent: 'center' },
  aviso: { flexDirection: 'row', alignItems: 'center', gap: spacing.sm, paddingHorizontal: spacing.lg, paddingVertical: spacing.sm },
  centro: { flexGrow: 1, alignItems: 'center', justifyContent: 'center', gap: spacing.md, padding: spacing.xl },
});
