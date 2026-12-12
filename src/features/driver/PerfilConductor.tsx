import { useQuery } from '@tanstack/react-query';
import { router, type Href } from 'expo-router';
import { useState } from 'react';
import { Pressable, StyleSheet, View } from 'react-native';

import { useDialogo } from '@/components/dialogo';
import { Encabezado, Pantalla } from '@/components/layout';
import { Boton, Icono, Separador, Texto, type NombreIcono } from '@/components/ui';
import { useCuenta, useSesion } from '@/features/auth/session';
import { viajes } from '@/services/api/endpoints';
import { colors, elevation, fonts, radius, spacing } from '@/theme/tokens';
import { formatearMonto, iniciales, nombreCompleto } from '@/utils/formato';

import { useResumenDia } from './useResumenDia';

/**
 * Perfil del chofer (referencia: DiseñoChofer/perfil_del_conductor_funcional).
 * Del diseño se omiten "Tiempo activo" y "km" del turno (el backend no los
 * registra por conductor) y "Documentos", "Reportes de ganancias" y
 * "Soporte" (no hay endpoints ni contenidos; ver BK-04 y BK-15).
 */
export function PerfilConductor() {
  const cuenta = useCuenta();
  const { cerrarSesion } = useSesion();
  const { confirmar } = useDialogo();
  const [saliendo, setSaliendo] = useState(false);
  const resumen = useResumenDia();
  const finalizados = useQuery({
    queryKey: ['viajes', 'total-finalizados'],
    queryFn: () => viajes.listar({ estado: 'finalizado', per_page: 1 }),
  });

  const enServicio = Boolean(cuenta.conductor?.en_servicio);
  const vehiculo = cuenta.conductor?.vehiculo;
  const calificacion = cuenta.conductor?.calificacion ? Number(cuenta.conductor.calificacion).toFixed(2) : null;

  const salir = async () => {
    const confirmado = await confirmar({
      titulo: 'Cerrar sesión',
      mensaje: 'Vas a dejar de recibir viajes y de compartir tu ubicación.',
      icono: 'logout',
      tono: 'peligro',
      textoConfirmar: 'Cerrar sesión',
    });
    if (!confirmado) return;
    setSaliendo(true);
    await cerrarSesion();
  };

  const opciones: { icono: NombreIcono; texto: string; destino: Href }[] = [
    { icono: 'person-outline', texto: 'Mis datos personales', destino: '/conductor/datos' },
    { icono: 'history', texto: 'Historial de viajes', destino: '/conductor/viajes' },
  ];

  return (
    <Pantalla encabezado={<Encabezado titulo="Mi perfil" alVolver={undefined} />} bordes={['top']}>
      <View style={estilos.cabecera}>
        <View style={estilos.avatar} accessibilityElementsHidden importantForAccessibility="no">
          <Texto variante="displayLg" color={colors.primaryContainer} estilo={{ fontFamily: fonts.bold }}>
            {iniciales(cuenta.persona.nombre, cuenta.persona.apellido)}
          </Texto>
        </View>
        <View style={{ flex: 1, gap: spacing.xs }}>
          <Texto variante="headlineMdMobile" lineas={2}>
            {nombreCompleto(cuenta.persona)}
          </Texto>
          <View style={estilos.fila}>
            <Icono nombre="star" tamano={18} color={colors.star} />
            <Texto variante="labelMd" color={colors.primaryContainer} estilo={{ fontSize: 16 }}>
              {calificacion ?? 'Sin calificación'}
              {finalizados.data ? ` • ${finalizados.data.total} viajes` : ''}
            </Texto>
          </View>
          <View style={[estilos.pildora, { backgroundColor: enServicio ? colors.successContainer : colors.surfaceContainerHigh }]}>
            <Icono nombre={enServicio ? 'lock-open' : 'lock-outline'} tamano={14} color={enServicio ? colors.successStrong : colors.secondary} />
            <Texto variante="labelSm" color={enServicio ? colors.successStrong : colors.secondary}>
              {enServicio ? 'En servicio · Aceptando viajes' : 'Fuera de servicio'}
            </Texto>
          </View>
        </View>
      </View>

      <View style={estilos.tarjeta}>
        <Texto variante="labelSm" color={colors.primaryContainer} estilo={{ fontFamily: fonts.bold, letterSpacing: 1 }}>
          VEHÍCULO
        </Texto>
        {vehiculo ? (
          <View style={estilos.filaEntre}>
            <View style={{ flex: 1, gap: spacing.xxs }}>
              <Texto variante="headlineSm" lineas={1}>
                {[vehiculo.marca?.nombre, vehiculo.modelo].filter(Boolean).join(' ') || 'Vehículo'}
              </Texto>
              <Texto color={colors.onSurfaceVariant}>{[vehiculo.color, vehiculo.anio].filter(Boolean).join(' · ') || '—'}</Texto>
            </View>
            {vehiculo.patente ? (
              <View style={estilos.patente}>
                <Texto variante="labelMd" estilo={{ letterSpacing: 2, fontSize: 16 }}>
                  {vehiculo.patente.toUpperCase()}
                </Texto>
              </View>
            ) : null}
          </View>
        ) : (
          <Texto color={colors.onSurfaceVariant}>No tenés un vehículo asignado. Lo asigna la central.</Texto>
        )}
      </View>

      <Texto variante="headlineSm">Hoy</Texto>
      <View style={{ flexDirection: 'row', gap: spacing.md }}>
        <Indicador icono="attach-money" valor={resumen.data ? formatearMonto(resumen.data.facturado).replace(',00', '') : '—'} etiqueta="Facturado" />
        <Indicador icono="local-taxi" valor={resumen.data ? String(resumen.data.viajes) : '—'} etiqueta="Viajes" />
      </View>

      <Texto variante="headlineSm">Gestión</Texto>
      <View style={estilos.menu}>
        {opciones.map((o, i) => (
          <View key={o.texto}>
            {i > 0 ? <Separador /> : null}
            <Pressable accessibilityRole="button" onPress={() => router.push(o.destino)} style={({ pressed }) => [estilos.opcion, pressed && { backgroundColor: colors.surfaceContainerLow }]}>
              <View style={estilos.circuloIcono}>
                <Icono nombre={o.icono} color={colors.primaryContainer} />
              </View>
              <Texto variante="bodyLg" estilo={{ flex: 1 }}>
                {o.texto}
              </Texto>
              <Icono nombre="chevron-right" color={colors.onSurfaceVariant} />
            </Pressable>
          </View>
        ))}
      </View>

      <Boton titulo="Cerrar sesión" icono="logout" variante="secundario" onPress={() => void salir()} cargando={saliendo} />
    </Pantalla>
  );
}

