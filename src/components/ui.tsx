import MaterialIcons from '@expo/vector-icons/MaterialIcons';
import { useState, type ComponentProps, type ReactNode } from 'react';
import {
  ActivityIndicator,
  Pressable,
  StyleSheet,
  Text,
  TextInput,
  View,
  type StyleProp,
  type TextInputProps,
  type TextStyle,
  type ViewStyle,
} from 'react-native';

import { colors, elevation, fonts, radius, spacing, typography, type TypographyVariant } from '@/theme/tokens';

/**
 * Componentes base del sistema de diseño (ver DESIGN.md y
 * memoria/DISEÑO_Y_REFERENCIAS.md). Los íconos son Material Icons, el
 * equivalente nativo de los Material Symbols de los HTML de referencia.
 */

export type NombreIcono = ComponentProps<typeof MaterialIcons>['name'];

export function Icono({ nombre, tamano = 24, color = colors.onSurface }: { nombre: NombreIcono; tamano?: number; color?: string }) {
  // Decorativo: el glifo de la fuente de íconos no se lee con TalkBack (MOB-010).
  // Los botones de solo ícono llevan su propio accessibilityLabel.
  return (
    <MaterialIcons
      name={nombre}
      size={tamano}
      color={color}
      accessible={false}
      importantForAccessibility="no"
      accessibilityElementsHidden
    />
  );
}

/* ------------------------------- Texto ------------------------------- */

interface PropsTexto {
  variante?: TypographyVariant;
  color?: string;
  alineacion?: TextStyle['textAlign'];
  estilo?: StyleProp<TextStyle>;
  lineas?: number;
  children: ReactNode;
  accessibilityRole?: 'header' | 'text' | 'alert';
  testID?: string;
}

export function Texto({ variante = 'bodyMd', color = colors.onSurface, alineacion, estilo, lineas, children, accessibilityRole, testID }: PropsTexto) {
  return (
    <Text
      testID={testID}
      accessibilityRole={accessibilityRole}
      numberOfLines={lineas}
      style={[typography[variante], { color, textAlign: alineacion }, estilo]}>
      {children}
    </Text>
  );
}

/* ------------------------------- Botón ------------------------------- */

type VarianteBoton = 'primario' | 'secundario' | 'exito' | 'texto' | 'textoPeligro' | 'peligro' | 'neutro';

interface PropsBoton {
  titulo: string;
  onPress: () => void;
  variante?: VarianteBoton;
  icono?: NombreIcono;
  iconoFinal?: NombreIcono;
  cargando?: boolean;
  deshabilitado?: boolean;
  estilo?: StyleProp<ViewStyle>;
  compacto?: boolean;
  testID?: string;
  accessibilityHint?: string;
}

const ESTILO_BOTON: Record<VarianteBoton, { fondo: string; texto: string; borde: string }> = {
  primario: { fondo: colors.primaryContainer, texto: colors.onPrimary, borde: colors.primaryContainer },
  secundario: { fondo: colors.surfaceContainerLowest, texto: colors.primary, borde: colors.primary },
  exito: { fondo: colors.success, texto: colors.onPrimary, borde: colors.success },
  texto: { fondo: 'transparent', texto: colors.primary, borde: 'transparent' },
  textoPeligro: { fondo: 'transparent', texto: colors.error, borde: 'transparent' },
  peligro: { fondo: colors.surfaceContainerLowest, texto: colors.error, borde: colors.error },
  neutro: { fondo: colors.surfaceContainerHigh, texto: colors.onSurface, borde: colors.outlineVariant },
};

export function Boton({ titulo, onPress, variante = 'primario', icono, iconoFinal, cargando, deshabilitado, estilo, compacto, testID, accessibilityHint }: PropsBoton) {
  const paleta = ESTILO_BOTON[variante];
  const inactivo = deshabilitado || cargando;
  return (
    <Pressable
      testID={testID}
      accessibilityRole="button"
      accessibilityLabel={titulo}
      accessibilityHint={accessibilityHint}
      accessibilityState={{ disabled: inactivo, busy: cargando }}
      disabled={inactivo}
      onPress={onPress}
      style={({ pressed }) => [
        estilos.boton,
        compacto && estilos.botonCompacto,
        { backgroundColor: paleta.fondo, borderColor: paleta.borde, opacity: inactivo ? 0.55 : pressed ? 0.85 : 1 },
        (variante === 'primario' || variante === 'exito') && !inactivo && elevation.level1,
        estilo,
      ]}>
      {cargando ? (
        <ActivityIndicator color={paleta.texto} />
      ) : (
        <View style={estilos.filaCentrada}>
          {icono ? <Icono nombre={icono} color={paleta.texto} tamano={20} /> : null}
          <Text style={[typography.labelMd, estilos.textoBoton, { color: paleta.texto }]} numberOfLines={1}>
            {titulo}
          </Text>
          {iconoFinal ? <Icono nombre={iconoFinal} color={paleta.texto} tamano={20} /> : null}
        </View>
      )}
    </Pressable>
  );
}

