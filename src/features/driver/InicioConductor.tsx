import { useMutation, useQuery, useQueryClient } from '@tanstack/react-query';
import { router, useFocusEffect } from 'expo-router';
import { useCallback, useEffect, useRef, useState } from 'react';
import { Linking, Modal, Pressable, StyleSheet, Vibration, View } from 'react-native';

import { claves } from '@/app-config/queryClient';
import { useDialogo } from '@/components/dialogo';
import { Aviso, Pantalla } from '@/components/layout';
import { Boton, Icono, Insignia, Tarjeta, Texto } from '@/components/ui';
import { useCuenta } from '@/features/auth/session';
import { InsigniaEstado } from '@/features/trips/componentes';
import { segundosRestantes } from '@/features/trips/reglas';
import { useViajesActivos } from '@/features/trips/useViajesActivos';
import { esApiError, mensajeDeError } from '@/services/api/client';
import { conductor } from '@/services/api/endpoints';
import { useAlReconectar, useEventoCanal } from '@/services/realtime/realtime';
import { colors, elevation, fonts, radius, spacing } from '@/theme/tokens';
import type { OfertaViaje } from '@/types/api';
import { ETIQUETA_METODO_PAGO, formatearMetros, formatearMonto, nombreCorto } from '@/utils/formato';

import { BotonServicio, PildoraServicio, RecorridoChofer, TarjetaMetrica, useAhora } from './componentes';
import { useResumenDia } from './useResumenDia';
import { useServicio } from './useServicio';

/**
 * Tablero del chofer (referencias: DiseñoChofer/dashboard_del_conductor_funcional
 * y notificaci_n_de_viaje).
 *
 * - Botón grande para entrar/salir de servicio (`PATCH /conductor/estado-servicio`).
 * - Resumen del día calculado con los viajes finalizados (ver useResumenDia).
 *   "Tiempo activo" del diseño no se muestra: el backend no lo registra.
 * - Ofertas: `GET /conductor/viajes/pendientes` + eventos
 *   `asignacion.ofrecida` / `asignacion.retirada` en `private-conductor.{id}`.
 *   Se muestran de a una en un aviso a pantalla completa con cuenta regresiva.
 */
