import { Pressable, StyleSheet, View } from 'react-native';

import { Avatar, Icono, Insignia, Recorrido, Texto } from '@/components/ui';
import { colors, radius, spacing } from '@/theme/tokens';
import type { EstadoViaje, Viaje } from '@/types/api';
import {
  descripcionVehiculo,
  direccionDestino,
  direccionOrigen,
  ETIQUETA_ESTADO_PAGO,
  ETIQUETA_ESTADO_VIAJE,
  ETIQUETA_METODO_PAGO,
  formatearFechaHora,
  formatearMonto,
  importeDelViaje,
  iniciales,
  nombreCompleto,
} from '@/utils/formato';

const TONO_ESTADO: Record<EstadoViaje, 'neutro' | 'exito' | 'alerta' | 'error' | 'info' | 'marca'> = {
  reservado: 'info',
  solicitado: 'alerta',
  aceptado: 'alerta',
  en_curso: 'marca',
  finalizado: 'exito',
  cancelado: 'neutro',
};

export function InsigniaEstado({ estado }: { estado: EstadoViaje }) {
  return <Insignia texto={ETIQUETA_ESTADO_VIAJE[estado]} tono={TONO_ESTADO[estado]} />;
}

/** Fila del historial: fecha, recorrido, estado, precio y medio de pago. */
export function FilaViaje({ viaje, onPress }: { viaje: Viaje; onPress: () => void }) {
  const importe = importeDelViaje(viaje);
  return (
    <Pressable
      accessibilityRole="button"
      accessibilityLabel={`Viaje del ${formatearFechaHora(viaje.fecha_viaje)}, ${ETIQUETA_ESTADO_VIAJE[viaje.estado]}`}
      onPress={onPress}
      style={({ pressed }) => [estilos.fila, pressed && { backgroundColor: colors.surfaceContainerLow }]}>
      <View style={estilos.cabecera}>
        <Texto variante="labelMd" color={colors.onSurfaceVariant}>
          {viaje.tipo === 'programado' ? 'Reserva · ' : ''}
          {formatearFechaHora(viaje.fecha_viaje)}
        </Texto>
        <InsigniaEstado estado={viaje.estado} />
      </View>
      <Recorrido origen={direccionOrigen(viaje)} destino={direccionDestino(viaje)} />
      <View style={estilos.cabecera}>
        <Texto variante="labelSm" color={colors.onSurfaceVariant}>
          {viaje.metodo_pago ? ETIQUETA_METODO_PAGO[viaje.metodo_pago] : 'Sin medio de pago'}
          {viaje.pago?.estado ? ` · ${ETIQUETA_ESTADO_PAGO[viaje.pago.estado]}` : ''}
        </Texto>
        <Texto variante="labelMd">{formatearMonto(importe)}</Texto>
      </View>
    </Pressable>
  );
}

/** Tarjeta del conductor asignado (referencia: seguimiento_del_viaje). */
export function TarjetaConductor({ viaje, onChat, sinLeer = 0 }: { viaje: Viaje; onChat?: () => void; sinLeer?: number }) {
  const persona = viaje.conductor?.persona;
  const vehiculo = viaje.vehiculo;
  return (
    <View style={{ gap: spacing.md }}>
      <View style={estilos.conductor}>
        <Avatar texto={iniciales(persona?.nombre, persona?.apellido)} destacado />
        <View style={{ flex: 1 }}>
          <Texto variante="headlineSm" lineas={1}>
            {nombreCompleto(persona)}
          </Texto>
          {viaje.conductor?.calificacion ? (
            <View style={{ flexDirection: 'row', alignItems: 'center', gap: spacing.xs }}>
              <Icono nombre="star" tamano={18} color={colors.star} />
              <Texto variante="labelMd">{Number(viaje.conductor.calificacion).toFixed(1)}</Texto>
            </View>
          ) : (
            <Texto variante="labelSm" color={colors.onSurfaceVariant}>
              Sin calificaciones todavía
            </Texto>
          )}
        </View>
        {onChat ? (
          <Pressable accessibilityRole="button" accessibilityLabel={sinLeer ? `Chat, ${sinLeer} mensajes nuevos` : 'Chat con el conductor'} onPress={onChat} style={estilos.botonChat}>
            <Icono nombre="chat" color={colors.white} />
            {sinLeer > 0 ? (
              <View style={estilos.burbuja}>
                <Texto variante="labelSm" color={colors.white}>
                  {sinLeer > 9 ? '9+' : sinLeer}
                </Texto>
              </View>
            ) : null}
          </Pressable>
        ) : null}
      </View>
      {vehiculo ? (
        <View style={estilos.conductor}>
          <View style={estilos.iconoVehiculo}>
            <Icono nombre="local-taxi" color={colors.secondary} />
          </View>
          <View style={{ flex: 1, gap: spacing.xs }}>
            <Texto variante="bodyLg">{descripcionVehiculo(vehiculo)}</Texto>
            {vehiculo.patente ? (
              <View style={estilos.patente}>
                <Texto variante="labelMd" estilo={{ letterSpacing: 2 }}>
                  {vehiculo.patente.toUpperCase()}
                </Texto>
              </View>
            ) : null}
          </View>
        </View>
      ) : null}
    </View>
  );
}

const estilos = StyleSheet.create({
  fila: {
    padding: spacing.lg,
    gap: spacing.md,
    backgroundColor: colors.surfaceContainerLowest,
    borderRadius: radius.xl,
    borderWidth: 1,
    borderColor: colors.divider,
  },
  cabecera: { flexDirection: 'row', alignItems: 'center', justifyContent: 'space-between', gap: spacing.sm },
  conductor: { flexDirection: 'row', alignItems: 'center', gap: spacing.md },
  botonChat: {
    width: 56,
    height: 56,
    borderRadius: 28,
    backgroundColor: colors.primaryContainer,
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
    backgroundColor: colors.onSurface,
    alignItems: 'center',
    justifyContent: 'center',
    paddingHorizontal: 4,
  },
  iconoVehiculo: {
    width: 48,
    height: 48,
    borderRadius: radius.md,
    backgroundColor: colors.surfaceContainerHigh,
    alignItems: 'center',
    justifyContent: 'center',
  },
  patente: {
    alignSelf: 'flex-start',
    backgroundColor: colors.surfaceContainerHigh,
    borderRadius: radius.sm,
    paddingHorizontal: spacing.sm,
    paddingVertical: spacing.xxs,
  },
});