/* ---------------------------- Campo de texto --------------------------- */

interface PropsCampo extends Omit<TextInputProps, 'style'> {
  etiqueta: string;
  icono?: NombreIcono;
  error?: string;
  secreto?: boolean;
  accionEtiqueta?: { texto: string; onPress: () => void };
}

export function CampoTexto({ etiqueta, icono, error, secreto, accionEtiqueta, ...resto }: PropsCampo) {
  const [enfocado, setEnfocado] = useState(false);
  const [visible, setVisible] = useState(false);
  return (
    <View style={estilos.campo}>
      <View style={estilos.filaEntre}>
        <Texto variante="labelMd">{etiqueta}</Texto>
        {accionEtiqueta ? (
          <Pressable accessibilityRole="link" onPress={accionEtiqueta.onPress} hitSlop={8}>
            <Texto variante="labelMd" color={colors.primary}>
              {accionEtiqueta.texto}
            </Texto>
          </Pressable>
        ) : null}
      </View>
      <View
        style={[
          estilos.cajaCampo,
          enfocado && { borderColor: colors.primaryContainer, borderWidth: 2 },
          error ? { borderColor: colors.error } : null,
        ]}>
        {icono ? <Icono nombre={icono} color={colors.secondary} /> : null}
        <TextInput
          accessibilityLabel={etiqueta}
          placeholderTextColor={colors.outline}
          secureTextEntry={secreto && !visible}
          onFocus={(e) => {
            setEnfocado(true);
            resto.onFocus?.(e);
          }}
          onBlur={(e) => {
            setEnfocado(false);
            resto.onBlur?.(e);
          }}
          style={estilos.input}
          {...resto}
        />
        {secreto ? (
          <Pressable
            accessibilityRole="button"
            accessibilityLabel={visible ? 'Ocultar contraseña' : 'Mostrar contraseña'}
            accessibilityState={{ checked: visible }}
            onPress={() => setVisible((v) => !v)}
            // Ícono de 24 dp + 12 por lado = 48 dp de área táctil (MOB-010).
            hitSlop={12}>
            <Icono nombre={visible ? 'visibility-off' : 'visibility'} color={colors.secondary} />
          </Pressable>
        ) : null}
      </View>
      {error ? (
        <Texto variante="labelSm" color={colors.error} accessibilityRole="alert">
          {error}
        </Texto>
      ) : null}
    </View>
  );
}

/* ------------------------- Tarjetas, chips, etc. ------------------------- */

export function Tarjeta({ children, estilo, testID }: { children: ReactNode; estilo?: StyleProp<ViewStyle>; testID?: string }) {
  return (
    <View testID={testID} style={[estilos.tarjeta, estilo]}>
      {children}
    </View>
  );
}

export function Chip({ texto, icono, seleccionado, onPress, deshabilitado }: { texto: string; icono?: NombreIcono; seleccionado?: boolean; onPress?: () => void; deshabilitado?: boolean }) {
  const color = seleccionado ? colors.onPrimary : colors.onSurface;
  return (
    <Pressable
      accessibilityRole="radio"
      accessibilityState={{ selected: seleccionado, disabled: deshabilitado }}
      accessibilityLabel={texto}
      disabled={deshabilitado}
      onPress={onPress}
      style={[
        estilos.chip,
        seleccionado ? { backgroundColor: colors.primaryContainer, borderColor: colors.primaryContainer } : null,
        deshabilitado && { opacity: 0.5 },
      ]}>
      {icono ? <Icono nombre={icono} color={color} tamano={18} /> : null}
      <Text style={[typography.labelMd, { color }]}>{texto}</Text>
    </Pressable>
  );
}

export function Insignia({ texto, tono = 'neutro' }: { texto: string; tono?: 'neutro' | 'exito' | 'alerta' | 'error' | 'info' | 'marca' }) {
  const paleta = {
    neutro: [colors.surfaceContainerHigh, colors.onSurface],
    exito: [colors.successContainer, colors.successStrong],
    alerta: [colors.warningContainer, colors.warning],
    error: [colors.errorContainer, colors.onErrorContainer],
    info: [colors.infoContainer, colors.info],
    marca: [colors.primaryFixed, colors.primary],
  }[tono];
  return (
    <View style={[estilos.insignia, { backgroundColor: paleta[0] }]}>
      <Text style={[typography.labelSm, { color: paleta[1] }]}>{texto}</Text>
    </View>
  );
}

export function Avatar({ texto, tamano = 56, destacado }: { texto: string; tamano?: number; destacado?: boolean }) {
  return (
    <View
      accessibilityElementsHidden
      importantForAccessibility="no"
      style={[
        estilos.avatar,
        { width: tamano, height: tamano, borderRadius: tamano / 2 },
        destacado && { borderWidth: 2, borderColor: colors.primaryContainer },
      ]}>
      <Text style={{ fontFamily: fonts.semibold, fontSize: tamano * 0.36, color: colors.onSurfaceVariant }}>{texto}</Text>
    </View>
  );
}

