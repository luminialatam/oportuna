export function isValidChileanCompanyRut(value: string) {
  const compact = value.trim().toUpperCase().replace(/[.\-\s]/g, '');
  if (!/^\d{7,8}[0-9K]$/.test(compact)) return false;
  const body = compact.slice(0, -1);
  let factor = 2;
  let sum = 0;
  for (let index = body.length - 1; index >= 0; index--) {
    sum += Number(body[index]) * factor;
    factor = factor === 7 ? 2 : factor + 1;
  }
  const valueDigit = 11 - (sum % 11);
  const expected = valueDigit === 11 ? '0' : valueDigit === 10 ? 'K' : String(valueDigit);
  return compact.slice(-1) === expected;
}

export function splitOnboardingList(value: string) {
  return [...new Set(value.split(/[\n,;]+/).map(item => item.trim()).filter(Boolean))];
}

export function validateOnboardingStep(step: number, values: {
  contactRole: string; rut: string; razonSocial: string; nombreComercial: string;
  rubroPrincipal: string; emailContacto: string; sitioWeb: string;
}) {
  if (step === 0 && !values.contactRole.trim()) return 'Indica tu función en la empresa para personalizar el espacio.';
  if (step === 1) {
    if (!isValidChileanCompanyRut(values.rut)) return 'Revisa el RUT de empresa. La validación matemática no confirma que exista.';
    if (!values.razonSocial.trim() || !values.nombreComercial.trim() || !values.rubroPrincipal.trim()) return 'Completa razón social, nombre comercial y rubro para continuar.';
  }
  if (step === 2) {
    if (!/^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(values.emailContacto.trim())) return 'Ingresa un email de contacto válido.';
    if (values.sitioWeb.trim() && !/^https?:\/\/[^\s.]+(?:\.[^\s.]+)+/i.test(values.sitioWeb.trim())) return 'Ingresa una dirección web válida que comience con http:// o https://.';
  }
  return null;
}
