import { useMemo, useState } from 'react';
import { ActivityIndicator, StyleSheet, View } from 'react-native';
import { WebView, type WebViewMessageEvent } from 'react-native-webview';

import { env } from '@/app-config/env';
import { colors } from '@/theme/tokens';

/**
 * Tokenización de tarjetas con MercadoPago.js v2 (Secure Fields).
 *
 * Mercado Pago no publica un SDK para React Native (solo SDK nativo
 * Kotlin/Swift y MercadoPago.js). Se usa MercadoPago.js dentro de un
 * WebView aislado: número, vencimiento y CVV se escriben en iframes servidos
 * por Mercado Pago, la app nunca los ve, y solo vuelve un token de un solo
 * uso (ver DECISIONES_TECNICAS.md, DT-09). El WebView solo puede navegar a
 * dominios de Mercado Pago.
 *
 * Modos:
 * - `nueva`: tarjeta completa + titular y DNI → token para vincularla
 *   (`POST /cliente/medios-pago`).
 * - `cvv`: solo el código de seguridad de una tarjeta guardada (`card_id`)
 *   → token para cobrar (`POST /cliente/viajes/{id}/pago/tarjeta`).
 */

export type ResultadoTokenizacion =
  | { tipo: 'token'; token: string; paymentMethodId: string | null; paymentTypeId: string | null }
  | { tipo: 'error'; mensaje: string };

interface Props {
  publicKey: string;
  modo: 'nueva' | 'cvv';
  cardId?: string;
  textoBoton: string;
  alResultado: (resultado: ResultadoTokenizacion) => void;
}

// Origen de la página local (MOB-014): configurable con EXPO_PUBLIC_PAGOS_BASE_URL.
const BASE_URL = env.pagosBaseUrl;
const DOMINIOS_PERMITIDOS = /^https:\/\/([a-z0-9-]+\.)*(mercadopago\.com(\.ar)?|mercadolibre\.com|mlstatic\.com)(\/|$)/i;

function html(publicKey: string, modo: 'nueva' | 'cvv', cardId: string | undefined, textoBoton: string): string {
  const config = JSON.stringify({ publicKey, modo, cardId: cardId ?? null, textoBoton }).replace(/</g, '\\u003c');
  return `<!doctype html><html lang="es"><head>
<meta charset="utf-8"><meta name="viewport" content="width=device-width,initial-scale=1,maximum-scale=1">
<script src="https://sdk.mercadopago.com/js/v2"></script>
<style>
 body{margin:0;padding:16px;font-family:-apple-system,Roboto,sans-serif;background:${colors.surface};color:${colors.onSurface}}
 label{display:block;font-size:14px;font-weight:600;margin:12px 0 6px}
 .campo{height:48px;border:1px solid ${colors.outlineVariant};border-radius:8px;padding:0 12px;background:#fff;box-sizing:border-box}
 input.campo{width:100%;font-size:16px}
 .fila{display:flex;gap:12px}.fila>div{flex:1}
 button{margin-top:20px;width:100%;height:52px;border:0;border-radius:8px;background:${colors.primaryContainer};color:#fff;font-size:16px;font-weight:600}
 button:disabled{opacity:.5}
 #error{color:${colors.error};font-size:14px;margin-top:12px;min-height:18px}
</style></head><body>
<div id="form"></div><div id="error" role="alert"></div>
<button id="enviar" type="button" disabled></button>
<script>
(function(){
 var cfg=${config};
 var rn=window.ReactNativeWebView;
 function enviar(m){rn&&rn.postMessage(JSON.stringify(m));}
 var err=document.getElementById('error');
 var boton=document.getElementById('enviar');
 boton.textContent=cfg.textoBoton;
 if(!window.MercadoPago){enviar({tipo:'error',mensaje:'No se pudo cargar Mercado Pago. Revisá la conexión.'});return;}
 var mp=new MercadoPago(cfg.publicKey,{locale:'es-AR'});
 var form=document.getElementById('form');
 var pm=null;
 if(cfg.modo==='nueva'){
  form.innerHTML='<label>Número de tarjeta</label><div id="cardNumber" class="campo"></div>'+
   '<div class="fila"><div><label>Vencimiento</label><div id="expirationDate" class="campo"></div></div>'+
   '<div><label>Código de seguridad</label><div id="securityCode" class="campo"></div></div></div>'+
   '<label for="titular">Nombre del titular (como figura en la tarjeta)</label><input id="titular" class="campo" autocomplete="cc-name">'+
   '<label for="dni">DNI del titular</label><input id="dni" class="campo" inputmode="numeric" maxlength="8">';
  var num=mp.fields.create('cardNumber',{placeholder:'0000 0000 0000 0000'}).mount('cardNumber');
  mp.fields.create('expirationDate',{placeholder:'MM/AA'}).mount('expirationDate');
  mp.fields.create('securityCode',{placeholder:'123'}).mount('securityCode');
  num.on('binChange',function(d){
   if(!d||!d.bin){pm=null;return;}
   mp.getPaymentMethods({bin:d.bin}).then(function(r){pm=(r&&r.results&&r.results[0])||null;}).catch(function(){pm=null;});
  });
 }else{
  form.innerHTML='<label>Código de seguridad (CVV)</label><div id="securityCode" class="campo"></div>';
  mp.fields.create('securityCode',{placeholder:'123'}).mount('securityCode');
 }
 boton.disabled=false;
 enviar({tipo:'listo'});
 boton.addEventListener('click',function(){
  err.textContent='';boton.disabled=true;
  var datos;
  if(cfg.modo==='nueva'){
   var titular=document.getElementById('titular').value.trim();
   var dni=document.getElementById('dni').value.trim();
   if(!titular||!/^\\d{7,8}$/.test(dni)){err.textContent='Completá el titular y un DNI válido.';boton.disabled=false;return;}
   datos={cardholderName:titular,identificationType:'DNI',identificationNumber:dni};
  }else{datos={cardId:cfg.cardId};}
  mp.fields.createCardToken(datos).then(function(t){
   enviar({tipo:'token',token:t.id,paymentMethodId:pm?pm.id:null,paymentTypeId:pm?pm.payment_type_id:null});
  }).catch(function(e){
   var m='Revisá los datos de la tarjeta.';
   if(e&&e.length&&e[0]&&e[0].message){m=e[0].message;}
   err.textContent=m;boton.disabled=false;
  });
 });
})();
</script></body></html>`;
}

