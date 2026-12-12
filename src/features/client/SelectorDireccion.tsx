import { router, useLocalSearchParams } from 'expo-router';
import { useEffect, useRef, useState } from 'react';
import { ActivityIndicator, Pressable, StyleSheet, View } from 'react-native';

import { Aviso, Encabezado, Pantalla } from '@/components/layout';
import { Boton, CampoTexto, Icono, Separador, Texto } from '@/components/ui';
import { MapaViaje } from '@/features/maps/MapaViaje';
import { useBorradorViaje, type Lugar } from '@/features/trips/tripDraft';
import { buscarDireccion, lugarDeMiUbicacion, lugarDesdeCoordenada, pedirPermisoUbicacion, posicionActual } from '@/services/location/geo';
import { colors, radius, spacing } from '@/theme/tokens';
import type { Coordenada } from '@/types/api';

/** Elección del origen o del destino: búsqueda, ubicación actual o mapa. */
export function SelectorDireccion() {
  const { campo } = useLocalSearchParams<{ campo?: string }>();
  const esOrigen = campo === 'origen';
  const { origen, destino, setOrigen, setDestino } = useBorradorViaje();
  const actual = esOrigen ? origen : destino;

  const [texto, setTexto] = useState('');
  const [resultados, setResultados] = useState<Lugar[]>([]);
  const [buscando, setBuscando] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const [modoMapa, setModoMapa] = useState(false);
  const [centro, setCentro] = useState<Coordenada | null>(null);
  const [confirmando, setConfirmando] = useState(false);
  const busqueda = useRef(0);

  useEffect(() => {
    const consulta = texto.trim();
    if (consulta.length < 3) return;
    // Espera a que el usuario deje de escribir: la geocodificación del
    // sistema tiene límites de frecuencia.
    const id = ++busqueda.current;
    const temporizador = setTimeout(async () => {
      setBuscando(true);
      setError(null);
      try {
        const encontrados = await buscarDireccion(consulta);
        if (id !== busqueda.current) return;
        setResultados(encontrados);
        if (!encontrados.length) setError('No encontramos esa dirección. Probá con calle y número, o elegila en el mapa.');
      } catch {
        if (id === busqueda.current) setError('No se pudo buscar la dirección. Revisá la conexión o elegila en el mapa.');
      } finally {
        if (id === busqueda.current) setBuscando(false);
      }
    }, 700);
    return () => clearTimeout(temporizador);
  }, [texto]);

  const elegir = (lugar: Lugar) => {
    (esOrigen ? setOrigen : setDestino)(lugar);
    router.back();
  };

  const usarUbicacionActual = async () => {
    setError(null);
    setConfirmando(true);
    try {
      if ((await pedirPermisoUbicacion()) !== 'concedido') {
        setError('Necesitamos permiso de ubicación para usar tu posición actual.');
        return;
      }
      elegir(lugarDeMiUbicacion(await posicionActual()));
    } catch {
      setError('No se pudo obtener tu ubicación. Probá de nuevo o elegila en el mapa.');
    } finally {
      setConfirmando(false);
    }
  };

  const confirmarMapa = async () => {
    if (!centro) return;
    setConfirmando(true);
    try {
      elegir(await lugarDesdeCoordenada(centro));
    } finally {
      setConfirmando(false);
    }
  };

  const titulo = esOrigen ? 'Punto de partida' : 'Destino';
  const busquedaValida = texto.trim().length >= 3;
  const visibles = busquedaValida ? resultados : [];

  if (modoMapa) {
    const inicial = actual?.coordenada ?? origen?.coordenada;
    return (
      <Pantalla
        desplazable={false}
        encabezado={<Encabezado titulo={titulo} subtitulo="Mové el mapa hasta ubicar el pin" alVolver={() => setModoMapa(false)} />}
        pie={<Boton titulo="Confirmar ubicación" onPress={confirmarMapa} cargando={confirmando} deshabilitado={!centro} />}>
        <MapaViaje
          estilo={{ flex: 1 }}
          alMoverCentro={setCentro}
          centroInicial={inicial ?? undefined}
        />
      </Pantalla>
    );
  }

  return (
    <Pantalla encabezado={<Encabezado titulo={titulo} />}>
      <CampoTexto
        etiqueta={esOrigen ? '¿Dónde te buscamos?' : '¿A dónde vas?'}
        icono="search"
        placeholder="Calle y número"
        value={texto}
        onChangeText={setTexto}
        autoFocus
        autoCorrect={false}
        returnKeyType="search"
        testID="buscar-direccion"
      />
      <View style={estilos.lista}>
        <Opcion icono="my-location" texto="Usar mi ubicación actual" onPress={usarUbicacionActual} />
        <Separador />
        <Opcion icono="map" texto="Elegir en el mapa" onPress={() => setModoMapa(true)} />
      </View>

      {buscando || confirmando ? <ActivityIndicator color={colors.primaryContainer} /> : null}
      {error && busquedaValida ? <Aviso icono="info" texto={error} tono="alerta" /> : null}

      {visibles.length ? (
        <View style={estilos.lista}>
          {visibles.map((lugar, i) => (
            <View key={`${lugar.etiqueta}-${i}`}>
              {i > 0 ? <Separador /> : null}
              <Opcion icono="location-on" texto={lugar.etiqueta} onPress={() => elegir(lugar)} />
            </View>
          ))}
        </View>
      ) : null}
    </Pantalla>
  );
}

function Opcion({ icono, texto, onPress }: { icono: 'my-location' | 'map' | 'location-on'; texto: string; onPress: () => void }) {
  return (
    <Pressable accessibilityRole="button" onPress={onPress} style={({ pressed }) => [estilos.opcion, pressed && { backgroundColor: colors.surfaceContainerLow }]}>
      <Icono nombre={icono} color={colors.primary} />
      <Texto estilo={{ flex: 1 }} lineas={2}>
        {texto}
      </Texto>
    </Pressable>
  );
}

const estilos = StyleSheet.create({
  lista: {
    backgroundColor: colors.surfaceContainerLowest,
    borderRadius: radius.lg,
    borderWidth: 1,
    borderColor: colors.divider,
    overflow: 'hidden',
  },
  opcion: { minHeight: 56, flexDirection: 'row', alignItems: 'center', gap: spacing.md, paddingHorizontal: spacing.lg },
});