export function InicioConductor() {
  const cuenta = useCuenta();
  const queryClient = useQueryClient();
  const activos = useViajesActivos();
  const viajeActivo = activos.data?.activo ?? null;
  const servicio = useServicio(Boolean(viajeActivo));
  const resumen = useResumenDia();
  const { confirmar } = useDialogo();

  const ofertas = useQuery({
    queryKey: claves.ofertas,
    queryFn: conductor.ofertas,
    enabled: servicio.enServicio,
    refetchInterval: servicio.enServicio ? 60_000 : false,
  });

  const refrescar = useCallback(() => {
    void queryClient.invalidateQueries({ queryKey: claves.ofertas });
    void queryClient.invalidateQueries({ queryKey: claves.viajesActivos });
    void queryClient.invalidateQueries({ queryKey: ['viajes', 'resumen-dia'] });
  }, [queryClient]);

  const canal = `conductor.${cuenta.persona.id}`;
  useEventoCanal(canal, 'asignacion.ofrecida', refrescar);
  useEventoCanal(canal, 'asignacion.retirada', refrescar);
  useAlReconectar(refrescar);
  useFocusEffect(refrescar);

  const sinVehiculo = !cuenta.conductor?.vehiculo_id && !cuenta.conductor?.vehiculo;
  const oferta = servicio.enServicio && !viajeActivo ? (ofertas.data?.data ?? [])[0] ?? null : null;

  // Vibra una vez por cada oferta nueva.
  const ultimaVibrada = useRef<number | null>(null);
  useEffect(() => {
    if (!oferta || ultimaVibrada.current === oferta.asignacion.id) return;
    ultimaVibrada.current = oferta.asignacion.id;
    try {
      Vibration.vibrate([0, 400, 200, 400]);
    } catch {
      /* sin vibrador */
    }
  }, [oferta]);

  const alternarServicio = async () => {
    if (servicio.enServicio) {
      const confirmado = await confirmar({
        titulo: 'Desconectarte',
        mensaje: 'Vas a dejar de recibir solicitudes y de compartir tu ubicación.',
        icono: 'power-settings-new',
        tono: 'peligro',
        textoConfirmar: 'Desconectarme',
        textoCancelar: 'Seguir en servicio',
      });
      if (!confirmado) return;
    }
    await servicio.cambiar(!servicio.enServicio);
  };

  const irAlViaje = (id: number) => router.push({ pathname: '/conductor/viaje/[id]', params: { id: String(id) } });
  const vehiculo = cuenta.conductor?.vehiculo;

  return (
    <Pantalla
      bordes={['top']}
      encabezado={
        <View style={estilos.cabecera}>
          <Texto variante="headlineSm" color={colors.primaryContainer} estilo={{ fontFamily: fonts.bold }} accessibilityRole="header">
            Remisería LH
          </Texto>
          <PildoraServicio enServicio={servicio.enServicio} />
        </View>
      }
      alRefrescar={refrescar}
      refrescando={ofertas.isRefetching || activos.isRefetching}
      estiloContenido={{ backgroundColor: colors.surfaceContainerLow }}>
      <View style={estilos.zonaServicio}>
        <BotonServicio enServicio={servicio.enServicio} cargando={servicio.cambiando} onPress={() => void alternarServicio()} />
        <Texto color={colors.onSurfaceVariant} alineacion="center" estilo={{ paddingHorizontal: spacing.lg }}>
          {servicio.enServicio
            ? 'Estás recibiendo solicitudes de viajes en tu zona. Tocá el botón para desconectarte.'
            : 'Tocá el botón para comenzar a recibir solicitudes de viajes en tu zona.'}
        </Texto>
        {servicio.enServicio ? <EstadoGps modo={servicio.modo} ultimoEnvio={servicio.ultimoEnvio} /> : null}
      </View>

      {servicio.error ? <Aviso icono="error-outline" tono="error" texto={servicio.error} /> : null}
      {sinVehiculo ? <Aviso icono="no-crash" tono="alerta" texto="No tenés un vehículo asignado: el sistema no te ofrece viajes hasta que la central te asigne uno." /> : null}
      {ofertas.error ? <Aviso icono="error-outline" tono="error" texto={mensajeDeError(ofertas.error)} /> : null}

      {viajeActivo ? (
        <Tarjeta estilo={{ borderColor: colors.primaryContainer, borderWidth: 2 }} testID="viaje-activo">
          <View style={estilos.filaEntre}>
            <Texto variante="headlineSm">Tenés un viaje activo</Texto>
            <InsigniaEstado estado={viajeActivo.estado} />
          </View>
          <RecorridoChofer viaje={viajeActivo} etiquetaOrigen="RECOGER EN" />
          <Boton titulo="Ir al viaje" iconoFinal="chevron-right" onPress={() => irAlViaje(viajeActivo.id)} />
        </Tarjeta>
      ) : null}

      <Tarjeta>
        <Texto variante="headlineSm">Resumen del día</Texto>
        <View style={estilos.filaEntre}>
          <View style={{ gap: spacing.xs }}>
            <View style={estilos.etiquetaIcono}>
              <Icono nombre="directions-car" tamano={20} color={colors.secondary} />
              <Texto color={colors.secondary}>Viajes</Texto>
            </View>
            <Texto variante="displayLg" testID="resumen-viajes">
              {resumen.data ? String(resumen.data.viajes) : '—'}
            </Texto>
          </View>
          <View style={{ gap: spacing.xs, alignItems: 'flex-end' }}>
            <View style={estilos.etiquetaIcono}>
              <Icono nombre="payments" tamano={20} color={colors.secondary} />
              <Texto color={colors.secondary}>Facturado</Texto>
            </View>
            <Texto variante="displayLg" testID="resumen-facturado">
              {resumen.data ? formatearMonto(resumen.data.facturado).replace(',00', '') : '—'}
            </Texto>
            <Texto variante="labelSm" color={colors.onSurfaceVariant}>
              ARS · viajes finalizados hoy
            </Texto>
          </View>
        </View>
      </Tarjeta>

      <View style={{ flexDirection: 'row', gap: spacing.md }}>
        <TarjetaMetrica
          icono="star"
          valor={cuenta.conductor?.calificacion ? Number(cuenta.conductor.calificacion).toFixed(2) : '—'}
          etiqueta="Calificación"
        />
        <TarjetaMetrica icono="local-taxi" valor={vehiculo?.patente?.toUpperCase() ?? 'Sin asignar'} etiqueta={vehiculo?.modelo ?? 'Vehículo'} />
      </View>

      <ModalOferta oferta={oferta} alResolver={refrescar} />
    </Pantalla>
  );
}

