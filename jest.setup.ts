/* Configuración común de las pruebas: mocks de módulos nativos. */

import { notifyManager } from '@tanstack/react-query';

// TanStack Query avisa a los componentes con setTimeout(0), que puede caer
// fuera del act asíncrono de RNTL. Como microtarea, act la vacía siempre.
notifyManager.setScheduler((avisar) => void Promise.resolve().then(avisar));

process.env.EXPO_PUBLIC_API_URL = 'https://api.test/api/v1';
process.env.EXPO_PUBLIC_REVERB_APP_KEY = 'clave-publica';
process.env.EXPO_PUBLIC_REVERB_HOST = 'ws.test';
process.env.EXPO_PUBLIC_REVERB_PORT = '443';
process.env.EXPO_PUBLIC_REVERB_SCHEME = 'https';
process.env.EXPO_PUBLIC_REVERB_ORIGIN = 'https://apps.test';

jest.mock('@react-native-community/netinfo', () => require('@react-native-community/netinfo/jest/netinfo-mock.js'));

// Almacenamiento seguro en memoria.
jest.mock('expo-secure-store', () => {
  const datos = new Map<string, string>();
  return {
    AFTER_FIRST_UNLOCK_THIS_DEVICE_ONLY: 'AFTER_FIRST_UNLOCK_THIS_DEVICE_ONLY',
    setItemAsync: jest.fn(async (k: string, v: string) => void datos.set(k, v)),
    getItemAsync: jest.fn(async (k: string) => datos.get(k) ?? null),
    deleteItemAsync: jest.fn(async (k: string) => void datos.delete(k)),
    __datos: datos,
  };
});

jest.mock('expo-location', () => ({
  Accuracy: { High: 4, Balanced: 3 },
  ActivityType: { AutomotiveNavigation: 2 },
  getForegroundPermissionsAsync: jest.fn(async () => ({ granted: true, canAskAgain: true })),
  requestForegroundPermissionsAsync: jest.fn(async () => ({ granted: true, canAskAgain: true })),
  getBackgroundPermissionsAsync: jest.fn(async () => ({ granted: false })),
  requestBackgroundPermissionsAsync: jest.fn(async () => ({ granted: false })),
  getCurrentPositionAsync: jest.fn(async () => ({ coords: { latitude: -34.92, longitude: -57.95, accuracy: 8 }, timestamp: Date.now() })),
  getLastKnownPositionAsync: jest.fn(async () => null),
  watchPositionAsync: jest.fn(async () => ({ remove: jest.fn() })),
  startLocationUpdatesAsync: jest.fn(async () => undefined),
  stopLocationUpdatesAsync: jest.fn(async () => undefined),
  hasStartedLocationUpdatesAsync: jest.fn(async () => false),
  reverseGeocodeAsync: jest.fn(async () => [{ street: 'Calle 7', streetNumber: '1234', city: 'La Plata' }]),
  geocodeAsync: jest.fn(async () => [{ latitude: -34.91, longitude: -57.94 }]),
}));

jest.mock('expo-task-manager', () => ({
  defineTask: jest.fn(),
  isTaskDefined: jest.fn(() => false),
}));

// MapLibre: en Jest no existe el módulo nativo, así que `MapaViaje` muestra el
// aviso de "mapa no disponible". El mock evita cargar el paquete si alguna
// prueba importa `MapaMapLibre` directamente.
jest.mock('@maplibre/maplibre-react-native', () => {
  const { View } = require('react-native');
  return { Map: View, Camera: View, Marker: View, NativeUserLocation: View };
});

jest.mock('react-native-webview', () => {
  const { View } = require('react-native');
  return { WebView: View };
});

// Navegación: se registran las llamadas en lugar de navegar.
jest.mock('expo-router', () => {
  const React = require('react');
  const { Text } = require('react-native');
  const router = { push: jest.fn(), replace: jest.fn(), back: jest.fn(), navigate: jest.fn(), canGoBack: jest.fn(() => true) };
  const params: { actuales: Record<string, string> } = { actuales: {} };
  return {
    router,
    useRouter: () => router,
    useLocalSearchParams: () => params.actuales,
    __params: params,
    Redirect: ({ href }: { href: unknown }) => React.createElement(Text, { testID: 'redirect' }, JSON.stringify(href)),
    Link: ({ children }: { children: unknown }) => children,
    useFocusEffect: (cb: () => void) => React.useEffect(() => cb(), [cb]),
    Stack: () => null,
  };
});

jest.mock('expo-web-browser', () => ({ openBrowserAsync: jest.fn(async () => ({ type: 'dismiss' })) }));
jest.mock('expo-clipboard', () => ({ setStringAsync: jest.fn(async () => true) }));
jest.mock('expo-sharing', () => ({ isAvailableAsync: jest.fn(async () => true), shareAsync: jest.fn(async () => undefined) }));
jest.mock('expo-file-system', () => {
  class File {
    static downloadFileAsync = jest.fn();
    uri: string;
    exists = false;
    constructor(...partes: string[]) {
      this.uri = `file:///cache/${partes[partes.length - 1]}`;
    }
    delete() {}
  }
  return { File, Paths: { cache: 'cache' } };
});
jest.mock('@react-native-community/datetimepicker', () => () => null);
