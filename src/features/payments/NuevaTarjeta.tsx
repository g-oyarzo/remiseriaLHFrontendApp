import { useQuery, useQueryClient } from '@tanstack/react-query';
import { router } from 'expo-router';
import { useState } from 'react';
import { Pressable, View } from 'react-native';
import { SafeAreaView } from 'react-native-safe-area-context';

import { claves } from '@/app-config/queryClient';
import { Aviso, Cargando, Encabezado, VistaError } from '@/components/layout';
import { Icono, Texto } from '@/components/ui';
import { esApiError, mensajeDeError } from '@/services/api/client';
import { pagos } from '@/services/api/endpoints';
import { colors, spacing } from '@/theme/tokens';

import { CamposSegurosMercadoPago } from './CamposSegurosMercadoPago';
import { tipoDeTarjeta } from './mercadoPago';

/**
 * Vincular una tarjeta. Primero el consentimiento explícito (versión
 * `consentimiento_version` del backend) y recién después el formulario
 * seguro de Mercado Pago. El cobro automático sin CVV no se ofrece mientras
 * el backend informe `pagos_automaticos: false`.
 */
export function NuevaTarjeta() {
  const queryClient = useQueryClient();
  const configuracion = useQuery({ queryKey: claves.configuracionMp, queryFn: pagos.configuracionMercadoPago });
  const [acepto, setAcepto] = useState(false);
  const [mostrarFormulario, setMostrarFormulario] = useState(false);
  const [guardando, setGuardando] = useState(false);
  const [error, setError] = useState<string | null>(null);
  // Clave para remontar el formulario: el token es de un solo uso.
  const [intento, setIntento] = useState(0);

  const encabezado = <Encabezado titulo="Agregar tarjeta" />;
  const wrap = (contenido: React.ReactNode) => (
    <SafeAreaView style={{ flex: 1, backgroundColor: colors.surface }} edges={['top', 'bottom']}>
      {encabezado}
      {contenido}
    </SafeAreaView>
  );

  if (configuracion.isLoading) return wrap(<Cargando />);
  if (configuracion.error || !configuracion.data?.public_key || !configuracion.data.tarjetas_guardadas) {
    return wrap(<VistaError error={configuracion.error} titulo="No se pueden guardar tarjetas ahora" alReintentar={() => configuracion.refetch()} />);
  }
  const { public_key: publicKey, consentimiento_version: version } = configuracion.data;

  const vincular = async (token: string, paymentMethodId: string | null, paymentTypeId: string | null) => {
    const tipo = tipoDeTarjeta(paymentTypeId);
    if (!paymentMethodId || !tipo) {
      setError('No pudimos identificar la tarjeta. Revisá el número e intentá de nuevo.');
      setIntento((n) => n + 1);
      return;
    }
    setGuardando(true);
    setError(null);
    try {
      await pagos.vincularTarjeta({ token, payment_method_id: paymentMethodId, tipo, acepto_guardar_tarjeta: true });
      await queryClient.invalidateQueries({ queryKey: claves.mediosPago });
      router.back();
    } catch (e) {
      if (esApiError(e) && e.status === 409) setError('Esa tarjeta ya está guardada.');
      else if (esApiError(e) && e.status === 429) setError(mensajeDeError(e));
      else setError(mensajeDeError(e, 'Mercado Pago no pudo validar la tarjeta.'));
      setIntento((n) => n + 1);
    } finally {
      setGuardando(false);
    }
  };

  if (!mostrarFormulario) {
    return wrap(
      <View style={{ padding: spacing.margin, gap: spacing.lg }}>
        <Texto variante="headlineSm">Antes de guardar tu tarjeta</Texto>
        <Texto color={colors.onSurfaceVariant}>
          Tu tarjeta se guarda en Mercado Pago, no en Remisería LH ni en este teléfono. Vamos a guardar solo la marca, los últimos
          cuatro dígitos y el vencimiento para que la reconozcas. En cada pago te vamos a pedir el código de seguridad. Podés
          eliminarla cuando quieras desde Métodos de pago.
        </Texto>
        <Pressable
          accessibilityRole="checkbox"
          accessibilityState={{ checked: acepto }}
          onPress={() => setAcepto((v) => !v)}
          style={{ flexDirection: 'row', gap: spacing.md, alignItems: 'flex-start' }}>
          <Icono nombre={acepto ? 'check-box' : 'check-box-outline-blank'} color={colors.primary} />
          <Texto estilo={{ flex: 1 }}>Acepto guardar esta tarjeta en Mercado Pago para pagar mis viajes (versión {version}).</Texto>
        </Pressable>
        <Pressable
          accessibilityRole="button"
          accessibilityState={{ disabled: !acepto }}
          disabled={!acepto}
          onPress={() => setMostrarFormulario(true)}
          style={{ opacity: acepto ? 1 : 0.5, backgroundColor: colors.primaryContainer, borderRadius: 8, minHeight: 48, alignItems: 'center', justifyContent: 'center' }}>
          <Texto variante="labelMd" color={colors.onPrimary}>
            Continuar
          </Texto>
        </Pressable>
      </View>,
    );
  }

  return wrap(
    <View style={{ flex: 1 }}>
      <View style={{ paddingHorizontal: spacing.margin, paddingTop: spacing.md, gap: spacing.sm }}>
        {error ? <Aviso icono="error-outline" tono="error" texto={error} /> : null}
        {guardando ? <Aviso icono="hourglass-top" tono="info" texto="Validando la tarjeta con Mercado Pago…" /> : null}
      </View>
      <CamposSegurosMercadoPago
        key={intento}
        publicKey={publicKey}
        modo="nueva"
        textoBoton="Guardar tarjeta"
        alResultado={(r) => {
          if (r.tipo === 'token') void vincular(r.token, r.paymentMethodId, r.paymentTypeId);
          else setError(r.mensaje);
        }}
      />
    </View>,
  );
}
