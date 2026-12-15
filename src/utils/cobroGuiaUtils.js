/**
 * Reglas de cobro de guías compartidas por las pantallas de entrega/cobro.
 *
 * Deben coincidir con `shared/validacionCobroGuia.js` del backend. Los montos
 * llegan con distinto redondeo según el endpoint (p. ej. la factura como
 * "19.00" y la suma de comprobantes como 18.999999999999996), así que nunca se
 * deben comparar con `<= 0` directamente: siempre se usa esta evaluación con
 * tolerancia y redondeo a centavos.
 */
export const TOLERANCIA_COBRO_GUIA = 0.001;

const numeroSeguro = (valor) => {
  if (valor === null || valor === undefined || valor === '') return 0;
  const numero = Number(valor);
  return Number.isFinite(numero) ? numero : 0;
};

export const redondearCentavos = (valor) => {
  const numero = numeroSeguro(valor);
  return Math.round((numero + Math.sign(numero) * Number.EPSILON) * 100) / 100;
};

export const evaluarCobroGuia = (total, cobrado) => {
  const totalGuia = Math.max(numeroSeguro(total), 0);
  const totalCobrado = Math.max(numeroSeguro(cobrado), 0);
  const cobrada = totalGuia <= TOLERANCIA_COBRO_GUIA
    || totalCobrado + TOLERANCIA_COBRO_GUIA >= totalGuia;

  return {
    cobrada,
    saldoPendiente: cobrada
      ? 0
      : Math.max(redondearCentavos(totalGuia - totalCobrado), 0),
  };
};
