import { useEffect, useState } from 'react';
import { ActivityIndicator, Pressable, StyleSheet, View } from 'react-native';

import { Icono, Texto, type NombreIcono } from '@/components/ui';
import { colors, elevation, fonts, radius, spacing } from '@/theme/tokens';
import type { MetodoPago, Viaje } from '@/types/api';
import { lineasDireccion } from '@/utils/formato';

export const ICONO_METODO: Record<MetodoPago, NombreIcono> = {
  efectivo: 'payments',
  qr: 'qr-code-2',
  tarjetaDebito: 'credit-card',
  tarjetaCredito: 'credit-card',
};

/** Hora actual que se actualiza cada `intervaloMs` (para cuentas que cambian solas). */
export function useAhora(intervaloMs: number): number {
  const [ahora, setAhora] = useState(() => Date.now());
  useEffect(() => {
    const t = setInterval(() => setAhora(Date.now()), intervaloMs);
    return () => clearInterval(t);
  }, [intervaloMs]);
  return ahora;
}

/**
 * Hora estimada de llegada: inicio del viaje + duración estimada por el
 * backend al cotizar. `null` si falta alguno de los dos datos.
 */
export function llegadaEstimada(viaje: Pick<Viaje, 'iniciado_en' | 'duracion_estimada_min'>): Date | null {
  if (!viaje.iniciado_en || viaje.duracion_estimada_min == null) return null;
  const inicio = new Date(viaje.iniciado_en).getTime();
  if (Number.isNaN(inicio)) return null;
  return new Date(inicio + viaje.duracion_estimada_min * 60_000);
}

/**
 * Piezas visuales de las pantallas del chofer (referencias:
 * FrontEndApp/DiseñoChofer). Usan los mismos tokens que el resto de la app.
 */

/** "● En servicio" / "● Desconectado" (cabecera del tablero). */
export function PildoraServicio({ enServicio }: { enServicio: boolean }) {
  return (
    <View style={[estilos.pildora, enServicio && { backgroundColor: colors.successContainer, borderColor: colors.successContainer }]} accessibilityRole="text">
      <View style={[estilos.punto, { backgroundColor: enServicio ? colors.success : colors.secondary }]} />
      <Texto variante="labelMd" color={enServicio ? colors.successStrong : colors.secondary}>
        {enServicio ? 'En servicio' : 'Desconectado'}
      </Texto>
    </View>
  );
}

/** Botón circular grande para entrar o salir de servicio (tablero). */
export function BotonServicio({ enServicio, cargando, onPress }: { enServicio: boolean; cargando: boolean; onPress: () => void }) {
  const color = enServicio ? colors.success : colors.primaryContainer;
  return (
    <Pressable
      accessibilityRole="switch"
      accessibilityLabel={enServicio ? 'En servicio. Tocá para desconectarte' : 'Conectarse'}
      accessibilityState={{ checked: enServicio, busy: cargando, disabled: cargando }}
      disabled={cargando}
      onPress={onPress}
      testID="boton-servicio"
      style={({ pressed }) => [estilos.circuloExterior, { shadowColor: color, transform: [{ scale: pressed ? 0.97 : 1 }] }]}>
      <View style={[estilos.circuloInterior, { borderColor: color }]}>
        {cargando ? (
          <ActivityIndicator size="large" color={color} />
        ) : (
          <>
            <Icono nombre="power-settings-new" tamano={64} color={color} />
            <Texto variante="headlineSm" color={color} estilo={estilos.textoServicio}>
              {enServicio ? 'EN SERVICIO' : 'CONECTARSE'}
            </Texto>
          </>
        )}
      </View>
    </Pressable>
  );
}

/** Tarjeta chica con ícono, valor y etiqueta (resumen del día, perfil). */
export function TarjetaMetrica({ icono, valor, etiqueta, colorIcono = colors.primaryContainer }: { icono: NombreIcono; valor: string; etiqueta: string; colorIcono?: string }) {
  return (
    <View style={estilos.metrica} accessible accessibilityLabel={`${etiqueta}: ${valor}`}>
      <Icono nombre={icono} tamano={28} color={colorIcono} />
      <Texto variante="headlineSm" alineacion="center" lineas={1}>
        {valor}
      </Texto>
      <Texto variante="labelSm" color={colors.onSurfaceVariant} alineacion="center">
        {etiqueta}
      </Texto>
    </View>
  );
}

/**
 * Origen y destino en vertical, unidos por una línea (círculo negro y pin
 * rojo), con la calle grande y la localidad debajo.
 */
