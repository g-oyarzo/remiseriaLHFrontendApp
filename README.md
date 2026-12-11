# Remisería LH — App móvil (pasajero y conductor)

App de React Native (Expo SDK 57, TypeScript) para pasajeros y conductores de Remisería LH, integrada con el backend Laravel (`/api/v1`, Sanctum, Reverb, Mercado Pago).

La documentación de trabajo (arquitectura, contratos, decisiones, pendientes) está en `../memoria/`.

## Requisitos

- Node 22 y npm 11.
- Android: Android Studio con SDK y JDK 17. iOS: macOS con Xcode.
- El backend en marcha (local con Sail o un entorno de pruebas).
- **No funciona en Expo Go**: usa ubicación en segundo plano y mapas nativos. Se usa un *development build*.

## Configuración

```bash
npm install
cp .env.example .env   # completar URL de la API, Reverb y Origin
```

Variables (ver `.env.example`): `EXPO_PUBLIC_API_URL` (con `/api/v1`), `EXPO_PUBLIC_REVERB_*`, `EXPO_PUBLIC_REVERB_ORIGIN` (debe estar en `REVERB_ALLOWED_ORIGINS` del backend), `EXPO_PUBLIC_GEOCODING_REGION`, y opcionales `EXPO_PUBLIC_GEOCODING_BOUNDS` (zona de servicio) `EXPO_PUBLIC_MAP_STYLE_URL` (estilo del mapa; por defecto OpenFreeMap, sin clave) y `EXPO_PUBLIC_PAGOS_BASE_URL` (origen `https` de la página de los campos seguros de Mercado Pago; el valor por defecto `https://remiserialh.app/` es provisorio: usar el dominio propio autorizado en Mercado Pago). Las `EXPO_PUBLIC_*` quedan dentro de la app: nunca poner secretos.

## Ejecutar

```bash
npx expo run:android      # compila e instala el development build
npx expo run:ios          # en macOS
npm start                 # Metro, con el development build ya instalado
```

## Builds con EAS

`eas.json` define tres perfiles:

| Perfil | Para qué | Salida |
|---|---|---|
| `development` | Development build para programar (con `expo-dev-client`) | APK interno / simulador de iOS |
| `preview` | Probar una versión como la final con testers | APK interno |
| `production` | Publicar en Google Play / App Store | AAB / IPA, versión incrementada automáticamente |

El `.env` no se sube a EAS (está en `.gitignore`): las variables `EXPO_PUBLIC_*` de cada perfil se cargan como variables de entorno de EAS en el entorno del mismo nombre (`development`, `preview`, `production`), desde expo.dev o con `eas env:create`. En `production` la API y Reverb deben usar `https`/`wss`.

```bash
npm install -g eas-cli
eas login
eas init                                        # vincula el proyecto (agrega extra.eas.projectId a app.json)
eas build --profile preview --platform android
eas build --profile production --platform all
```

## Notificaciones push (2026-12-01)

La app registra su token de Expo Push en el backend (`POST /dispositivos`) al iniciar sesión y lo vuelve a registrar si el backend renueva las credenciales (cambio de contraseña o de correo). El conductor recibe las ofertas (canal Android `ofertas`, prioridad máxima) y el pasajero los cambios de estado de su viaje (canal `viajes`). Al tocar la notificación se abre el tablero del conductor o el viaje del pasajero.

Para que funcione de verdad hace falta:

1. `eas init` (agrega `extra.eas.projectId` a `app.json`): sin `projectId` la app no obtiene token y sigue funcionando sin push.
2. Credenciales FCM v1 (Android) y APNs (iOS) cargadas en EAS (`eas credentials`).
3. Un **build nativo nuevo** (`npx expo run:android` o `eas build`): `expo-notifications` es un módulo nativo; el APK anterior no lo incluye.
4. En el backend, `PUSH_DRIVER=expo`.

## Cuenta: contraseña y datos

- "¿Olvidaste tu contraseña?" en el login → `/recuperar`: pide un código de 6 dígitos por correo (`POST /auth/password/olvide`) y lo usa para elegir una nueva (`POST /auth/password/restablecer`). El correo depende del proveedor de mail del backend.
- Perfil → Mis datos: editar teléfono y correo (`PATCH /auth/me`; el correo pide la contraseña actual) y "Cambiar contraseña" (`PUT /auth/password`; el backend devuelve un token nuevo y cierra las sesiones de otros teléfonos).

## Calidad

```bash
npm run typecheck   # TypeScript estricto
npm run lint        # ESLint (eslint-config-expo)
npm test            # Jest + React Native Testing Library (backend simulado)
npm run verify      # las tres
```

Las pruebas usan datos sintéticos y un backend simulado: no reemplazan la validación contra el backend real.

Repo general del proyecto: [remiseriaLH-docs](https://github.com/MarianoSanchez16/remiseriaLH-docs.git)