function Indicador({ icono, valor, etiqueta }: { icono: NombreIcono; valor: string; etiqueta: string }) {
  return (
    <View style={[estilos.tarjeta, estilos.indicador]} accessible accessibilityLabel={`${etiqueta}: ${valor}`}>
      <View style={estilos.circuloIcono}>
        <Icono nombre={icono} color={colors.primaryContainer} />
      </View>
      <View style={{ flex: 1 }}>
        <Texto variante="labelMd" estilo={{ fontSize: 16 }} lineas={1}>
          {valor}
        </Texto>
        <Texto variante="labelSm" color={colors.onSurfaceVariant}>
          {etiqueta}
        </Texto>
      </View>
    </View>
  );
}

const estilos = StyleSheet.create({
  cabecera: { flexDirection: 'row', alignItems: 'center', gap: spacing.lg },
  avatar: {
    width: 104,
    height: 104,
    borderRadius: 52,
    backgroundColor: colors.primaryFixed,
    alignItems: 'center',
    justifyContent: 'center',
  },
  fila: { flexDirection: 'row', alignItems: 'center', gap: spacing.xs },
  filaEntre: { flexDirection: 'row', alignItems: 'center', justifyContent: 'space-between', gap: spacing.md },
  pildora: {
    alignSelf: 'flex-start',
    flexDirection: 'row',
    alignItems: 'center',
    gap: spacing.xs,
    paddingHorizontal: spacing.md,
    paddingVertical: spacing.xs,
    borderRadius: radius.full,
  },
  tarjeta: {
    gap: spacing.sm,
    padding: spacing.lg,
    borderRadius: radius.xl,
    borderWidth: 1,
    borderColor: colors.divider,
    backgroundColor: colors.surfaceContainerLowest,
    ...elevation.level1,
  },
  patente: {
    paddingHorizontal: spacing.md,
    paddingVertical: spacing.sm,
    borderRadius: radius.md,
    backgroundColor: colors.surfaceContainerHigh,
  },
  indicador: { flex: 1, flexDirection: 'row', alignItems: 'center', gap: spacing.md },
  circuloIcono: {
    width: 44,
    height: 44,
    borderRadius: 22,
    backgroundColor: colors.primaryFixed,
    alignItems: 'center',
    justifyContent: 'center',
  },
  menu: {
    borderRadius: radius.xl,
    borderWidth: 1,
    borderColor: colors.divider,
    backgroundColor: colors.surfaceContainerLowest,
    overflow: 'hidden',
  },
  opcion: { minHeight: 64, flexDirection: 'row', alignItems: 'center', gap: spacing.md, paddingHorizontal: spacing.lg },
});
