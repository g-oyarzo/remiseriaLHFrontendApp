import { useRouter } from 'expo-router';
import { useState } from 'react';

import { Aviso, Encabezado, Pantalla } from '@/components/layout';
import { Boton, CampoTexto, Texto } from '@/components/ui';
import { useSesion } from '@/features/auth/session';
import { esApiError, mensajeDeError } from '@/services/api/client';
import { colors, spacing } from '@/theme/tokens';

/**
 * BK-14 / MOB-002 (2026-12-01): cambio de la propia contraseña
 * (`PUT /auth/password`). El backend cierra las demás sesiones y devuelve un
 * token nuevo para este teléfono (la sesión actual sigue abierta).
 */
export function CambiarClave() {
  const router = useRouter();
  const { cambiarPassword } = useSesion();
  const [actual, setActual] = useState('');
  const [nueva, setNueva] = useState('');
  const [confirmacion, setConfirmacion] = useState('');
  const [errores, setErrores] = useState<{ actual?: string; nueva?: string; confirmacion?: string; general?: string }>({});
  const [enviando, setEnviando] = useState(false);
  const [listo, setListo] = useState(false);

  const guardar = async () => {
    const nuevos: typeof errores = {};
    if (!actual) nuevos.actual = 'Ingresá tu contraseña actual.';
    if (nueva.length < 8) nuevos.nueva = 'La contraseña debe tener al menos 8 caracteres.';
    else if (nueva === actual) nuevos.nueva = 'Elegí una contraseña distinta de la actual.';
    if (nueva !== confirmacion) nuevos.confirmacion = 'Las contraseñas no coinciden.';
    setErrores(nuevos);
    if (Object.keys(nuevos).length) return;

    setEnviando(true);
    try {
      await cambiarPassword({ password_actual: actual, password: nueva, password_confirmation: confirmacion });
      setListo(true);
    } catch (error) {
      if (esApiError(error) && (error.status === 422 || error.status === 429)) {
        setErrores({ actual: error.errorDe('password_actual'), nueva: error.errorDe('password'), general: error.errorDe('password_actual') || error.errorDe('password') ? undefined : error.message });
      } else {
        setErrores({ general: mensajeDeError(error) });
      }
    } finally {
      setEnviando(false);
    }
  };

  return (
    <Pantalla encabezado={<Encabezado titulo="Cambiar contraseña" alVolver={() => router.back()} />} estiloContenido={{ gap: spacing.lg }}>
      {listo ? (
        <>
          <Aviso icono="check-circle-outline" tono="exito" texto="Tu contraseña se actualizó. Las sesiones en otros teléfonos se cerraron." />
          <Boton titulo="Volver" onPress={() => router.back()} testID="clave-volver" />
        </>
      ) : (
        <>
          <Texto color={colors.onSurfaceVariant}>Al cambiarla se cierra tu sesión en otros teléfonos. En este seguís conectado.</Texto>
          {errores.general ? <Aviso icono="error-outline" texto={errores.general} tono="error" /> : null}
          <CampoTexto etiqueta="Contraseña actual" icono="lock-outline" secreto autoComplete="current-password" value={actual} onChangeText={setActual} error={errores.actual} testID="clave-actual" />
          <CampoTexto etiqueta="Nueva contraseña" icono="lock-outline" secreto autoComplete="new-password" value={nueva} onChangeText={setNueva} error={errores.nueva} testID="clave-nueva" />
          <CampoTexto etiqueta="Repetir nueva contraseña" icono="lock-outline" secreto autoComplete="new-password" value={confirmacion} onChangeText={setConfirmacion} error={errores.confirmacion} testID="clave-confirmacion" />
          <Boton titulo="Guardar" onPress={guardar} cargando={enviando} testID="clave-guardar" />
        </>
      )}
    </Pantalla>
  );
}
