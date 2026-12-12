import { File, Paths } from 'expo-file-system';
import * as Sharing from 'expo-sharing';
import { useState } from 'react';

import { ApiError, encabezadosAutenticados, mensajeDeError, urlApi } from '@/services/api/client';

/**
 * Descarga del comprobante PDF (`GET /viajes/{id}/comprobante`).
 *
 * La URL es privada: se pide con el token Bearer y nunca se comparte ni se
 * abre en un navegador. El archivo se guarda en la caché de la app (la
 * borra el sistema cuando necesita espacio) y se abre con la hoja de
 * compartir del sistema, desde donde el usuario lo ve o lo guarda.
 * El backend lo emite solo con el pago confirmado (si no, 409).
 */
export async function descargarComprobante(viajeId: number): Promise<File> {
  const destino = new File(Paths.cache, `comprobante-viaje-${viajeId}.pdf`);
  if (destino.exists) destino.delete();
  try {
    return await File.downloadFileAsync(urlApi(`/viajes/${viajeId}/comprobante`), destino, {
      headers: encabezadosAutenticados(),
    });
  } catch (error) {
    // downloadFileAsync rechaza las respuestas no 2xx sin cuerpo legible.
    const mensaje = error instanceof Error ? error.message : '';
    const status = Number(/\b(4\d\d|5\d\d)\b/.exec(mensaje)?.[1] ?? 0);
    if (status === 409) {
      throw new ApiError({ tipo: 'http', status, mensaje: 'El comprobante está disponible cuando el pago está confirmado.' });
    }
    if (status === 401 || status === 403) {
      throw new ApiError({ tipo: 'http', status, mensaje: 'No tenés permiso para ver este comprobante.' });
    }
    throw new ApiError({ tipo: status ? 'http' : 'red', status, mensaje: 'No se pudo descargar el comprobante.' });
  }
}

export function useDescargaComprobante() {
  const [descargando, setDescargando] = useState(false);
  const [error, setError] = useState<string | null>(null);

  const descargar = async (viajeId: number) => {
    setDescargando(true);
    setError(null);
    try {
      const archivo = await descargarComprobante(viajeId);
      if (await Sharing.isAvailableAsync()) {
        await Sharing.shareAsync(archivo.uri, {
          mimeType: 'application/pdf',
          UTI: 'com.adobe.pdf',
          dialogTitle: 'Comprobante del viaje',
        });
      } else {
        setError('Este dispositivo no permite abrir el PDF.');
      }
    } catch (e) {
      setError(mensajeDeError(e, 'No se pudo descargar el comprobante.'));
    } finally {
      setDescargando(false);
    }
  };

  return { descargar, descargando, error };
}