/** Logo "LH" de la marca (reproducción nativa del logo de los diseños). */
export function Logo({ tamano = 88 }: { tamano?: number }) {
  return (
    <View
      accessibilityRole="image"
      accessibilityLabel="Remisería LH"
      style={[estilos.logo, { width: tamano, height: tamano, borderRadius: tamano * 0.22 }]}>
      <Text style={{ fontFamily: fonts.bold, fontStyle: 'italic', fontSize: tamano * 0.42, color: colors.white, letterSpacing: -1 }}>
        LH
      </Text>
    </View>
  );
}

export function Separador({ estilo }: { estilo?: StyleProp<ViewStyle> }) {
  return <View style={[estilos.separador, estilo]} />;
}

export function FilaDato({ etiqueta, valor, fuerte }: { etiqueta: string; valor: ReactNode; fuerte?: boolean }) {
  return (
    <View style={estilos.filaDato}>
      <Texto color={colors.onSurfaceVariant}>{etiqueta}</Texto>
      {typeof valor === 'string' ? (
        <Texto variante={fuerte ? 'headlineSm' : 'bodyMd'} estilo={{ flexShrink: 1 }} alineacion="right">
          {valor}
        </Texto>
      ) : (
        valor
      )}
    </View>
  );
}

/** Origen (círculo) y destino (cuadrado) como en las referencias. */
export function Recorrido({ origen, destino }: { origen: string; destino: string }) {
  return (
    <View style={{ gap: spacing.sm }}>
      <View style={estilos.filaRecorrido}>
        <View style={estilos.marcaOrigen} />
        <View style={{ flex: 1 }}>
          <Texto variante="labelSm" color={colors.onSurfaceVariant}>
            Origen
          </Texto>
          <Texto lineas={2}>{origen}</Texto>
        </View>
      </View>
      <View style={estilos.filaRecorrido}>
        <View style={estilos.marcaDestino} />
        <View style={{ flex: 1 }}>
          <Texto variante="labelSm" color={colors.onSurfaceVariant}>
            Destino
          </Texto>
          <Texto lineas={2}>{destino}</Texto>
        </View>
      </View>
    </View>
  );
}

export const estilos = StyleSheet.create({
  boton: {
    minHeight: spacing.touchTarget,
    borderRadius: radius.md,
    borderWidth: 1.5,
    paddingHorizontal: spacing.lg,
    alignItems: 'center',
    justifyContent: 'center',
  },
  botonCompacto: { minHeight: 40, paddingHorizontal: spacing.md },
  textoBoton: { fontSize: 16 },
  filaCentrada: { flexDirection: 'row', alignItems: 'center', justifyContent: 'center', gap: spacing.sm },
  filaEntre: { flexDirection: 'row', alignItems: 'center', justifyContent: 'space-between', gap: spacing.sm },
  campo: { gap: spacing.sm },
  cajaCampo: {
    minHeight: 56,
    borderRadius: radius.md,
    borderWidth: 1,
    borderColor: colors.outlineVariant,
    backgroundColor: colors.surfaceContainerLowest,
    paddingHorizontal: spacing.md,
    flexDirection: 'row',
    alignItems: 'center',
    gap: spacing.sm,
  },
  input: { flex: 1, minHeight: 48, color: colors.onSurface, fontFamily: fonts.regular, fontSize: 16 },
  tarjeta: {
    backgroundColor: colors.surfaceContainerLowest,
    borderRadius: radius.xl,
    borderWidth: 1,
    borderColor: colors.divider,
    padding: spacing.lg,
    gap: spacing.md,
    ...elevation.level1,
  },
  chip: {
    minHeight: 44,
    paddingHorizontal: spacing.lg,
    borderRadius: radius.full,
    borderWidth: 1,
    borderColor: colors.outlineVariant,
    backgroundColor: colors.surfaceContainerLowest,
    flexDirection: 'row',
    alignItems: 'center',
    gap: spacing.sm,
  },
  insignia: { alignSelf: 'flex-start', borderRadius: radius.full, paddingHorizontal: spacing.md, paddingVertical: spacing.xs },
  avatar: { backgroundColor: colors.surfaceContainerHighest, alignItems: 'center', justifyContent: 'center' },
  logo: { backgroundColor: colors.primaryContainer, alignItems: 'center', justifyContent: 'center', ...elevation.level1 },
  separador: { height: 1, backgroundColor: colors.divider },
  filaDato: { flexDirection: 'row', justifyContent: 'space-between', alignItems: 'center', gap: spacing.md },
  filaRecorrido: { flexDirection: 'row', alignItems: 'center', gap: spacing.md },
  marcaOrigen: { width: 14, height: 14, borderRadius: 7, borderWidth: 4, borderColor: colors.black, backgroundColor: colors.white },
  marcaDestino: { width: 12, height: 12, backgroundColor: colors.primaryContainer },
});
