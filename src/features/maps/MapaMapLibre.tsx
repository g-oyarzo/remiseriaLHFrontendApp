import { useEffect, useImperativeHandle, useRef, useState, type Ref } from 'react';
import { LogBox, StyleSheet, View } from 'react-native';
import * as Location from 'expo-location';
import {
  Camera,
  Map,
  Marker,
  NativeUserLocation,
  type CameraRef,
  type InitialViewState,
  type LngLat,
  type LngLatBounds,
} from '@maplibre/maplibre-react-native';

import { env } from '@/app-config/env';
import { Icono } from '@/components/ui';
import { colors } from '@/theme/tokens';
import type { Coordenada } from '@/types/api';

import { CENTRO_INICIAL, type MapaViajeProps, type MapaViajeRef } from './tipos';

/**
 * Implementación del mapa con MapLibre (ver DT-17). Este archivo importa el
 * paquete nativo directamente: solo se carga desde `MapaViaje` cuando la
 * compilación incluye el módulo nativo.
 */

const ZOOM_INICIAL = 13;
const ZOOM_PUNTO = 15;
// El pin de destino se ancla abajo y mide 36: más margen arriba para que no
// quede pegado al borde. Valores chicos porque el mapa de "Confirmar viaje"
// mide ~230 de alto y un margen mayor aleja demasiado la cámara.
const MARGEN = { top: 50, right: 40, bottom: 30, left: 40 };
// La atribución de OpenFreeMap/OSM es obligatoria: arriba a la izquierda,
// donde ninguna pantalla superpone hojas ni botones.
const POSICION_ATRIBUCION = { top: 8, left: 8 };

// En desarrollo, con el emulador recién arrancado, el componente de ubicación
// de MapLibre registra este error porque todavía no hay última posición. Es
// inofensivo (el punto aparece con el primer fix) y en producción LogBox no
// existe (P-27).
LogBox.ignoreLogs(['Failed to obtain last location update']);

const aLngLat = (c: Coordenada): LngLat => [c.lng, c.lat];

function limites(puntos: Coordenada[]): LngLatBounds {
  const lngs = puntos.map((p) => p.lng);
  const lats = puntos.map((p) => p.lat);
  return [Math.min(...lngs), Math.min(...lats), Math.max(...lngs), Math.max(...lats)];
}

export default function MapaMapLibre({
  origen,
  destino,
  conductor,
  mostrarMiUbicacion = true,
  alMoverCentro,
  estilo,
  centroInicial,
  ref,
}: MapaViajeProps & { ref?: Ref<MapaViajeRef> }) {
  const camara = useRef<CameraRef>(null);
  // MapLibre no pide el permiso: el punto propio se muestra solo si ya fue concedido.
  const [conPermiso, setConPermiso] = useState(false);

  useEffect(() => {
    if (!mostrarMiUbicacion) return;
    let activo = true;
    Location.getForegroundPermissionsAsync()
      .then((p) => activo && setConPermiso(p.granted))
      .catch(() => undefined);
    return () => {
      activo = false;
    };
  }, [mostrarMiUbicacion]);

  useImperativeHandle(ref, () => ({
    centrarEn: (c) => camara.current?.easeTo({ center: aLngLat(c), zoom: ZOOM_PUNTO, duration: 400 }),
  }));

  // Encuadrar los puntos conocidos cuando cambian. La cámara ignora los
  // movimientos pedidos antes de que el mapa termine de cargar, así que el
  // encuadre también va en el estado inicial y se repite al cargar.
  const puntos = alMoverCentro ? [] : [origen, destino, conductor].filter((p): p is Coordenada => Boolean(p));
  const firma = puntos.map((p) => `${p.lat.toFixed(4)},${p.lng.toFixed(4)}`).join('|');
  const encuadrar = (duration: number) => {
    if (puntos.length === 0) return;
    if (puntos.length === 1) {
      camara.current?.easeTo({ center: aLngLat(puntos[0]), zoom: ZOOM_PUNTO, duration });
      return;
    }
    camara.current?.fitBounds(limites(puntos), { padding: MARGEN, duration });
  };
  useEffect(() => {
    encuadrar(400);
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [firma]);

  const vistaInicial: InitialViewState =
    puntos.length > 1
      ? { bounds: limites(puntos), padding: MARGEN }
      : puntos.length === 1
        ? { center: aLngLat(puntos[0]), zoom: ZOOM_PUNTO }
        : { center: aLngLat(centroInicial ?? CENTRO_INICIAL), zoom: centroInicial ? ZOOM_PUNTO : ZOOM_INICIAL };

  return (
    <View style={[{ overflow: 'hidden' }, estilo]}>
      <Map
        style={StyleSheet.absoluteFill}
        mapStyle={env.mapStyleUrl}
        touchRotate={false}
        touchPitch={false}
        compass={false}
        logo={false}
        attribution
        attributionPosition={POSICION_ATRIBUCION}
        onDidFinishLoadingMap={() => encuadrar(0)}
        onRegionDidChange={(e) => {
          const [lng, lat] = e.nativeEvent.center;
          alMoverCentro?.({ lat, lng });
        }}
        accessibilityLabel="Mapa">
        <Camera ref={camara} initialViewState={vistaInicial} />
        {mostrarMiUbicacion && conPermiso ? <NativeUserLocation /> : null}
        {origen && !alMoverCentro ? (
          <Marker lngLat={aLngLat(origen)} anchor="center" accessibilityLabel="Origen">
            <View style={estilos.pinOrigen} />
          </Marker>
        ) : null}
        {destino && !alMoverCentro ? (
          <Marker lngLat={aLngLat(destino)} anchor="bottom" accessibilityLabel="Destino">
            <Icono nombre="location-on" tamano={36} color={colors.primaryContainer} />
          </Marker>
        ) : null}
        {conductor ? (
          <Marker lngLat={aLngLat(conductor)} anchor="center" accessibilityLabel="Conductor">
            <View style={estilos.auto}>
              <Icono nombre="directions-car" tamano={22} color={colors.white} />
            </View>
          </Marker>
        ) : null}
      </Map>
      {alMoverCentro ? (
        <View pointerEvents="none" style={estilos.pinCentral}>
          <Icono nombre="location-on" tamano={44} color={colors.primaryContainer} />
        </View>
      ) : null}
    </View>
  );
}

const estilos = StyleSheet.create({
  pinOrigen: { width: 20, height: 20, borderRadius: 10, borderWidth: 6, borderColor: colors.black, backgroundColor: colors.white },
  auto: {
    width: 34,
    height: 34,
    borderRadius: 17,
    backgroundColor: colors.primaryContainer,
    alignItems: 'center',
    justifyContent: 'center',
    borderWidth: 2,
    borderColor: colors.white,
  },
  pinCentral: {
    position: 'absolute',
    left: 0,
    right: 0,
    top: 0,
    bottom: 0,
    alignItems: 'center',
    justifyContent: 'center',
    paddingBottom: 44,
  },
});
