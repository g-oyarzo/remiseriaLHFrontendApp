import { useCallback, useEffect, useState } from 'react';

import { useDialogo, type OpcionesDialogo } from '@/components/dialogo';
import { useCuenta, useSesion } from '@/features/auth/session';
import { mensajeDeError } from '@/services/api/client';
import { conductor } from '@/services/api/endpoints';
import { alEnviarUbicacion, type ResultadoEnvio } from '@/services/location/backgroundTask';
import {
  detenerSeguimiento,
  iniciarSeguimiento,
  pedirPermisoSegundoPlano,
  permisoSegundoPlanoConcedido,
  type ModoSeguimiento,
} from '@/services/location/driverTracking';

// Divulgación previa exigida por Android/Google Play antes de pedir la
// ubicación en segundo plano.
const EXPLICACION_SEGUNDO_PLANO: OpcionesDialogo = {
  titulo: 'Ubicación mientras estás en servicio',
  mensaje:
    'Remisería LH comparte tu ubicación con la central, también con la app cerrada o la pantalla apagada, solo mientras estés en servicio. Se usa para ofrecerte viajes cercanos y para que el pasajero vea dónde estás. Al salir de servicio deja de enviarse.',
  icono: 'my-location',
  textoConfirmar: 'Permitir',
  textoCancelar: 'Solo con la app abierta',
};

/**
 * Estado de servicio del conductor (`PATCH /conductor/estado-servicio`) y
 * transmisión de su GPS. La ubicación se envía solo en servicio.
 */
export function useServicio(tieneViajeActivo: boolean) {
  const cuenta = useCuenta();
  const { recargarCuenta } = useSesion();
  const { confirmar } = useDialogo();
  const [enServicio, setEnServicio] = useState(Boolean(cuenta.conductor?.en_servicio));
  const [cambiando, setCambiando] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const [modo, setModo] = useState<ModoSeguimiento | null>(null);
  const [ultimoEnvio, setUltimoEnvio] = useState<ResultadoEnvio | null>(null);

  useEffect(() => alEnviarUbicacion(setUltimoEnvio), []);

  // Al abrir la app con el conductor en servicio (o con un viaje activo),
  // se reanuda la transmisión.
  useEffect(() => {
    if (!enServicio && !tieneViajeActivo) return;
    let cancelado = false;
    iniciarSeguimiento()
      .then((m) => !cancelado && setModo(m))
      .catch((e: unknown) => !cancelado && setError(e instanceof Error ? e.message : 'No se pudo activar el GPS.'));
    return () => {
      cancelado = true;
    };
  }, [enServicio, tieneViajeActivo]);

  const cambiar = useCallback(
    async (nuevo: boolean) => {
      setError(null);
      if (!nuevo && tieneViajeActivo) {
        setError('Terminá el viaje activo antes de salir de servicio.');
        return;
      }
      setCambiando(true);
      try {
        if (nuevo) {
          if (!(await permisoSegundoPlanoConcedido()) && (await confirmar(EXPLICACION_SEGUNDO_PLANO))) {
            await pedirPermisoSegundoPlano();
          }
          setModo(await iniciarSeguimiento());
          await conductor.cambiarServicio(true);
        } else {
          await conductor.cambiarServicio(false);
          await detenerSeguimiento();
          setModo(null);
        }
        setEnServicio(nuevo);
        void recargarCuenta().catch(() => undefined);
      } catch (e) {
        if (nuevo) await detenerSeguimiento();
        setError(e instanceof Error && !('status' in e) ? e.message : mensajeDeError(e));
      } finally {
        setCambiando(false);
      }
    },
    [confirmar, recargarCuenta, tieneViajeActivo],
  );

  return { enServicio, cambiando, error, modo, ultimoEnvio, cambiar };
}
