import { Redirect, Stack } from 'expo-router';
import type { BottomTabBarProps } from 'expo-router/js-tabs';
import { Pressable, StyleSheet, View } from 'react-native';
import { useSafeAreaInsets } from 'react-native-safe-area-context';

import { useSesion, type RolMovil } from '@/features/auth/session';
import { colors, elevation, radius, spacing, typography } from '@/theme/tokens';

import { Icono, Texto, type NombreIcono } from './ui';

/**
 * Protege un grupo de rutas por rol. Es solo navegación: si alguien llega a
 * una pantalla ajena (por ejemplo con un deep link), se lo redirige; la
 * autorización real la aplica el backend en cada request.
 */
export function GuardiaDeRol({ rol }: { rol: RolMovil }) {
  const { estado, cuenta } = useSesion();
  if (estado !== 'autenticado' || !cuenta) return <Redirect href="/" />;
  if (cuenta.rol !== rol) return <Redirect href="/" />;
  return <Stack screenOptions={{ headerShown: false, contentStyle: { backgroundColor: colors.surface } }} />;
}

const ICONOS: Record<string, NombreIcono> = {
  index: 'home',
  viajes: 'directions-car',
  perfil: 'person',
};

/**
 * Barra inferior de las referencias (pestaña activa en rojo, forma de píldora).
 * `iconos` reemplaza los íconos por nombre de ruta (el chofer usa otros).
 */
export function BarraPestanas({ state, descriptors, navigation, iconos }: BottomTabBarProps & { iconos?: Record<string, NombreIcono> }) {
  const insets = useSafeAreaInsets();
  return (
    <View style={[estilos.barra, { paddingBottom: Math.max(insets.bottom, spacing.sm) }]} accessibilityRole="tablist">
      {state.routes.map((ruta, indice) => {
        const activa = state.index === indice;
        const opciones = descriptors[ruta.key]?.options;
        const titulo = typeof opciones?.title === 'string' ? opciones.title : ruta.name;
        const color = activa ? colors.onPrimary : colors.secondary;
        return (
          <Pressable
            key={ruta.key}
            accessibilityRole="tab"
            accessibilityState={{ selected: activa }}
            accessibilityLabel={titulo}
            onPress={() => {
              const evento = navigation.emit({ type: 'tabPress', target: ruta.key, canPreventDefault: true });
              if (!activa && !evento.defaultPrevented) navigation.navigate(ruta.name, ruta.params);
            }}
            style={[estilos.pestana, activa && estilos.pestanaActiva]}>
            <Icono nombre={iconos?.[ruta.name] ?? ICONOS[ruta.name] ?? 'circle'} color={color} />
            <Texto variante="labelSm" color={color} estilo={activa ? { fontFamily: typography.labelMd.fontFamily } : undefined}>
              {titulo}
            </Texto>
          </Pressable>
        );
      })}
    </View>
  );
}

const estilos = StyleSheet.create({
  barra: {
    flexDirection: 'row',
    justifyContent: 'space-around',
    paddingTop: spacing.sm,
    paddingHorizontal: spacing.sm,
    backgroundColor: colors.surface,
    borderTopWidth: 1,
    borderTopColor: colors.divider,
    borderTopLeftRadius: radius.xl,
    borderTopRightRadius: radius.xl,
    ...elevation.level2,
  },
  pestana: {
    minWidth: 76,
    minHeight: 56,
    alignItems: 'center',
    justifyContent: 'center',
    borderRadius: radius.lg,
    paddingHorizontal: spacing.md,
    gap: spacing.xxs,
  },
  pestanaActiva: { backgroundColor: colors.primaryContainer },
});
