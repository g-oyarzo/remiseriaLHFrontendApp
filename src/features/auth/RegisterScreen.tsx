import { Redirect } from 'expo-router';
import { useState } from 'react';

import { Aviso, Encabezado, Pantalla } from '@/components/layout';
import { Boton, CampoTexto, Texto } from '@/components/ui';
import { esApiError, mensajeDeError } from '@/services/api/client';
import type { DatosRegistro } from '@/services/api/endpoints';
import { colors } from '@/theme/tokens';

import { useSesion } from './session';

type Campos = DatosRegistro;
type Errores = Partial<Record<keyof Campos | 'general', string>>;

/** Validación local alineada con AuthController::register (backend). */
export function validarRegistro(c: Campos): Errores {
  const e: Errores = {};
  if (!/^\d{7,8}$/.test(c.dni.trim())) e.dni = 'Ingresá tu DNI sin puntos (7 u 8 dígitos).';
  if (!c.nombre.trim()) e.nombre = 'Ingresá tu nombre.';
  if (!c.apellido.trim()) e.apellido = 'Ingresá tu apellido.';
  if (c.telefono && !/^[\d\s+()-]{6,30}$/.test(c.telefono.trim())) e.telefono = 'Ingresá un teléfono válido.';
  if (!/^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(c.email.trim())) e.email = 'Ingresá un correo electrónico válido.';
  if (c.password.length < 8) e.password = 'La contraseña debe tener al menos 8 caracteres.';
  if (c.password !== c.password_confirmation) e.password_confirmation = 'Las contraseñas no coinciden.';
  return e;
}

/** Registro de pasajeros (único rol auto-registrable en el backend). */
export function RegisterScreen() {
  const { estado, registrarse } = useSesion();
  const [campos, setCampos] = useState<Campos>({
    dni: '',
    nombre: '',
    apellido: '',
    telefono: '',
    email: '',
    password: '',
    password_confirmation: '',
  });
  const [errores, setErrores] = useState<Errores>({});
  const [enviando, setEnviando] = useState(false);

  if (estado === 'autenticado') return <Redirect href="/" />;

  const cambiar = (campo: keyof Campos) => (valor: string) => setCampos((c) => ({ ...c, [campo]: valor }));

  const enviar = async () => {
    const nuevos = validarRegistro(campos);
    setErrores(nuevos);
    if (Object.keys(nuevos).length) return;
    setEnviando(true);
    try {
      await registrarse({
        ...campos,
        dni: campos.dni.trim(),
        nombre: campos.nombre.trim(),
        apellido: campos.apellido.trim(),
        email: campos.email.trim(),
        telefono: campos.telefono?.trim() || undefined,
      });
    } catch (error) {
      if (esApiError(error) && error.status === 422) {
        setErrores({
          dni: error.errorDe('dni'),
          email: error.errorDe('email'),
          password: error.errorDe('password'),
          general: error.message,
        });
      } else {
        setErrores({ general: mensajeDeError(error) });
      }
    } finally {
      setEnviando(false);
    }
  };

  return (
    <Pantalla
      encabezado={<Encabezado titulo="Crear cuenta" />}
      pie={<Boton titulo="Crear cuenta" onPress={enviar} cargando={enviando} testID="registro-enviar" />}>
      <Texto color={colors.onSurfaceVariant}>Registrate como pasajero para pedir y reservar viajes.</Texto>
      {errores.general ? <Aviso icono="error-outline" texto={errores.general} tono="error" /> : null}
      <CampoTexto etiqueta="DNI" keyboardType="number-pad" value={campos.dni} onChangeText={cambiar('dni')} error={errores.dni} maxLength={8} />
      <CampoTexto etiqueta="Nombre" autoComplete="given-name" value={campos.nombre} onChangeText={cambiar('nombre')} error={errores.nombre} maxLength={100} />
      <CampoTexto etiqueta="Apellido" autoComplete="family-name" value={campos.apellido} onChangeText={cambiar('apellido')} error={errores.apellido} maxLength={100} />
      <CampoTexto etiqueta="Teléfono (opcional)" keyboardType="phone-pad" autoComplete="tel" value={campos.telefono} onChangeText={cambiar('telefono')} error={errores.telefono} maxLength={30} />
      <CampoTexto
        etiqueta="Correo electrónico"
        icono="mail-outline"
        autoCapitalize="none"
        keyboardType="email-address"
        autoComplete="email"
        value={campos.email}
        onChangeText={cambiar('email')}
        error={errores.email}
      />
      <CampoTexto etiqueta="Contraseña" icono="lock-outline" secreto autoComplete="new-password" value={campos.password} onChangeText={cambiar('password')} error={errores.password} />
      <CampoTexto
        etiqueta="Repetir contraseña"
        icono="lock-outline"
        secreto
        autoComplete="new-password"
        value={campos.password_confirmation}
        onChangeText={cambiar('password_confirmation')}
        error={errores.password_confirmation}
      />
    </Pantalla>
  );
}
