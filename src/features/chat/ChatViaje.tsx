import { useQuery, useQueryClient } from '@tanstack/react-query';
import { useLocalSearchParams } from 'expo-router';
import { useEffect, useRef, useState } from 'react';
import { FlatList, Pressable, StyleSheet, TextInput, View } from 'react-native';

import { claves } from '@/app-config/queryClient';
import { Aviso, Cargando, Encabezado, Pantalla, VistaError, VistaVacia } from '@/components/layout';
import { Avatar, Icono, Texto } from '@/components/ui';
import { useCuenta } from '@/features/auth/session';
import { chatHabilitado } from '@/features/trips/reglas';
import { marcarRecibidosComoLeidos } from '@/features/trips/useViajeEnVivo';
import { mensajeDeError } from '@/services/api/client';
import { mensajes as apiMensajes, viajes } from '@/services/api/endpoints';
import { useAlReconectar, useEventoCanal } from '@/services/realtime/realtime';
import { colors, fonts, radius, spacing } from '@/theme/tokens';
import type { EventoMensajeNuevo, Mensaje, Viaje } from '@/types/api';
import { descripcionVehiculo, formatearHora, iniciales, nombreCompleto } from '@/utils/formato';

const MAXIMO = 1000;

/**
 * Chat del viaje entre pasajero y conductor.
 * Historial: `GET /viajes/{id}/mensajes`; envío: `POST`; lectura:
 * `PATCH .../marcar-leidos`; tiempo real: `mensaje.nuevo` en
 * `private-viaje.{id}`. El backend solo admite mensajes con el viaje
 * aceptado o en curso y solo entre sus participantes (403 si no).
 */
