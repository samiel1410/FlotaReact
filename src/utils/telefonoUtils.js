/**
 * Normaliza un teléfono de cliente a dígitos.
 *
 * Los teléfonos de relleno que dejaron los sistemas anteriores (0,
 * 0999999999, 0000000000…) no son un contacto real: se devuelven vacíos para
 * que no se muestren como si fueran el celular del cliente ni pisen un número
 * real al guardar el contacto.
 */
const TOKENS_VACIOS = new Set(['', 'null', 'undefined', 'nan', 'none', 'ninguno', 'n/a', 'na']);

const TELEFONOS_PLACEHOLDER = new Set([
  '0', '00', '000000000', '0000000000',
  '99999999', '999999999', '9999999999',
  '09999999', '099999999', '0999999999',
  '0900000000'
]);

export const normalizarTelefono = (valor) => {
  const texto = valor === null || valor === undefined ? '' : String(valor).trim();
  if (TOKENS_VACIOS.has(texto.toLowerCase())) return '';
  const digitos = texto.replace(/\D/g, '');
  if (!digitos || TELEFONOS_PLACEHOLDER.has(digitos)) return '';
  return digitos;
};

export default normalizarTelefono;
