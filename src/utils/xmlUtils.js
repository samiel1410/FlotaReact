import { CONFIG } from '../config/env';
import { buildPdfUrl } from './pdfUrlUtils';

const limpiarNombreArchivo = (valor) => String(valor || '')
  .normalize('NFD')
  .replace(/[\u0300-\u036f]/g, '')
  .replace(/[^a-zA-Z0-9._-]+/g, '_')
  .replace(/^_+|_+$/g, '');

/**
 * Dispara la descarga de un XML en el navegador.
 * @param {string} xml - Contenido XML
 * @param {string} nombreArchivo - Nombre sugerido (se fuerza la extensión .xml)
 */
export const descargarXml = (xml, nombreArchivo = 'comprobante.xml') => {
  if (!xml || typeof xml !== 'string') {
    throw new Error('El XML recibido está vacío');
  }

  const nombre = limpiarNombreArchivo(nombreArchivo) || 'comprobante';
  const nombreFinal = nombre.toLowerCase().endsWith('.xml') ? nombre : `${nombre}.xml`;
  const blob = new Blob([xml], { type: 'application/xml;charset=utf-8' });
  const url = URL.createObjectURL(blob);
  const enlace = document.createElement('a');
  enlace.href = url;
  enlace.download = nombreFinal;
  enlace.style.display = 'none';
  document.body.appendChild(enlace);
  enlace.click();
  document.body.removeChild(enlace);
  setTimeout(() => URL.revokeObjectURL(url), 1000);
};

const obtenerXmlDesdePhp = async (script, parametro, id) => {
  const url = buildPdfUrl(`${CONFIG.PHP_URL}/${script}?${parametro}=${encodeURIComponent(id)}`);
  const res = await fetch(url, { credentials: 'include' });
  const texto = await res.text();

  let data;
  try {
    data = JSON.parse(texto);
  } catch {
    throw new Error('El servidor no devolvió el XML en un formato válido');
  }

  if (!res.ok || !data?.success || !data?.xml) {
    throw new Error(data?.mensaje || data?.message || 'No se pudo generar el XML del comprobante');
  }

  return data;
};

/** Obtiene el XML del comprobante electrónico de un boleto. */
export const obtenerXmlBoleto = (idBoleto) =>
  obtenerXmlDesdePhp('negocioXmlBoleto.php', 'id_boleto', idBoleto);

/** Obtiene el XML del comprobante electrónico de una factura. */
export const obtenerXmlFactura = (idFactura) =>
  obtenerXmlDesdePhp('negocioXmlFacturaData.php', 'id_factura', idFactura);

/**
 * Firma y envía un comprobante al SRI a través del PHP del tenant. La contraseña
 * del certificado .p12 nunca sale del servidor (la lee de la BD de la empresa).
 */
export const firmarEnviarPhp = async (xml, ruc = '') => {
  if (!xml) throw new Error('El XML del comprobante está vacío');
  const res = await fetch(`${CONFIG.PHP_URL}/firmarEnviar.php`, {
    method: 'POST',
    credentials: 'include',
    headers: { 'Content-Type': 'application/json' },
    body: JSON.stringify({ xml, ruc: ruc || '' })
  });
  let data;
  try {
    data = await res.json();
  } catch {
    throw new Error('El servicio de firma no devolvió una respuesta válida');
  }
  return data;
};
