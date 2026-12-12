import { useRouter, type Href } from 'expo-router';
import { useState } from 'react';
import { View } from 'react-native';

import { useDialogo } from '@/components/dialogo';
import { Aviso, Encabezado, Pantalla } from '@/components/layout';
import { Boton, CampoTexto, Texto } from '@/components/ui';
import { useSesion } from '@/features/auth/session';
import { esApiError, mensajeDeError } from '@/services/api/client';
import { colors, spacing } from '@/theme/tokens';

const CONSECUENCIAS = [
  'Se borran tu cuenta, tus datos personales y las tarjetas guardadas.',
  'Tus viajes y comprobantes se conservan sin tu nombre, por obligación contable.',
  'No se puede deshacer.',
];

/**
 * Baja de la cuenta del pasajero (`DELETE /auth/me`, exigencia de Google
 * Play). Los conductores y administradores no pueden darse de baja solos.
 * Si sale bien, la sesión se cierra localmente y el login muestra el aviso.
 */
export function EliminarCuenta() {
  const router = useRouter();
  const { eliminarCuenta } = useSesion();
  const { confirmar } = useDialogo();
  const [password, setPassword] = useState('');
  const [errorCampo, setErrorCampo] = useState<string | undefined>();
  const [errorGeneral, setErrorGeneral] = useState<string | null>(null);
  const [viajeActivo, setViajeActivo] = useState<{ mensaje: string; id: number | null } | null>(null);
  const [enviando, setEnviando] = useState(false);

  const eliminar = async () => {
    if (enviando) return;
    setErrorGeneral(null);
    setViajeActivo(null);
    if (!password) {
      setErrorCampo('Ingresá tu contraseña actual.');
      return;
    }
    setErrorCampo(undefined);

    const confirmado = await confirmar({
      titulo: 'Eliminar mi cuenta',
      mensaje: 'Se borran tu cuenta y tus datos personales. No se puede deshacer.',
      icono: 'delete-forever',
      tono: 'peligro',
      textoConfirmar: 'Eliminar',
    });
    if (!confirmado) return;

    setEnviando(true);
    try {
      await eliminarCuenta(password);
      // La sesión se cerró: el layout raíz lleva al login con el aviso.
    } catch (error) {
      if (esApiError(error) && (error.status === 422 || error.status === 429)) {
        const delCampo = error.errorDe('password_actual');
        setErrorCampo(delCampo);
        if (!delCampo) setErrorGeneral(error.message);
      } else if (esApiError(error) && error.status === 409) {
        const id = Number(error.cuerpo.viaje_activo_id);
        setViajeActivo({ mensaje: error.message, id: Number.isInteger(id) && id > 0 ? id : null });
      } else {
        setErrorGeneral(mensajeDeError(error));
      }
      setEnviando(false);
    }
  };

  return (
    <Pantalla encabezado={<Encabezado titulo="Eliminar mi cuenta" alVolver={() => router.back()} />} estiloContenido={{ gap: spacing.lg }}>
      <View style={{ gap: spacing.sm }}>
        <Texto variante="bodyLg">Si eliminás tu cuenta:</Texto>
        {CONSECUENCIAS.map((texto) => (
          <Texto key={texto} color={colors.onSurfaceVariant}>
            {`•  ${texto}`}
          </Texto>
        ))}
      </View>

      {viajeActivo ? (
        <View style={{ gap: spacing.sm }}>
          <Aviso icono="directions-car" tono="alerta" texto={viajeActivo.mensaje} />
          {viajeActivo.id ? (
            <Boton
              titulo="Ver mi viaje"
              variante="secundario"
              onPress={() => router.push(`/cliente/viaje/${viajeActivo.id}` as Href)}
              testID="eliminar-ver-viaje"
            />
          ) : null}
        </View>
      ) : null}
      {errorGeneral ? <Aviso icono="error-outline" tono="error" texto={errorGeneral} /> : null}

      <CampoTexto
        etiqueta="Contraseña actual"
        icono="lock-outline"
        secreto
        autoComplete="current-password"
        value={password}
        onChangeText={setPassword}
        error={errorCampo}
        testID="eliminar-password"
      />
      <Boton
        titulo="Eliminar mi cuenta"
        icono="delete-forever"
        variante="peligro"
        onPress={() => void eliminar()}
        cargando={enviando}
        testID="eliminar-confirmar"
      />
    </Pantalla>
  );
}
