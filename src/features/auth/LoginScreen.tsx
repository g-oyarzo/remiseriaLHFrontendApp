import { Link, Redirect, type Href } from 'expo-router';
import { useState } from 'react';
import { View } from 'react-native';

import { Aviso, Pantalla } from '@/components/layout';
import { Boton, CampoTexto, Logo, Texto } from '@/components/ui';
import { esApiError, mensajeDeError } from '@/services/api/client';
import { colors, spacing } from '@/theme/tokens';

import { useSesion } from './session';

const EMAIL_VALIDO = /^[^\s@]+@[^\s@]+\.[^\s@]+$/;

/**
 * Inicio de sesión. Referencia: Diseño/inicio_de_sesi_n.
 * "¿Olvidaste tu contraseña?" lleva a /recuperar (BK-01, 2026-12-01).
 */
export function LoginScreen() {
  const { estado, iniciarSesion, aviso, limpiarAviso } = useSesion();
  const [email, setEmail] = useState('');
  const [password, setPassword] = useState('');
  const [errores, setErrores] = useState<{ email?: string; password?: string; general?: string }>({});
  const [enviando, setEnviando] = useState(false);

  if (estado === 'autenticado') return <Redirect href="/" />;

  const enviar = async () => {
    const nuevos: typeof errores = {};
    if (!EMAIL_VALIDO.test(email.trim())) nuevos.email = 'Ingresá un correo electrónico válido.';
    if (!password) nuevos.password = 'Ingresá tu contraseña.';
    setErrores(nuevos);
    if (Object.keys(nuevos).length) return;

    limpiarAviso();
    setEnviando(true);
    try {
      await iniciarSesion(email, password);
    } catch (error) {
      if (esApiError(error) && error.status === 401) {
        setErrores({ general: 'Correo o contraseña incorrectos.' });
      } else if (esApiError(error) && error.status === 422) {
        setErrores({ email: error.errorDe('email'), password: error.errorDe('password'), general: error.message });
      } else {
        setErrores({ general: mensajeDeError(error) });
      }
    } finally {
      setEnviando(false);
    }
  };

  return (
    <Pantalla estiloContenido={{ paddingTop: spacing.xxl * 1.5, gap: spacing.xl }}>
      <View style={{ alignItems: 'center', gap: spacing.md }}>
        <Logo tamano={96} />
        <Texto variante="headlineSm" color={colors.primary}>
          Remisería LH
        </Texto>
        <Texto variante="bodyLg" color={colors.onSurfaceVariant}>
          Bienvenido de nuevo
        </Texto>
      </View>

      {aviso ? <Aviso icono="info" texto={aviso} tono="alerta" /> : null}
      {errores.general ? <Aviso icono="error-outline" texto={errores.general} tono="error" /> : null}

      <CampoTexto
        etiqueta="Correo electrónico"
        icono="mail-outline"
        placeholder="tu@correo.com"
        autoCapitalize="none"
        autoComplete="email"
        keyboardType="email-address"
        textContentType="emailAddress"
        value={email}
        onChangeText={setEmail}
        error={errores.email}
        testID="login-email"
      />
      <CampoTexto
        etiqueta="Contraseña"
        icono="lock-outline"
        placeholder="Tu contraseña"
        secreto
        autoComplete="current-password"
        textContentType="password"
        value={password}
        onChangeText={setPassword}
        onSubmitEditing={enviar}
        error={errores.password}
        testID="login-password"
      />
      <Boton titulo="Iniciar sesión" iconoFinal="arrow-forward" onPress={enviar} cargando={enviando} testID="login-enviar" />
      <Link href={'/recuperar' as Href} accessibilityRole="link" style={{ alignSelf: 'center' }} testID="login-olvide">
        <Texto variante="labelMd" color={colors.primary}>
          ¿Olvidaste tu contraseña?
        </Texto>
      </Link>

      <View style={{ flexDirection: 'row', justifyContent: 'center', gap: spacing.sm }}>
        <Texto color={colors.onSurfaceVariant}>¿No tenés cuenta?</Texto>
        <Link href="/registro" accessibilityRole="link">
          <Texto variante="labelMd" color={colors.primary}>
            Registrate
          </Texto>
        </Link>
      </View>
      <Texto variante="labelSm" color={colors.onSurfaceVariant} alineacion="center">
        Los conductores ingresan con la cuenta que les da la remisería.
      </Texto>
    </Pantalla>
  );
}
