import { useQuery } from '@tanstack/react-query';
import { router, type Href } from 'expo-router';
import { useState } from 'react';
import { Pressable, StyleSheet, View } from 'react-native';

import { useDialogo } from '@/components/dialogo';
import { Encabezado, Pantalla } from '@/components/layout';
import { Avatar, Boton, Icono, Separador, Texto, type NombreIcono } from '@/components/ui';
import { useCuenta, useSesion } from '@/features/auth/session';
import { viajes } from '@/services/api/endpoints';
import { colors, elevation, radius, spacing } from '@/theme/tokens';
import { iniciales, nombreCompleto } from '@/utils/formato';

/**
 * Perfil. Referencia: Diseño/mi_perfil.
 * "Configuración" y "Ayuda / Soporte" del diseño no se muestran: no hay
 * contenidos ni endpoints que los respalden (PENDIENTES.md).
 */
export function Perfil() {
  const cuenta = useCuenta();
  const { cerrarSesion } = useSesion();
  const [saliendo, setSaliendo] = useState(false);
  const esConductor = cuenta.rol === 'conductor';
  const { confirmar } = useDialogo();

  const finalizados = useQuery({
    queryKey: ['viajes', 'total-finalizados'],
    queryFn: () => viajes.listar({ estado: 'finalizado', per_page: 1 }),
  });

  const salir = async () => {
    const confirmado = await confirmar({
      titulo: 'Cerrar sesión',
      mensaje: esConductor ? 'Vas a dejar de recibir viajes y de compartir tu ubicación.' : '¿Querés cerrar la sesión?',
      icono: 'logout',
      tono: 'peligro',
      textoConfirmar: 'Cerrar sesión',
    });
    if (!confirmado) return;
    setSaliendo(true);
    await cerrarSesion();
  };

  const base = esConductor ? '/conductor' : '/cliente';
  const opciones: { icono: NombreIcono; texto: string; destino: Href }[] = [
    { icono: 'person-outline', texto: 'Mis datos personales', destino: `${base}/datos` as Href },
    ...(!esConductor ? [{ icono: 'payments' as NombreIcono, texto: 'Métodos de pago', destino: '/cliente/medios-pago' as Href }] : []),
    { icono: 'history', texto: 'Historial de viajes', destino: `${base}/viajes` as Href },
  ];

  return (
    <Pantalla encabezado={<Encabezado titulo="Mi perfil" alVolver={undefined} />} bordes={['top']}>
      <View style={{ alignItems: 'center', gap: spacing.sm }}>
        <Avatar texto={iniciales(cuenta.persona.nombre, cuenta.persona.apellido)} tamano={104} />
        <Texto variante="headlineSm">{nombreCompleto(cuenta.persona)}</Texto>
        <Texto color={colors.onSurfaceVariant}>{cuenta.email}</Texto>
      </View>

      <View style={estilos.estadisticas}>
        <View style={estilos.estadistica}>
          <Texto variante="labelSm" color={colors.onSurfaceVariant}>
            VIAJES
          </Texto>
          <Texto variante="headlineMd" color={colors.primary}>
            {finalizados.data ? String(finalizados.data.total) : '—'}
          </Texto>
        </View>
        {esConductor ? (
          <>
            <View style={estilos.divisor} />
            <View style={estilos.estadistica}>
              <Texto variante="labelSm" color={colors.onSurfaceVariant}>
                CALIFICACIÓN
              </Texto>
              <View style={{ flexDirection: 'row', alignItems: 'center', gap: spacing.xs }}>
                <Icono nombre="star" color={colors.star} />
                <Texto variante="headlineMd">
                  {cuenta.conductor?.calificacion ? Number(cuenta.conductor.calificacion).toFixed(1) : '—'}
                </Texto>
              </View>
            </View>
          </>
        ) : null}
      </View>

      <View style={estilos.menu}>
        {opciones.map((o, i) => (
          <View key={o.texto}>
            {i > 0 ? <Separador /> : null}
            <Pressable accessibilityRole="button" onPress={() => router.push(o.destino)} style={({ pressed }) => [estilos.opcion, pressed && { backgroundColor: colors.surfaceContainerLow }]}>
              <View style={estilos.iconoOpcion}>
                <Icono nombre={o.icono} color={colors.onSurfaceVariant} />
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

      {/* Solo pasajeros: conductores y administradores no se dan de baja solos. */}
      {!esConductor ? (
        <Boton
          titulo="Eliminar mi cuenta"
          icono="delete-outline"
          variante="textoPeligro"
          onPress={() => router.push('/cliente/eliminar-cuenta' as Href)}
          testID="perfil-eliminar-cuenta"
        />
      ) : null}
    </Pantalla>
  );
}

const estilos = StyleSheet.create({
  estadisticas: {
    flexDirection: 'row',
    borderRadius: radius.xl,
    borderWidth: 1,
    borderColor: colors.outlineVariant,
    backgroundColor: colors.surfaceContainerLowest,
    paddingVertical: spacing.lg,
    ...elevation.level1,
  },
  estadistica: { flex: 1, alignItems: 'center', gap: spacing.xs },
  divisor: { width: 1, backgroundColor: colors.divider },
  menu: {
    borderRadius: radius.xl,
    borderWidth: 1,
    borderColor: colors.divider,
    backgroundColor: colors.surfaceContainerLowest,
    overflow: 'hidden',
  },
  opcion: { minHeight: 64, flexDirection: 'row', alignItems: 'center', gap: spacing.md, paddingHorizontal: spacing.lg },
  iconoOpcion: {
    width: 44,
    height: 44,
    borderRadius: 22,
    backgroundColor: colors.surfaceContainer,
    alignItems: 'center',
    justifyContent: 'center',
  },
});