export function RecorridoChofer({
  viaje,
  etiquetaOrigen = 'ORIGEN',
  etiquetaDestino = 'DESTINO',
  mostrarDestino = true,
  grande = false,
}: {
  viaje: Viaje;
  etiquetaOrigen?: string;
  etiquetaDestino?: string;
  mostrarDestino?: boolean;
  grande?: boolean;
}) {
  const origen = lineasDireccion(viaje, 'origen');
  const destino = lineasDireccion(viaje, 'destino');
  return (
    <View style={estilos.recorrido}>
      <View style={estilos.columnaMarcas}>
        <View style={estilos.marcaOrigen} />
        {mostrarDestino ? (
          <>
            <View style={estilos.linea} />
            <Icono nombre="location-on" tamano={22} color={colors.primaryContainer} />
          </>
        ) : null}
      </View>
      <View style={{ flex: 1, gap: spacing.lg }}>
        <PuntoDireccion etiqueta={etiquetaOrigen} lineas={origen} grande={grande} />
        {mostrarDestino ? <PuntoDireccion etiqueta={etiquetaDestino} lineas={destino} /> : null}
      </View>
    </View>
  );
}

function PuntoDireccion({ etiqueta, lineas, grande }: { etiqueta: string; lineas: { principal: string; secundaria: string | null }; grande?: boolean }) {
  return (
    <View style={{ gap: spacing.xxs }}>
      <Texto variante="labelSm" color={colors.onSurfaceVariant} estilo={{ letterSpacing: 1 }}>
        {etiqueta}
      </Texto>
      <Texto variante={grande ? 'headlineMdMobile' : 'bodyLg'} estilo={{ fontFamily: fonts.semibold }} lineas={2}>
        {lineas.principal}
      </Texto>
      {lineas.secundaria ? (
        <Texto color={colors.onSurfaceVariant} lineas={1}>
          {lineas.secundaria}
        </Texto>
      ) : null}
    </View>
  );
}

/** Botón circular gris (chat, navegar), con burbuja opcional de no leídos. */
export function BotonRedondo({ icono, etiqueta, onPress, insignia = 0, testID }: { icono: NombreIcono; etiqueta: string; onPress: () => void; insignia?: number; testID?: string }) {
  return (
    <Pressable accessibilityRole="button" accessibilityLabel={etiqueta} onPress={onPress} hitSlop={4} testID={testID} style={({ pressed }) => [estilos.redondo, pressed && { opacity: 0.8 }]}>
      <Icono nombre={icono} color={colors.onSurface} />
      {insignia > 0 ? (
        <View style={estilos.burbuja}>
          <Texto variante="labelSm" color={colors.white}>
            {insignia > 9 ? '9+' : insignia}
          </Texto>
        </View>
      ) : null}
    </Pressable>
  );
}

const estilos = StyleSheet.create({
  pildora: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: spacing.sm,
    paddingHorizontal: spacing.md,
    paddingVertical: spacing.sm,
    borderRadius: radius.full,
    borderWidth: 1,
    borderColor: colors.divider,
    backgroundColor: colors.surfaceContainer,
  },
  punto: { width: 10, height: 10, borderRadius: 5 },
  circuloExterior: {
    alignSelf: 'center',
    width: 248,
    height: 248,
    borderRadius: 124,
    backgroundColor: colors.surfaceContainerLowest,
    alignItems: 'center',
    justifyContent: 'center',
    shadowOffset: { width: 0, height: 0 },
    shadowOpacity: 0.25,
    shadowRadius: 24,
    elevation: 10,
  },
  circuloInterior: {
    width: 228,
    height: 228,
    borderRadius: 114,
    borderWidth: 2,
    alignItems: 'center',
    justifyContent: 'center',
    gap: spacing.md,
  },
  textoServicio: { fontFamily: fonts.bold, letterSpacing: 1.5 },
  metrica: {
    flex: 1,
    alignItems: 'center',
    gap: spacing.xs,
    padding: spacing.lg,
    borderRadius: radius.xl,
    backgroundColor: colors.surfaceContainerLowest,
    borderWidth: 1,
    borderColor: colors.divider,
    ...elevation.level1,
  },
  recorrido: { flexDirection: 'row', gap: spacing.md },
  columnaMarcas: { alignItems: 'center', paddingTop: spacing.xs, width: 24 },
  marcaOrigen: { width: 18, height: 18, borderRadius: 9, borderWidth: 5, borderColor: colors.black, backgroundColor: colors.white },
  linea: { width: 2, flex: 1, minHeight: 24, backgroundColor: colors.outlineVariant, marginVertical: spacing.xs },
  redondo: {
    width: 52,
    height: 52,
    borderRadius: 26,
    backgroundColor: colors.surfaceContainerHigh,
    alignItems: 'center',
    justifyContent: 'center',
  },
  burbuja: {
    position: 'absolute',
    top: -2,
    right: -2,
    minWidth: 20,
    height: 20,
    borderRadius: 10,
    backgroundColor: colors.primaryContainer,
    alignItems: 'center',
    justifyContent: 'center',
    paddingHorizontal: 4,
  },
});
