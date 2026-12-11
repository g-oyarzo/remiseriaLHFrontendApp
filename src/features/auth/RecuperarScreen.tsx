import { useRouter } from 'expo-router';
import { useState } from 'react';
import { View } from 'react-native';

import { Aviso, Encabezado, Pantalla } from '@/components/layout';
import { Boton, CampoTexto, Texto } from '@/components/ui';
import { esApiError, mensajeDeError } from '@/services/api/client';
import { auth } from '@/services/api/endpoints';
import { colors, spacing } from '@/theme/tokens';

const EMAIL_VALIDO = /^[^\s@]+@[^\s@]+\.[^\s@]+$/;

/**
 * BK-01 / MOB-002 (2026-12-01): recuperación de contraseña en dos pasos.
 * 1) `POST /auth/password/olvide` (siempre la misma respuesta, no revela si
 *    el email existe). 2) `POST /auth/password/restablecer` con el código de
 *    6 dígitos que llega por correo.
 */
export function RecuperarScreen() {
  const router = useRouter();
  const [paso, setPaso] = useState<'email' | 'codigo' | 'listo'>('email');
  const [email, setEmail] = useState('');
  const [codigo, setCodigo] = useState('');
  const [password, setPassword] = useState('');
  const [confirmacion, setConfirmacion] = useState('');
  const [aviso, setAviso] = useState<string | null>(null);
  const [errores, setErrores] = useState<{ email?: string; codigo?: string; password?: string; confirmacion?: string; general?: string }>({});
  const [enviando, setEnviando] = useState(false);

  const pedirCodigo = async () => {
    if (!EMAIL_VALIDO.test(email.trim())) {
      setErrores({ email: 'Ingresá un correo electrónico válido.' });
      return;
    }
    setErrores({});
    setEnviando(true);
    try {
      const respuesta = await auth.olvidePassword(email.trim());
      setAviso(respuesta.message);
      setPaso('codigo');
    } catch (error) {
      setErrores({
        general: esApiError(error) && error.status === 429 ? 'Hiciste demasiados pedidos. Esperá un rato antes de volver a intentar.' : mensajeDeError(error),
      });
    } finally {
      setEnviando(false);
    }
  };

  const restablecer = async () => {
    const nuevos: typeof errores = {};
    if (!/^\d{6}$/.test(codigo)) nuevos.codigo = 'El código tiene 6 dígitos.';
    if (password.length < 8) nuevos.password = 'La contraseña debe tener al menos 8 caracteres.';
    if (password !== confirmacion) nuevos.confirmacion = 'Las contraseñas no coinciden.';
    setErrores(nuevos);
    if (Object.keys(nuevos).length) return;

    setEnviando(true);
    try {
      await auth.restablecerPassword({ email: email.trim(), codigo, password, password_confirmation: confirmacion });
      setPaso('listo');
    } catch (error) {
      if (esApiError(error) && error.status === 422) {
        setErrores({ codigo: error.errorDe('codigo'), password: error.errorDe('password'), general: error.errorDe('codigo') ? undefined : error.message });
      } else {
        setErrores({ general: mensajeDeError(error) });
      }
    } finally {
      setEnviando(false);
    }
  };

  return (
    <Pantalla encabezado={<Encabezado titulo="Recuperar contraseña" alVolver={() => router.back()} />} estiloContenido={{ gap: spacing.lg }}>
      {paso === 'listo' ? (
        <View style={{ gap: spacing.lg }}>
          <Aviso icono="check-circle-outline" tono="exito" texto="Tu contraseña se cambió. Ya podés ingresar con la nueva." />
          <Boton titulo="Ir a iniciar sesión" onPress={() => router.replace('/login')} testID="recuperar-ir-login" />
        </View>
      ) : (
        <>
          <Texto color={colors.onSurfaceVariant}>
            {paso === 'email'
              ? 'Ingresá el correo de tu cuenta. Si está registrado, te enviamos un código de 6 dígitos.'
              : 'Ingresá el código que recibiste por correo y elegí tu nueva contraseña.'}
          </Texto>
          {aviso && paso === 'codigo' ? <Aviso icono="mail-outline" texto={aviso} /> : null}
          {errores.general ? <Aviso icono="error-outline" texto={errores.general} tono="error" /> : null}

          {paso === 'email' ? (
            <>
              <CampoTexto
                etiqueta="Correo electrónico"
                icono="mail-outline"
                autoCapitalize="none"
                autoComplete="email"
                keyboardType="email-address"
                value={email}
                onChangeText={setEmail}
                error={errores.email}
                testID="recuperar-email"
              />
              <Boton titulo="Enviar código" onPress={pedirCodigo} cargando={enviando} testID="recuperar-enviar" />
            </>
          ) : (
            <>
              <CampoTexto
                etiqueta="Código"
                icono="pin"
                keyboardType="number-pad"
                autoComplete="one-time-code"
                textContentType="oneTimeCode"
                maxLength={6}
                value={codigo}
                onChangeText={(t) => setCodigo(t.replace(/\D/g, ''))}
                error={errores.codigo}
                testID="recuperar-codigo"
              />
              <CampoTexto
                etiqueta="Nueva contraseña"
                icono="lock-outline"
                secreto
                autoComplete="new-password"
                value={password}
                onChangeText={setPassword}
                error={errores.password}
                testID="recuperar-password"
              />
              <CampoTexto
                etiqueta="Repetir contraseña"
                icono="lock-outline"
                secreto
                autoComplete="new-password"
                value={confirmacion}
                onChangeText={setConfirmacion}
                error={errores.confirmacion}
                testID="recuperar-confirmacion"
              />
              <Boton titulo="Cambiar contraseña" onPress={restablecer} cargando={enviando} testID="recuperar-restablecer" />
              <Boton titulo="Pedir otro código" variante="texto" onPress={() => setPaso('email')} />
            </>
          )}
        </>
      )}
    </Pantalla>
  );
}
