// Un bono solo se egresa de la caja de Boletería o de la de Encomiendas.
// Si la oficina tiene ambas abiertas se ofrece una sola opción por módulo
// (el backend ya envía primero la caja propia del usuario).
export const MODULOS_CAJA_BONO = ['CAJA_BOLETERIA', 'CAJA_ENCOMIENDAS'];

export const claveCajaBono = (caja) => `${caja?.modulo || caja?.tipo || ''}:${caja?.id_caja ?? ''}`;

export const normalizarCajasBono = (cajas = []) => {
  const porModulo = new Map();
  for (const caja of Array.isArray(cajas) ? cajas : []) {
    const modulo = caja?.modulo || caja?.tipo;
    if (!MODULOS_CAJA_BONO.includes(modulo) || porModulo.has(modulo)) continue;
    porModulo.set(modulo, caja);
  }
  return MODULOS_CAJA_BONO.map((modulo) => porModulo.get(modulo)).filter(Boolean);
};
