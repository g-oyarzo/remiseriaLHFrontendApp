import { useMutation, useQuery, useQueryClient } from '@tanstack/react-query';
import { router } from 'expo-router';
import { View } from 'react-native';

import { claves } from '@/app-config/queryClient';
import { useDialogo } from '@/components/dialogo';
import { Aviso, Cargando, Encabezado, Pantalla, VistaError, VistaVacia } from '@/components/layout';
import { Boton, Icono, Insignia, Tarjeta, Texto } from '@/components/ui';
import { mensajeDeError } from '@/services/api/client';
import { pagos } from '@/services/api/endpoints';
import { colors, spacing } from '@/theme/tokens';
import type { MedioPagoGuardado } from '@/types/api';

import { etiquetaTarjeta } from './mercadoPago';

const TIPO: Record<MedioPagoGuardado['tipo'], string> = {
  credit_card: 'Crédito',
  debit_card: 'Débito',
  prepaid_card: 'Prepaga',
};

/** Tarjetas guardadas en Mercado Pago (`/cliente/medios-pago`). */
export function MediosPago() {
  const queryClient = useQueryClient();
  const configuracion = useQuery({ queryKey: claves.configuracionMp, queryFn: pagos.configuracionMercadoPago });
  const habilitado = Boolean(configuracion.data?.tarjetas_guardadas);
  const medios = useQuery({ queryKey: claves.mediosPago, queryFn: pagos.mediosGuardados, enabled: habilitado });

  const refrescar = () => queryClient.invalidateQueries({ queryKey: claves.mediosPago });
  const predeterminar = useMutation({ mutationFn: pagos.predeterminar, onSettled: refrescar });
  const desvincular = useMutation({ mutationFn: pagos.desvincular, onSettled: refrescar });

  const { confirmar } = useDialogo();
  const confirmarBaja = async (t: MedioPagoGuardado) => {
    const confirmado = await confirmar({
      titulo: 'Eliminar tarjeta',
      mensaje: `¿Querés desvincular ${etiquetaTarjeta(t)}?`,
      icono: 'credit-card-off',
      tono: 'peligro',
      textoConfirmar: 'Eliminar',
    });
    if (confirmado) desvincular.mutate(t.id);
  };

  const encabezado = <Encabezado titulo="Métodos de pago" />;
  if (configuracion.isLoading) return <Pantalla encabezado={encabezado}><Cargando /></Pantalla>;
  if (configuracion.error) return <Pantalla encabezado={encabezado}><VistaError error={configuracion.error} alReintentar={() => configuracion.refetch()} /></Pantalla>;

  if (!habilitado) {
    return (
      <Pantalla encabezado={encabezado}>
        <VistaVacia icono="credit-card-off" titulo="Tarjetas guardadas no disponibles" texto="Podés pagar en efectivo o con el enlace de Mercado Pago al terminar cada viaje." />
      </Pantalla>
    );
  }

  const lista = medios.data ?? [];
  const error = predeterminar.error ?? desvincular.error;

  return (
    <Pantalla
      encabezado={encabezado}
      alRefrescar={() => medios.refetch()}
      refrescando={medios.isRefetching}
      pie={<Boton titulo="Agregar tarjeta" icono="add" onPress={() => router.push('/cliente/nueva-tarjeta')} deshabilitado={lista.length >= 5} />}>
      <Aviso icono="lock" tono="info" texto="Tus tarjetas se guardan en Mercado Pago. La app no guarda el número ni el código de seguridad, que se pide en cada pago." />
      {error ? <Aviso icono="error-outline" tono="error" texto={mensajeDeError(error)} /> : null}
      {lista.length >= 5 ? <Texto variante="labelSm" color={colors.onSurfaceVariant}>Alcanzaste el máximo de 5 tarjetas.</Texto> : null}
      {medios.isLoading ? <Cargando /> : null}
      {medios.error ? <VistaError error={medios.error} alReintentar={() => medios.refetch()} /> : null}
      {medios.isSuccess && !lista.length ? (
        <VistaVacia icono="credit-card" titulo="No tenés tarjetas guardadas" texto="Guardá una para no cargar los datos en cada viaje." />
      ) : null}
      {lista.map((t) => (
        <Tarjeta key={t.id}>
          <View style={{ flexDirection: 'row', alignItems: 'center', gap: spacing.md }}>
            <Icono nombre="credit-card" color={colors.primary} />
            <View style={{ flex: 1 }}>
              <Texto variante="bodyLg">{etiquetaTarjeta(t)}</Texto>
              <Texto variante="labelSm" color={colors.onSurfaceVariant}>
                {TIPO[t.tipo]}
                {t.vencimiento_mes && t.vencimiento_anio ? ` · vence ${String(t.vencimiento_mes).padStart(2, '0')}/${String(t.vencimiento_anio).slice(-2)}` : ''}
                {t.emisor ? ` · ${t.emisor}` : ''}
              </Texto>
            </View>
            {t.predeterminado ? <Insignia texto="Predeterminada" tono="marca" /> : null}
          </View>
          <View style={{ flexDirection: 'row', gap: spacing.sm }}>
            {!t.predeterminado ? (
              <Boton titulo="Usar como predeterminada" variante="texto" compacto onPress={() => predeterminar.mutate(t.id)} cargando={predeterminar.isPending && predeterminar.variables === t.id} estilo={{ flex: 1 }} />
            ) : null}
            <Boton titulo="Eliminar" variante="peligro" compacto icono="delete-outline" onPress={() => void confirmarBaja(t)} cargando={desvincular.isPending && desvincular.variables === t.id} estilo={{ flex: 1 }} />
          </View>
        </Tarjeta>
      ))}
    </Pantalla>
  );
}