export function ChatViaje() {
  const { id } = useLocalSearchParams<{ id: string }>();
  const viajeId = Number(id);
  const cuenta = useCuenta();
  const yo = cuenta.persona.id;
  const queryClient = useQueryClient();
  const lista = useRef<FlatList<Mensaje>>(null);
  const [texto, setTexto] = useState('');
  const [enviando, setEnviando] = useState(false);
  const [errorEnvio, setErrorEnvio] = useState<string | null>(null);

  const viaje = useQuery({ queryKey: claves.viaje(viajeId), queryFn: () => viajes.ver(viajeId) });
  const historial = useQuery({ queryKey: claves.mensajes(viajeId), queryFn: () => apiMensajes.listar(viajeId) });

  const marcarLeidos = () => {
    // También en la caché: la pantalla del viaje cuenta los no leídos desde este historial.
    queryClient.setQueryData<Mensaje[]>(claves.mensajes(viajeId), (actuales) => marcarRecibidosComoLeidos(actuales, yo));
    void apiMensajes.marcarLeidos(viajeId).catch(() => undefined);
  };

  useEffect(() => {
    if (historial.data?.some((m) => m.receptor_persona_id === yo && !m.leido)) marcarLeidos();
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [historial.data]);

  useEventoCanal<EventoMensajeNuevo>(viaje.data ? `viaje.${viajeId}` : null, 'mensaje.nuevo', (evento) => {
    queryClient.setQueryData<Mensaje[]>(claves.mensajes(viajeId), (actuales = []) =>
      actuales.some((m) => m.id === evento.id) ? actuales : [...actuales, { ...evento }],
    );
    if (evento.receptor_persona_id === yo) marcarLeidos();
  });
  useEventoCanal(viaje.data ? `viaje.${viajeId}` : null, 'viaje.estado', () => {
    void queryClient.invalidateQueries({ queryKey: claves.viaje(viajeId) });
  });
  useAlReconectar(() => {
    void historial.refetch();
    void viaje.refetch();
  });

  const enviar = async () => {
    const contenido = texto.trim();
    if (!contenido || enviando) return;
    setEnviando(true);
    setErrorEnvio(null);
    try {
      const nuevo = await apiMensajes.enviar(viajeId, contenido);
      queryClient.setQueryData<Mensaje[]>(claves.mensajes(viajeId), (actuales = []) =>
        actuales.some((m) => m.id === nuevo.id) ? actuales : [...actuales, nuevo],
      );
      setTexto('');
    } catch (e) {
      // Se conserva el texto para reintentar.
      setErrorEnvio(mensajeDeError(e, 'No se pudo enviar el mensaje.'));
    } finally {
      setEnviando(false);
    }
  };

  const datosViaje: Viaje | undefined = viaje.data;
  const contraparte = cuenta.rol === 'cliente' ? datosViaje?.conductor?.persona : datosViaje?.cliente?.persona;
  const vehiculo = datosViaje?.vehiculo;
  const habilitado = datosViaje ? chatHabilitado(datosViaje) : false;

  const encabezado = (
    <Encabezado
      titulo={contraparte ? nombreCompleto(contraparte) : 'Chat'}
      subtitulo={cuenta.rol === 'cliente' && vehiculo ? [descripcionVehiculo({ ...vehiculo, color: null }), vehiculo.patente?.toUpperCase()].filter(Boolean).join(' - ') : undefined}
      derecha={contraparte ? <View style={{ paddingRight: spacing.sm }}><Avatar texto={iniciales(contraparte.nombre, contraparte.apellido)} tamano={40} /></View> : undefined}
    />
  );

  if (historial.isLoading || viaje.isLoading) return <Pantalla encabezado={encabezado}><Cargando /></Pantalla>;
  if (historial.error || viaje.error) {
    return (
      <Pantalla encabezado={encabezado}>
        <VistaError error={historial.error ?? viaje.error} alReintentar={() => { void historial.refetch(); void viaje.refetch(); }} />
      </Pantalla>
    );
  }

  const datos = historial.data ?? [];

  return (
    <Pantalla
      desplazable={false}
      encabezado={encabezado}
      pie={
        habilitado ? (
          <View style={{ gap: spacing.xs }}>
            {errorEnvio ? <Aviso icono="error-outline" tono="error" texto={errorEnvio} /> : null}
            <View style={estilos.filaEnvio}>
              <TextInput
                value={texto}
                onChangeText={setTexto}
                placeholder="Escribí un mensaje…"
                placeholderTextColor={colors.outline}
                maxLength={MAXIMO}
                multiline
                accessibilityLabel="Mensaje"
                style={estilos.entrada}
                testID="chat-entrada"
              />
              <Pressable
                accessibilityRole="button"
                accessibilityLabel="Enviar mensaje"
                accessibilityState={{ disabled: !texto.trim() || enviando, busy: enviando }}
                disabled={!texto.trim() || enviando}
                onPress={enviar}
                style={[estilos.botonEnviar, (!texto.trim() || enviando) && { opacity: 0.5 }]}
                testID="chat-enviar">
                <Icono nombre="send" color={colors.white} />
              </Pressable>
            </View>
          </View>
        ) : (
          <Texto variante="labelSm" color={colors.onSurfaceVariant} alineacion="center">
            El chat está disponible mientras el viaje está aceptado o en curso.
          </Texto>
        )
      }>
      <FlatList
        ref={lista}
        data={datos}
        keyExtractor={(m) => String(m.id)}
        contentContainerStyle={{ padding: spacing.margin, gap: spacing.md, flexGrow: 1 }}
        onContentSizeChange={() => lista.current?.scrollToEnd({ animated: true })}
        ListEmptyComponent={<VistaVacia icono="chat-bubble-outline" titulo="Sin mensajes" texto="Escribile para coordinar el encuentro." />}
        renderItem={({ item }) => <Burbuja mensaje={item} propio={item.emisor_persona_id === yo} />}
      />
    </Pantalla>
  );
}

function Burbuja({ mensaje, propio }: { mensaje: Mensaje; propio: boolean }) {
  return (
    <View style={{ alignItems: propio ? 'flex-end' : 'flex-start', gap: spacing.xs }}>
      <View style={[estilos.burbuja, propio ? estilos.propia : estilos.ajena]}>
        <Texto color={propio ? colors.onPrimary : colors.onSurface}>{mensaje.contenido}</Texto>
      </View>
      <View style={{ flexDirection: 'row', alignItems: 'center', gap: spacing.xs }}>
        <Texto variante="labelSm" color={colors.onSurfaceVariant}>
          {formatearHora(mensaje.created_at)}
        </Texto>
        {propio ? <Icono nombre={mensaje.leido ? 'done-all' : 'done'} tamano={16} color={colors.primary} /> : null}
      </View>
    </View>
  );
}

const estilos = StyleSheet.create({
  burbuja: { maxWidth: '80%', paddingHorizontal: spacing.lg, paddingVertical: spacing.md, borderRadius: radius.xl },
  propia: { backgroundColor: colors.primaryContainer, borderBottomRightRadius: radius.sm },
  ajena: { backgroundColor: colors.surfaceContainerHigh, borderBottomLeftRadius: radius.sm },
  filaEnvio: { flexDirection: 'row', alignItems: 'flex-end', gap: spacing.sm },
  entrada: {
    flex: 1,
    minHeight: 48,
    maxHeight: 120,
    borderRadius: radius.xxl,
    borderWidth: 1,
    borderColor: colors.outlineVariant,
    backgroundColor: colors.surfaceContainerLow,
    paddingHorizontal: spacing.lg,
    paddingTop: 12,
    paddingBottom: 12,
    fontFamily: fonts.regular,
    fontSize: 16,
    color: colors.onSurface,
  },
  botonEnviar: {
    width: 48,
    height: 48,
    borderRadius: 24,
    backgroundColor: colors.primaryContainer,
    alignItems: 'center',
    justifyContent: 'center',
  },
});
