/**
 * Correo genérico para clientes que no tienen correo.
 *
 * Se usa cuando el cliente no tiene un correo real: en lugar de bloquear la
 * venta o quedar sin comprobante, se genera una dirección trazable con su
 * identificación (por ejemplo `cliente1712345678@flotapelileo.com.ec`).
 * El prefijo y el dominio son configurables desde Configuración.
 */

export const CORREO_GENERICO_DEFAULTS = {
  prefijo: 'cliente',
  dominio: 'flotapelileo.com.ec',
};

export const limpiarPrefijoCorreoGenerico = (valor) => String(valor ?? '')
  .trim()
  .toLowerCase()
  .replace(/[^a-z0-9]/g, '')
  .slice(0, 30);

export const limpiarDominioCorreoGenerico = (valor) => String(valor ?? '')
  .trim()
  .toLowerCase()
  .replace(/^@+/, '')
  .replace(/[^a-z0-9.-]/g, '')
  .replace(/\.+$/g, '')
  .replace(/^\.+/g, '');

const DOMINIO_REGEX = /^[a-z0-9](?:[a-z0-9-]{0,61}[a-z0-9])?(?:\.[a-z0-9](?:[a-z0-9-]{0,61}[a-z0-9])?)*\.[a-z]{2,24}$/;

export const esDominioCorreoGenericoValido = (valor) => DOMINIO_REGEX.test(limpiarDominioCorreoGenerico(valor));

export const limpiarIdentificacionCorreoGenerico = (valor) => String(valor ?? '')
  .trim()
  .toLowerCase()
  .replace(/[^a-z0-9]/g, '')
  .slice(0, 40);

/** Lee los campos de configuración que devuelve /configuracion/configuracionSeleccion. */
export const normalizarConfigCorreoGenerico = (cfg = {}) => {
  const habilitado = cfg.correo_generico_habilitado === 1
    || cfg.correo_generico_habilitado === true
    || cfg.correo_generico_habilitado === '1'
    || cfg.correo_generico_habilitado === 'true';
  return {
    habilitado,
    prefijo: limpiarPrefijoCorreoGenerico(cfg.correo_generico_prefijo) || CORREO_GENERICO_DEFAULTS.prefijo,
    dominio: esDominioCorreoGenericoValido(cfg.correo_generico_dominio)
      ? limpiarDominioCorreoGenerico(cfg.correo_generico_dominio)
      : CORREO_GENERICO_DEFAULTS.dominio,
  };
};

/**
 * Genera la dirección genérica para una identificación. Devuelve '' cuando no
 * hay identificación o el dominio configurado no tiene un formato válido.
 */
export const generarCorreoGenerico = ({ identificacion, prefijo, dominio } = {}) => {
  const id = limpiarIdentificacionCorreoGenerico(identificacion);
  if (!id) return '';
  const prefijoLimpio = limpiarPrefijoCorreoGenerico(prefijo) || CORREO_GENERICO_DEFAULTS.prefijo;
  const dominioLimpio = limpiarDominioCorreoGenerico(dominio) || CORREO_GENERICO_DEFAULTS.dominio;
  if (!esDominioCorreoGenericoValido(dominioLimpio)) return '';
  const local = `${prefijoLimpio}${id}`.slice(0, 64);
  return `${local}@${dominioLimpio}`;
};

/** True si el correo corresponde al patrón de correo genérico configurado. */
export const esCorreoGenerico = (correo, config = {}) => {
  const texto = String(correo ?? '').trim().toLowerCase();
  const arroba = texto.lastIndexOf('@');
  if (arroba <= 0) return false;
  const { prefijo, dominio } = normalizarConfigCorreoGenerico(config);
  const local = texto.slice(0, arroba);
  const dominioCorreo = texto.slice(arroba + 1);
  if (dominioCorreo !== dominio) return false;
  if (!local.startsWith(prefijo)) return false;
  const resto = local.slice(prefijo.length);
  return resto.length > 0 && /^[a-z0-9]+$/.test(resto);
};

export default generarCorreoGenerico;