export function CamposSegurosMercadoPago({ publicKey, modo, cardId, textoBoton, alResultado }: Props) {
  const [cargando, setCargando] = useState(true);
  const fuente = useMemo(() => ({ html: html(publicKey, modo, cardId, textoBoton), baseUrl: BASE_URL }), [publicKey, modo, cardId, textoBoton]);

  const alMensaje = (evento: WebViewMessageEvent) => {
    let datos: { tipo?: string; token?: string; paymentMethodId?: string | null; paymentTypeId?: string | null; mensaje?: string };
    try {
      datos = JSON.parse(evento.nativeEvent.data);
    } catch {
      return;
    }
    if (datos.tipo === 'listo') setCargando(false);
    else if (datos.tipo === 'token' && typeof datos.token === 'string' && /^[A-Za-z0-9]{16,64}$/.test(datos.token)) {
      alResultado({ tipo: 'token', token: datos.token, paymentMethodId: datos.paymentMethodId ?? null, paymentTypeId: datos.paymentTypeId ?? null });
    } else if (datos.tipo === 'error') {
      setCargando(false);
      alResultado({ tipo: 'error', mensaje: datos.mensaje ?? 'Error de Mercado Pago.' });
    }
  };

  return (
    <View style={estilos.contenedor}>
      <WebView
        testID="mercadopago-webview"
        source={fuente}
        originWhitelist={['https://*', 'about:*']}
        onMessage={alMensaje}
        onShouldStartLoadWithRequest={(r) => r.url === BASE_URL || r.url.startsWith('about:') || DOMINIOS_PERMITIDOS.test(r.url)}
        javaScriptEnabled
        domStorageEnabled
        incognito
        cacheEnabled={false}
        allowFileAccess={false}
        allowsBackForwardNavigationGestures={false}
        setSupportMultipleWindows={false}
        onError={() => alResultado({ tipo: 'error', mensaje: 'No se pudo cargar el formulario de Mercado Pago.' })}
        style={{ backgroundColor: colors.surface }}
      />
      {cargando ? (
        <View style={estilos.cargando}>
          <ActivityIndicator color={colors.primaryContainer} />
        </View>
      ) : null}
    </View>
  );
}

const estilos = StyleSheet.create({
  contenedor: { flex: 1, minHeight: 380 },
  cargando: { position: 'absolute', top: 0, right: 0, bottom: 0, left: 0, alignItems: 'center', justifyContent: 'center', backgroundColor: colors.surface },
});