function EstadoGps({ modo, ultimoEnvio }: { modo: string | null; ultimoEnvio: ReturnType<typeof useServicio>['ultimoEnvio'] }) {
  const ahora = useAhora(5_000);
  let texto = 'Obteniendo tu ubicación…';
  let tono: 'exito' | 'alerta' | 'error' = 'alerta';
  if (ultimoEnvio?.tipo === 'ok') {
    const hace = Math.max(0, Math.round((ahora - new Date(ultimoEnvio.registradoEn).getTime()) / 1000));
    texto = `Ubicación enviada hace ${hace} s`;
    tono = hace < 60 ? 'exito' : 'alerta';
  } else if (ultimoEnvio?.tipo === 'sin_conexion') {
    texto = 'Sin conexión: tu ubicación no se está enviando.';
    tono = 'error';
  } else if (ultimoEnvio?.tipo === 'demorado') {
    texto = 'El servidor tarda en responder. Reintentando…';
    tono = 'alerta';
  } else if (ultimoEnvio?.tipo === 'rechazado') {
    texto = ultimoEnvio.mensaje;
    tono = 'error';
  }
  return (
    <View style={{ gap: spacing.xs, alignItems: 'center' }}>
      {/* La insignia se alinea al inicio por defecto: el contenedor la centra. */}
      <View>
        <Insignia texto={texto} tono={tono} />
      </View>
      {modo === 'solo_app_abierta' ? (
        <Pressable onPress={() => Linking.openSettings()}>
          <Texto variante="labelSm" color={colors.warning} alineacion="center">
            Solo se envía con la app abierta. Tocá para permitir la ubicación «siempre» en la configuración.
          </Texto>
        </Pressable>
      ) : null}
    </View>
  );
}

/** Aviso de nueva solicitud sobre el tablero (no se cierra tocando fuera: hay que responder o dejar vencer). */
function ModalOferta({ oferta, alResolver }: { oferta: OfertaViaje | null; alResolver: () => void }) {
  return (
    // `fade` y no `slide`: con `slide` la tarjeta se veía cortada a mitad de la animación (P-30).
    <Modal visible={Boolean(oferta)} transparent animationType="fade" statusBarTranslucent onRequestClose={() => undefined}>
      <View style={estilos.fondoModal}>{oferta ? <TarjetaOferta key={oferta.asignacion.id} oferta={oferta} alResolver={alResolver} /> : null}</View>
    </Modal>
  );
}

/** Solicitud de viaje con cuenta regresiva (~30 s, según `expira_en`). */
export function TarjetaOferta({ oferta, alResolver }: { oferta: OfertaViaje; alResolver: () => void }) {
  const [restantes, setRestantes] = useState(() => segundosRestantes(oferta.asignacion.expira_en));
  const [total] = useState(() => Math.max(segundosRestantes(oferta.asignacion.expira_en), 1));
  const [error, setError] = useState<string | null>(null);
  useEffect(() => {
    const t = setInterval(() => setRestantes(segundosRestantes(oferta.asignacion.expira_en)), 1000);
    return () => clearInterval(t);
  }, [oferta.asignacion.expira_en]);

  const aceptar = useMutation({
    mutationFn: () => conductor.aceptar(oferta.id),
    onSuccess: (viaje) => {
      alResolver();
      router.push({ pathname: '/conductor/viaje/[id]', params: { id: String(viaje.id) } });
    },
    onError: (e) => {
      // 409: la oferta venció o ya se respondió; 403: este chofer ya no la tiene (por ejemplo, se reasignó).
      setError(esApiError(e) && (e.status === 409 || e.status === 403) ? 'La oferta ya no está disponible.' : mensajeDeError(e));
      alResolver();
    },
  });
  const rechazar = useMutation({
    mutationFn: () => conductor.rechazar(oferta.id),
    onSettled: alResolver,
  });

  const vencida = restantes === 0;
  const pasajero = oferta.cliente?.persona;
  const distancia = oferta.asignacion.distancia_metros;
  return (
    <View style={estilos.oferta} testID={`oferta-${oferta.id}`} accessibilityViewIsModal>
      <View style={[estilos.cabeceraOferta, vencida && { backgroundColor: colors.secondary }]}>
        <Icono nombre="notifications-active" tamano={28} color={colors.white} />
        <Texto variante="headlineSm" color={colors.white} estilo={{ flex: 1, fontFamily: fonts.bold }} accessibilityRole="header">
          {vencida ? 'Solicitud vencida' : '¡NUEVA SOLICITUD!'}
        </Texto>
        <View style={estilos.reloj} accessibilityLabel={`${restantes} segundos para responder`}>
          <Icono nombre="timer" tamano={18} color={colors.white} />
          <Texto variante="labelMd" color={colors.white}>
            {`00:${String(restantes).padStart(2, '0')}`}
          </Texto>
        </View>
      </View>

      <View style={estilos.cuerpoOferta}>
        <RecorridoChofer
          viaje={oferta}
          etiquetaOrigen={distancia != null ? `ORIGEN (A ${formatearMetros(distancia).toUpperCase()})` : 'ORIGEN'}
          etiquetaDestino="DESTINO"
          grande
        />

        <View style={{ flexDirection: 'row', gap: spacing.md }}>
          <CajaDato icono="payments" etiqueta="Estimado" valor={formatearMonto(oferta.costo)} detalle={oferta.metodo_pago ? ETIQUETA_METODO_PAGO[oferta.metodo_pago] : undefined} />
          <CajaDato icono="person-outline" etiqueta="Pasajero" valor={nombreCorto(pasajero)} />
        </View>

        {error ? <Aviso icono="error-outline" tono="error" texto={error} /> : null}

        <View style={{ flexDirection: 'row', gap: spacing.md }}>
          <Boton titulo="Rechazar" icono="close" variante="neutro" onPress={() => rechazar.mutate()} cargando={rechazar.isPending} deshabilitado={vencida || aceptar.isPending} estilo={{ flex: 1 }} />
          <Boton
            titulo="Aceptar"
            icono="check-circle-outline"
            variante="exito"
            onPress={() => aceptar.mutate()}
            cargando={aceptar.isPending}
            deshabilitado={vencida || rechazar.isPending}
            estilo={{ flex: 1.6, minHeight: 56 }}
            testID="aceptar-oferta"
          />
        </View>
        {vencida ? (
          <Boton titulo="Cerrar" variante="texto" onPress={alResolver} />
        ) : null}
      </View>

      <View style={estilos.pista}>
        <View style={[estilos.progreso, { width: `${Math.min(100, (restantes / total) * 100)}%` }]} />
      </View>
    </View>
  );
}

