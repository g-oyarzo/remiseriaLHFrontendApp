import { useNetInfo } from '@react-native-community/netinfo';
import { Redirect } from 'expo-router';
import { View } from 'react-native';

import { problemasDeConfiguracion } from '@/app-config/env';
import { Cargando, estilos, VistaError } from '@/components/layout';
import { Logo, Texto } from '@/components/ui';
import { useSesion } from '@/features/auth/session';
import { ApiError } from '@/services/api/client';
import { colors, spacing } from '@/theme/tokens';

/** Punto de entrada: decide adónde ir según la sesión y el rol. */
export default function Inicio() {
  const { estado, cuenta, reintentar } = useSesion();
  const problemas = problemasDeConfiguracion();
  const red = useNetInfo();

  if (problemas.length > 0) {
    return (
      <View style={[estilos.pantalla, estilos.centro]}>
        <Logo />
        <Texto variante="headlineSm" alineacion="center">
          La app no está configurada
        </Texto>
        {problemas.map((p) => (
          <Texto key={p} color={colors.onSurfaceVariant} alineacion="center">
            {p}
          </Texto>
        ))}
        <Texto variante="labelSm" color={colors.onSurfaceVariant} alineacion="center" estilo={{ marginTop: spacing.md }}>
          Copiá .env.example a .env, completalo y volvé a iniciar Metro.
        </Texto>
      </View>
    );
  }

  if (estado === 'cargando') {
    return (
      <View style={estilos.pantalla}>
        <Cargando texto="Iniciando…" />
      </View>
    );
  }
  if (estado === 'error') {
    return (
      <View style={estilos.pantalla}>
        <VistaError
          titulo="No pudimos conectarnos"
          error={new ApiError({
            tipo: 'red',
            mensaje: '',
            sinInternet: red.isConnected === false || red.isInternetReachable === false,
          })}
          alReintentar={reintentar}
        />
      </View>
    );
  }
  if (estado === 'anonimo' || !cuenta) return <Redirect href="/login" />;
  return <Redirect href={cuenta.rol === 'conductor' ? '/conductor' : '/cliente'} />;
}
