export function billingReturnNotice(search: string): string {
  const params = new URLSearchParams(search);
  if (params.get('checkout') === 'return') {
    return 'Volviste desde Flow. El plan mostrado proviene del servidor; el retorno del navegador no confirma ni activa un pago. Si acabas de pagar, actualiza el estado.';
  }
  if (params.get('paymentMethod') === 'registered') {
    return 'Flow confirmó el registro del medio de pago. No se realizarán cargos automáticos.';
  }
  if (params.has('paymentMethod')) {
    return 'No pudimos confirmar el registro del medio de pago en Flow. Puedes intentarlo nuevamente.';
  }
  return '';
}
