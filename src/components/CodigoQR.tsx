import crearQR from 'qrcode-generator';
import { View } from 'react-native';

import { colors, radius } from '@/theme/tokens';

/** Margen blanco alrededor del código (zona de silencio de la norma QR). */
const ZONA_SILENCIO = 4;

/**
 * Matriz del código QR (`true` = módulo oscuro) o `null` si el texto no
 * entra en un QR. Corrección de errores "M": tolera ~15 % de daño, suficiente
 * para leerlo desde otra pantalla.
 */
export function matrizQR(texto: string): boolean[][] | null {
  try {
    const qr = crearQR(0, 'M');
    qr.addData(texto, 'Byte');
    qr.make();
    const n = qr.getModuleCount();
    return Array.from({ length: n }, (_, fila) => Array.from({ length: n }, (_, columna) => qr.isDark(fila, columna)));
  } catch {
    return null;
  }
}

/** Agrupa los módulos contiguos del mismo color de una fila: `[oscuro, largo]`. */
export function tramos(fila: boolean[]): [boolean, number][] {
  const resultado: [boolean, number][] = [];
  for (const oscuro of fila) {
    const ultimo = resultado[resultado.length - 1];
    if (ultimo && ultimo[0] === oscuro) ultimo[1] += 1;
    else resultado.push([oscuro, 1]);
  }
  return resultado;
}

/**
 * Código QR dibujado con `View`s (sin dependencias nativas, así funciona en
 * el build de desarrollo existente). Cada fila se dibuja por tramos para no
 * crear una vista por módulo.
 */
export function CodigoQR({ valor, tamano = 240, etiqueta, testID }: { valor: string; tamano?: number; etiqueta: string; testID?: string }) {
  const matriz = matrizQR(valor);
  if (!matriz) return null;

  const modulo = Math.max(1, Math.floor(tamano / (matriz.length + ZONA_SILENCIO * 2)));
  const lado = modulo * matriz.length;

  return (
    <View
      testID={testID}
      accessible
      accessibilityRole="image"
      accessibilityLabel={etiqueta}
      style={{ alignSelf: 'center', padding: modulo * ZONA_SILENCIO, backgroundColor: colors.white, borderRadius: radius.lg }}>
      <View style={{ width: lado, height: lado }}>
        {matriz.map((fila, i) => (
          <View key={i} style={{ flexDirection: 'row', height: modulo }}>
            {tramos(fila).map(([oscuro, largo], j) => (
              <View key={j} style={{ width: largo * modulo, backgroundColor: oscuro ? colors.black : undefined }} />
            ))}
          </View>
        ))}
      </View>
    </View>
  );
}