function CajaDato({ icono, etiqueta, valor, detalle }: { icono: 'payments' | 'person-outline'; etiqueta: string; valor: string; detalle?: string }) {
  return (
    <View style={estilos.cajaDato}>
      <View style={estilos.circuloIcono}>
        <Icono nombre={icono} color={colors.onSurface} />
      </View>
      <View style={{ flex: 1 }}>
        <Texto variante="labelSm" color={colors.onSurfaceVariant}>
          {etiqueta}
        </Texto>
        {/* Dos líneas: con fuente grande (MOB-010) el importe no se corta. */}
        <Texto variante="labelMd" estilo={{ fontSize: 16 }} lineas={2}>
          {valor}
        </Texto>
        {detalle ? (
          <Texto variante="labelSm" color={colors.onSurfaceVariant} lineas={1}>
            {detalle}
          </Texto>
        ) : null}
      </View>
    </View>
  );
}

const estilos = StyleSheet.create({
  cabecera: {
    minHeight: 64,
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'space-between',
    paddingHorizontal: spacing.margin,
    backgroundColor: colors.surfaceContainerLowest,
    borderBottomWidth: 1,
    borderBottomColor: colors.divider,
  },
  zonaServicio: { alignItems: 'center', gap: spacing.lg, paddingVertical: spacing.xl },
  filaEntre: { flexDirection: 'row', alignItems: 'flex-start', justifyContent: 'space-between', gap: spacing.md },
  etiquetaIcono: { flexDirection: 'row', alignItems: 'center', gap: spacing.xs },
  fondoModal: { flex: 1, backgroundColor: colors.scrim, paddingHorizontal: spacing.margin, paddingTop: spacing.xxl * 1.5 },
  oferta: {
    backgroundColor: colors.surface,
    borderRadius: radius.xxl,
    overflow: 'hidden',
    ...elevation.level2,
  },
  cabeceraOferta: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: spacing.md,
    paddingHorizontal: spacing.lg,
    paddingVertical: spacing.lg,
    backgroundColor: colors.primaryContainer,
  },
  reloj: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: spacing.xs,
    paddingHorizontal: spacing.md,
    paddingVertical: spacing.xs,
    borderRadius: radius.full,
    backgroundColor: 'rgba(255, 255, 255, 0.18)',
    borderWidth: 1,
    borderColor: 'rgba(255, 255, 255, 0.4)',
  },
  cuerpoOferta: { padding: spacing.xl, gap: spacing.xl },
  cajaDato: {
    flex: 1,
    flexDirection: 'row',
    alignItems: 'center',
    gap: spacing.sm,
    padding: spacing.md,
    borderRadius: radius.lg,
    borderWidth: 1,
    borderColor: colors.divider,
    backgroundColor: colors.surfaceContainerLow,
  },
  circuloIcono: {
    width: 40,
    height: 40,
    borderRadius: 20,
    backgroundColor: colors.surfaceContainerHigh,
    alignItems: 'center',
    justifyContent: 'center',
  },
  pista: { height: 6, backgroundColor: colors.surfaceContainerHigh },
  progreso: { height: 6, backgroundColor: colors.primaryContainer },
});
