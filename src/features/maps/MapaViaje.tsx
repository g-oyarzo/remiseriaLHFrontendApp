import { forwardRef, type ComponentType, type Ref } from 'react';
import { StyleSheet, TurboModuleRegistry, View } from 'react-native';

import { Icono, Texto } from '@/components/ui';
import { colors, spacing } from '@/theme/tokens';

import type { MapaViajeProps, MapaViajeRef } from './tipos';

export { CENTRO_INICIAL, type MapaViajeProps, type MapaViajeRef } from './tipos';

/**
 * Mapa de la app: MapLibre con el estilo de OpenFreeMap (sin clave ni cuenta;
 * ver DT-17). Solo muestra posiciones; no dibuja rutas porque el backend no
 * entrega la geometría del recorrido y no se inventa una (DT-05).
 *
 * Marcadores según DESIGN.md: origen negro con centro blanco, destino rojo y
 * auto en rojo de marca.
 *
 * El paquete de MapLibre registra su módulo nativo al importarse y falla si la
 * compilación no lo incluye (por ejemplo, un APK anterior al cambio). Por eso
 * se carga solo si el módulo existe; si no, se muestra un aviso y la app sigue
 * funcionando con la búsqueda de direcciones.
 */
type ComponenteMapa = ComponentType<MapaViajeProps & { ref?: Ref<MapaViajeRef> }>;

function cargarImplementacion(): ComponenteMapa | null {
  try {
    if (!TurboModuleRegistry.get('MLRNMapViewModule')) return null;
    // eslint-disable-next-line @typescript-eslint/no-require-imports
    return (require('./MapaMapLibre') as { default: ComponenteMapa }).default;
  } catch {
    return null;
  }
}

const Implementacion = cargarImplementacion();

export const MapaViaje = forwardRef<MapaViajeRef, MapaViajeProps>(function MapaViaje(props, ref) {
  if (!Implementacion) {
    return (
      <View style={[estilos.sinMapa, props.estilo]} accessibilityRole="summary">
        <Icono nombre="map" tamano={40} color={colors.outline} />
        <Texto variante="labelMd" color={colors.onSurfaceVariant} alineacion="center">
          Mapa no disponible en esta compilación
        </Texto>
        <Texto variante="labelSm" color={colors.onSurfaceVariant} alineacion="center">
          Instalá una versión más nueva de la app. Podés buscar direcciones igual.
        </Texto>
      </View>
    );
  }
  return <Implementacion {...props} ref={ref} />;
});

const estilos = StyleSheet.create({
  sinMapa: {
    backgroundColor: colors.surfaceContainer,
    alignItems: 'center',
    justifyContent: 'center',
    gap: spacing.sm,
    padding: spacing.xl,
  },
});
