import type { StyleProp, ViewStyle } from 'react-native';

import type { Coordenada } from '@/types/api';

/** Centro inicial: La Plata (zona de operación de la remisería). */
export const CENTRO_INICIAL: Coordenada = { lat: -34.9214, lng: -57.9545 };

export interface MapaViajeRef {
  centrarEn: (c: Coordenada) => void;
}

export interface MapaViajeProps {
  origen?: Coordenada | null;
  destino?: Coordenada | null;
  conductor?: Coordenada | null;
  mostrarMiUbicacion?: boolean;
  /** Modo selección: se informa el centro del mapa al terminar de moverlo. */
  alMoverCentro?: (c: Coordenada) => void;
  estilo?: StyleProp<ViewStyle>;
  /** Centro con el que abre el mapa (por defecto, La Plata). */
  centroInicial?: Coordenada;
}
