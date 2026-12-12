import type { MedioPagoGuardado } from '@/types/api';

/** "Visa •••• 4242" */
export function etiquetaTarjeta(t: Pick<MedioPagoGuardado, 'marca' | 'ultimos_cuatro'>): string {
  const marca = t.marca ? t.marca.charAt(0).toUpperCase() + t.marca.slice(1) : 'Tarjeta';
  return `${marca} •••• ${t.ultimos_cuatro}`;
}

/** Tipo de tarjeta aceptado por el backend a partir del `payment_type_id` de Mercado Pago. */
export function tipoDeTarjeta(paymentTypeId: string | null): MedioPagoGuardado['tipo'] | null {
  if (paymentTypeId === 'credit_card' || paymentTypeId === 'debit_card' || paymentTypeId === 'prepaid_card') return paymentTypeId;
  return null;
}

const MOTIVOS: Record<string, string> = {
  cc_rejected_insufficient_amount: 'fondos insuficientes.',
  cc_rejected_bad_filled_security_code: 'código de seguridad incorrecto.',
  cc_rejected_bad_filled_date: 'fecha de vencimiento incorrecta.',
  cc_rejected_bad_filled_other: 'datos de la tarjeta incorrectos.',
  cc_rejected_call_for_authorize: 'tenés que autorizar el pago con el banco.',
  cc_rejected_card_disabled: 'la tarjeta no está activa.',
  cc_rejected_duplicated_payment: 'pago duplicado.',
  cc_rejected_high_risk: 'el pago fue rechazado por seguridad.',
  cc_rejected_max_attempts: 'superaste los intentos permitidos.',
  cc_rejected_other_reason: 'el banco rechazó el pago.',
};

/** Mensaje legible para `mp_status_detail`. */
export function motivoRechazo(detalle: string | null | undefined): string {
  if (!detalle) return 'motivo no informado.';
  return MOTIVOS[detalle] ?? 'el banco rechazó el pago.';
}
