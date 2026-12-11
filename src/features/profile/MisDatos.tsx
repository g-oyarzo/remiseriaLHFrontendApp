import { useRouter, type Href } from 'expo-router';
import { useState } from 'react';

import { Aviso, Encabezado, Pantalla } from '@/components/layout';
import { Boton, CampoTexto, FilaDato, Separador, Tarjeta, Texto } from '@/components/ui';
import { useCuenta, useSesion } from '@/features/auth/session';
import { esApiError, mensajeDeError } from '@/services/api/client';
import { colors, spacing } from '@/theme/tokens';

const EMAIL_VALIDO = /^[^\s@]+@[^\s@]+\.[^\s@]+$/;
const TELEFONO_VALIDO = /^\+?[\d\s\-()]{6,30}$/;

/**
 * Datos de la propia cuenta (`GET /auth/me`). Desde 2026-12-01 (BK-14 /
 * MOB-002) se pueden editar el teléfono y el email (`PATCH /auth/me`; el
 * email exige la contraseña actual) y cambiar la contraseña. Nombre, apellido
 * y DNI los corrige la remisería.
 */
export function MisDatos() {
  const cuenta = useCuenta();
  const router = useRouter();
  const { recargarCuenta, actualizarDatos } = useSesion();
  const vehiculo = cuenta.conductor?.vehiculo;
  const base = cuenta.rol === 'conductor' ? '/conductor' : '/cliente';

  const [editando, setEditando] = useState(false);
  const [telefono, setTelefono] = useState(cuenta.persona.telefono ?? '');
  const [email, setEmail] = useState(cuenta.email);
  const [password, setPassword] = useState('');
  const [errores, setErrores] = useState<{ telefono?: string; email?: string; password?: string; general?: string }>({});
  const [guardando, setGuardando] = useState(false);
  const [guardado, setGuardado] = useState(false);

  const cambiaEmail = email.trim().toLowerCase() !== cuenta.email.toLowerCase();

  const cancelar = () => {
    setTelefono(cuenta.persona.telefono ?? '');
    setEmail(cuenta.email);
    setPassword('');
    setErrores({});
    setEditando(false);
  };

  const guardar = async () => {
    const nuevos: typeof errores = {};
    if (telefono.trim() && !TELEFONO_VALIDO.test(telefono.trim())) nuevos.telefono = 'Ingresá un teléfono válido.';
    if (!EMAIL_VALIDO.test(email.trim())) nuevos.email = 'Ingresá un correo electrónico válido.';
    if (cambiaEmail && !password) nuevos.password = 'Para cambiar el correo, ingresá tu contraseña.';
    setErrores(nuevos);
    if (Object.keys(nuevos).length) return;

    setGuardando(true);
    try {
      await actualizarDatos({
        telefono: telefono.trim() || null,
        ...(cambiaEmail ? { email: email.trim(), password_actual: password } : {}),
      });
      setPassword('');
      setEditando(false);
      setGuardado(true);
    } catch (error) {
      if (esApiError(error) && (error.status === 422 || error.status === 429)) {
        setErrores({
          telefono: error.errorDe('telefono'),
          email: error.errorDe('email'),
          password: error.errorDe('password_actual'),
          general: error.errorDe('telefono') || error.errorDe('email') || error.errorDe('password_actual') ? undefined : error.message,
        });
      } else {
        setErrores({ general: mensajeDeError(error) });
      }
    } finally {
      setGuardando(false);
    }
  };

  return (
    <Pantalla encabezado={<Encabezado titulo="Mis datos" alVolver={() => router.back()} />} alRefrescar={() => void recargarCuenta().catch(() => undefined)} estiloContenido={{ gap: spacing.lg }}>
      {guardado && !editando ? <Aviso icono="check-circle-outline" tono="exito" texto="Tus datos se actualizaron." /> : null}
      {errores.general ? <Aviso icono="error-outline" texto={errores.general} tono="error" /> : null}

      <Tarjeta>
        <FilaDato etiqueta="Nombre" valor={cuenta.persona.nombre} />
        <Separador />
        <FilaDato etiqueta="Apellido" valor={cuenta.persona.apellido} />
        <Separador />
        <FilaDato etiqueta="DNI" valor={cuenta.persona.dni ?? '—'} />
        {!editando ? (
          <>
            <Separador />
            <FilaDato etiqueta="Teléfono" valor={cuenta.persona.telefono || '—'} />
            <Separador />
            <FilaDato etiqueta="Correo" valor={cuenta.email} />
          </>
        ) : null}
      </Tarjeta>

      {editando ? (
        <Tarjeta estilo={{ gap: spacing.md }}>
          <CampoTexto etiqueta="Teléfono" icono="phone" keyboardType="phone-pad" value={telefono} onChangeText={setTelefono} error={errores.telefono} testID="datos-telefono" />
          <CampoTexto
            etiqueta="Correo electrónico"
            icono="mail-outline"
            autoCapitalize="none"
            keyboardType="email-address"
            value={email}
            onChangeText={setEmail}
            error={errores.email}
            testID="datos-email"
          />
          {cambiaEmail ? (
            <CampoTexto
              etiqueta="Contraseña actual"
              icono="lock-outline"
              secreto
              autoComplete="current-password"
              value={password}
              onChangeText={setPassword}
              error={errores.password}
              testID="datos-password"
            />
          ) : null}
          <Boton titulo="Guardar cambios" onPress={guardar} cargando={guardando} testID="datos-guardar" />
          <Boton titulo="Cancelar" variante="texto" onPress={cancelar} deshabilitado={guardando} />
        </Tarjeta>
      ) : (
        <Boton
          titulo="Editar teléfono o correo"
          variante="secundario"
          icono="edit"
          onPress={() => {
            setGuardado(false);
            setEditando(true);
          }}
          testID="datos-editar"
        />
      )}
      <Boton titulo="Cambiar contraseña" variante="neutro" icono="lock-outline" onPress={() => router.push(`${base}/clave` as Href)} testID="datos-cambiar-clave" />

      {cuenta.rol === 'conductor' ? (
        <Tarjeta>
          <Texto variante="headlineSm">Vehículo asignado</Texto>
          {vehiculo ? (
            <>
              <FilaDato etiqueta="Modelo" valor={[vehiculo.marca?.nombre, vehiculo.modelo].filter(Boolean).join(' ') || '—'} />
              <FilaDato etiqueta="Color" valor={vehiculo.color ?? '—'} />
              <FilaDato etiqueta="Patente" valor={vehiculo.patente?.toUpperCase() ?? '—'} />
            </>
          ) : (
            <Texto color={colors.onSurfaceVariant}>No tenés un vehículo asignado. Sin vehículo no recibís viajes: consultá con la central.</Texto>
          )}
        </Tarjeta>
      ) : null}
      <Texto variante="labelSm" color={colors.onSurfaceVariant}>
        Para corregir tu nombre o DNI, comunicate con la remisería.
      </Texto>
    </Pantalla>
  );
}
