import { createContext, useContext, useRef, useState, type ReactNode } from 'react';
import { Modal, StyleSheet, View } from 'react-native';

import { colors, radius, spacing } from '@/theme/tokens';

import { Boton, Icono, Texto, type NombreIcono } from './ui';

/**
 * Diálogo de confirmación con el diseño de la app (reemplaza `Alert.alert`,
 * que en Android usa el estilo del sistema). Se pide con
 * `const { confirmar } = useDialogo()` y `await confirmar({...})`, que
 * devuelve `true` si se eligió la acción principal y `false` si se canceló
 * (botón secundario, tocar fuera o el botón "atrás").
 */

export interface OpcionesDialogo {
  titulo: string;
  mensaje: string;
  textoConfirmar: string;
  textoCancelar?: string;
  icono?: NombreIcono;
  /** "peligro": acciones que no se pueden deshacer (cancelar, eliminar, salir). */
  tono?: 'normal' | 'peligro';
}

type Confirmar = (opciones: OpcionesDialogo) => Promise<boolean>;

const ContextoDialogo = createContext<Confirmar | null>(null);

export function DialogoProvider({ children }: { children: ReactNode }) {
  const [abierto, setAbierto] = useState<OpcionesDialogo | null>(null);
  const resolver = useRef<((valor: boolean) => void) | null>(null);

  const cerrar = (valor: boolean) => {
    resolver.current?.(valor);
    resolver.current = null;
    setAbierto(null);
  };

  const confirmar: Confirmar = (opciones) =>
    new Promise<boolean>((resolve) => {
      // Un diálogo nuevo reemplaza al anterior, que cuenta como cancelado.
      resolver.current?.(false);
      resolver.current = resolve;
      setAbierto(opciones);
    });

  return (
    <ContextoDialogo.Provider value={confirmar}>
      {children}
      <Dialogo opciones={abierto} alElegir={cerrar} />
    </ContextoDialogo.Provider>
  );
}

export function useDialogo(): { confirmar: Confirmar } {
  const confirmar = useContext(ContextoDialogo);
  if (!confirmar) throw new Error('useDialogo requiere DialogoProvider.');
  return { confirmar };
}

function Dialogo({ opciones, alElegir }: { opciones: OpcionesDialogo | null; alElegir: (valor: boolean) => void }) {
  const peligro = opciones?.tono === 'peligro';
  return (
    <Modal
      visible={Boolean(opciones)}
      transparent
      animationType="fade"
      statusBarTranslucent
      onRequestClose={() => alElegir(false)}
      testID="dialogo-modal">
      <View style={estilos.fondo}>
        {/* Tocar fuera equivale a cancelar. */}
        <View style={StyleSheet.absoluteFill} onTouchEnd={() => alElegir(false)} accessible={false} />
        {opciones ? (
          <View style={estilos.tarjeta} accessibilityViewIsModal accessibilityRole="alert" testID="dialogo">
            {opciones.icono ? (
              <View style={[estilos.circuloIcono, { backgroundColor: peligro ? colors.errorContainer : colors.primaryFixed }]}>
                <Icono nombre={opciones.icono} tamano={28} color={peligro ? colors.error : colors.primary} />
              </View>
            ) : null}
            <Texto variante="headlineSm" alineacion="center" accessibilityRole="header">
              {opciones.titulo}
            </Texto>
            <Texto color={colors.onSurfaceVariant} alineacion="center">
              {opciones.mensaje}
            </Texto>
            <View style={estilos.acciones}>
              <Boton titulo={opciones.textoConfirmar} onPress={() => alElegir(true)} testID="dialogo-confirmar" />
              <Boton titulo={opciones.textoCancelar ?? 'Cancelar'} variante="secundario" onPress={() => alElegir(false)} testID="dialogo-cancelar" />
            </View>
          </View>
        ) : null}
      </View>
    </Modal>
  );
}

const estilos = StyleSheet.create({
  fondo: {
    flex: 1,
    backgroundColor: colors.scrim,
    alignItems: 'center',
    justifyContent: 'center',
    padding: spacing.xl,
  },
  tarjeta: {
    width: '100%',
    maxWidth: 400,
    backgroundColor: colors.surfaceContainerLowest,
    borderRadius: radius.xxl,
    padding: spacing.xl,
    gap: spacing.md,
    alignItems: 'stretch',
    // Nivel 2 de DESIGN.md (hojas y modales).
    shadowColor: colors.black,
    shadowOffset: { width: 0, height: 8 },
    shadowOpacity: 0.16,
    shadowRadius: 24,
    elevation: 8,
  },
  circuloIcono: {
    alignSelf: 'center',
    width: 56,
    height: 56,
    borderRadius: radius.full,
    alignItems: 'center',
    justifyContent: 'center',
  },
  acciones: { gap: spacing.sm, marginTop: spacing.sm },
});
