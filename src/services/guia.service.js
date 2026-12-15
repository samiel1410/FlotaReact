import { api } from '../config/axios';
import { CONFIG } from '../config/env';
import { buildPdfUrl } from '../utils/pdfUrlUtils';
import { buscarClientePorIdentificacion as buscarClienteEnDirectorio } from './clienteDirectorio.service';

/**
 * Servicio para interactuar con el backend de Guías
 */
export const GuiaService = {
  
  /**
   * Obtiene la lista de guías con paginación y filtros
   */
  getGuias: async (params = {}) => {
    const response = await api.get('/guia/guialistado', { 
      params: { ...params, _t: Date.now() } 
    });
    return response.data;
  },

  /**
   * Inserta una nueva guía
   */
  insertarGuia: async (parametros) => {
    // Enviar como JSON string para evitar que el interceptor convierta a form-urlencoded
    // (que destruye objetos anidados como detalle_guia y comprobante_cobro)
    const response = await api.post('/guia/insertarGuia', JSON.stringify(parametros), {
      headers: { 'Content-Type': 'application/json' },
      // El timeout global de `api` es 10 s. El 15/12/2026 el servidor tardó
      // 50-252 s por esperas de bloqueo, el navegador abortó a los 10 s y la
      // cajera reintentó: cada reintento creó una guía duplicada. Se espera
      // lo mismo que el backend puede tardar como máximo antes de rendirse.
      timeout: 300000
    });
    return response.data;
  },

  /**
   * Actualiza una guía existente (+ factura y comprobantes asociados).
   * Se envía como JSON string igual que insertarGuia para que el
   * interceptor no lo convierta a form-urlencoded (destruiría los arrays).
   */
  actualizarGuia: async (parametros) => {
    const response = await api.post('/guia/actualizarGuia', JSON.stringify(parametros), {
      headers: { 'Content-Type': 'application/json' }
    });
    return response.data;
  },

  /**
   * Busca una guía por ID
   */
  buscarGuiaPorId: async (idGuia) => {
    const response = await api.get('/guia/buscarGuiaId', { params: { id_guia: idGuia } });
    return response.data;
  },

  /**
   * Anula una guía (oficinista)
   */
  anularGuia: async (idGuia, idUsuario, motivo) => {
    const response = await api.post('/guia/anularoficinista', {
      guia: idGuia,
      id_usuario: idUsuario,
      motivoAnulacion: motivo
    });
    return response.data;
  },

  /**
   * Anula guías seleccionadas (administrador)
   */
  anularGuiasSeleccionadas: async (idGuia, idUsuario, motivo) => {
    const response = await api.post('/guia/anularguiasseleccionadas', {
      id_guia: idGuia,
      id_usuario: idUsuario,
      motivoAnulacion: motivo
    });
    return response.data;
  },

  /**
   * Generar PDF de guía — solo PHP (como ExtJS)
   * Abre guiaPdfImpresion.php en nueva pestaña
   */
  generarPdf: async (idGuia, reimpresoPor = null, tenantId = 1) => {
    const rawUrl = `${CONFIG.PHP_URL}/guiaPdfImpresion.php?id_guia=${encodeURIComponent(idGuia)}&tenantId=${encodeURIComponent(tenantId)}${reimpresoPor ? `&reimpreso_por=${encodeURIComponent(reimpresoPor)}` : ''}`;
    const phpUrl = buildPdfUrl(rawUrl);
    window.open(phpUrl, '_blank');
    return { url: phpUrl };
  },

  /**
   * Descargar/ver PDF de guía A4 — solo PHP
   * Abre guiaPdf.php en nueva pestaña
   */
  descargarGuiaPDF: async (idGuia, tenantId = 1) => {
    const rawUrl = `${CONFIG.PHP_URL}/guiaPdf.php?id_guia=${encodeURIComponent(idGuia)}&tenantId=${encodeURIComponent(tenantId)}`;
    const phpUrl = buildPdfUrl(rawUrl);
    window.open(phpUrl, '_blank');
    return phpUrl;
  },

  /**
   * Información completa de una guía
   */
  informacionGuia: async (idGuia) => {
    const response = await api.get('/guia/informacionGuia', { params: { id_guia: idGuia } });
    return response.data;
  },

  // ── Clientes (usa API de clientesfp) ─────────────────
  buscarClientePorIdentificacion: async (identificacion) => {
    return buscarClienteEnDirectorio(identificacion);
  },

  // ── Sucursales / Origen ────────────────────────────────
  getSucursalesCombo: async () => {
    const response = await api.get('/sucursal/comboSucursal');
    return response.data;
  },

  // ── Destinos (tabla destino, NO canton) ────────────────
  getDestinosCombo: async () => {
    const response = await api.get('/destino/destinoSeleccionCombo');
    return response.data;
  },

  // ── Tipo de Envío ──────────────────────────────────────
  getTiposEnvio: async () => {
    const response = await api.get('/tipoenvio/tipoenvioSeleccionPaginadoCombo');
    return response.data;
  },

  // ── Provincias ─────────────────────────────────────────
  getProvinciasCombo: async () => {
    const response = await api.get('/locacion/seleccionarProvincia');
    return response.data;
  },

  // ── Cantones por provincia ─────────────────────────────
  getCantonesPorProvincia: async (idProvincia) => {
    const response = await api.get('/canton/cantonSeleccionarCombo', { params: { id_provincia: idProvincia } });
    return response.data;
  },

  // ── Rutas ──────────────────────────────────────────────
  getRutasCombo: async () => {
    const response = await api.get('/rutas/rutaSeleccionarCombo');
    return response.data;
  },

  // ── Convenio / Descuento por cliente ───────────────────
  getConvenioCliente: async (identificacion) => {
    const response = await api.get('/convenio/convenioSeleccionarPorCliente', { 
      params: { identificacion_cliente: identificacion } 
    });
    return response.data;
  },

  // ── Último destinatario por remitente (ExtJS: params { cedula }) ──
  getUltimoDestinatarioPorRemitente: async (cedula) => {
    const response = await api.get('/guia/ultimoDestinatarioPorRemitente', { 
      params: { cedula } 
    });
    return response.data;
  },

  // ── Listado para despacho ──────────────────────────────
  getGuiasDespacho: async (params = {}) => {
    const response = await api.get('/guia/guialistadoDespacho', { params });
    return response.data;
  },

  // ── Entrega de guía ────────────────────────────────────
  entregarGuia: async (idGuia, nombreOficina, destinoGuia) => {
    const response = await api.post('/guia/updateguiaentregado', {
      id_guia: idGuia,
      nombre_oficina: nombreOficina,
      destino_guia: destinoGuia
    });
    return response.data;
  },

  // ── Facturar guía ──────────────────────────────────────
  facturarGuia: async (idGuia) => {
    const response = await api.post('/guia/facturarGuia', { id_guia: idGuia });
    return response.data;
  },

  // ── Comprobantes por caja ──────────────────────────────
  getComprobantesPorCaja: async (idGuia, params = {}) => {
    const response = await api.get('/guia/comprobantesxCaja', { 
      params: { id_guia: idGuia, ...params } 
    });
    return response.data;
  },

  // ── Formas de pago ──────────────────────────────────────
  getFormasPagoCombo: async () => {
    const response = await api.get('/formapago/formapagoSeleccionPaginadoCombo');
    return response.data;
  },

  // ── Buscar usuario (para origen = nombre_canton) ──────────
  buscarUsuario: async () => {
    const response = await api.get('/buscarUsuario');
    return response.data;
  },

  // ── Usuarios para el Filtro (Oficinistas / Buseros) ──────────
  getUsuariosParaFiltro: async () => {
    const response = await api.get('/usuario/usuarioSeleccionarPaginado', { params: { limit: 9999 } });
    return response.data;
  },

  // ── Configuración general (forma de pago, tarifa) ─────────
  configuracionSeleccion: async () => {
    const response = await api.get('/configuracion/configuracionSeleccion');
    return response.data;
  },

  // ── Compañía asociada ───────────────────────────────────
  buscarCompaniaPorRuc: async (ruc) => {
    const response = await api.get('/guias_companias/guias_companiasSeleccionarPorRuc', {
      params: { ruc }
    });
    return response.data;
  },

  getCompaniasCombo: async () => {
    const response = await api.get('/companiaasociada/companiaasociadaSeleccionPaginadoCombo');
    return response.data;
  },

  // ── Verificar estado de anulación (Ext JS: verificacionanulacion) ──
  verificarAnulacion: async (idGuia) => {
    const response = await api.get('/guia/verificacionanulacion', { params: { id_guia: idGuia } });
    return response.data;
  },

  // ── Verificar si guía tiene factura autorizada ──
  verificarFacturaAutorizada: async (idGuia) => {
    const response = await api.get('/factura/verificarGuiaFacturaAutorizada', { params: { id_guia: idGuia } });
    return response.data;
  },

  // ── Verificar si existe una factura autorizada para la guía (fallback al endpoint usado por ExtJS)
  autorizadoFacturaPorGuia: async (idGuia) => {
    const response = await api.get('/factura/autorizadofacturaxguia', { params: { id_guia: idGuia } });
    return response.data;
  },

  // ── Anular todas las guías pendientes ──
  anularGuiasTodas: async (idUsuario, motivo) => {
    const response = await api.post('/guia/anularguiastodas', { id_usuario: idUsuario, motivoAnulacion: motivo });
    return response.data;
  },

  // ── Anular guía como administrador ──
  anularAdministrador: async (idGuia, idUsuario, motivo) => {
    const response = await api.post('/guia/anularadministrador', {
      guia: idGuia,
      id_usuario: idUsuario,
      motivoAnulacion: motivo
    });
    return response.data;
  },

  // ── Cancelar anulación ──
  cancelarAnulacion: async (idGuia, motivo) => {
    const response = await api.post('/guia/cancelarAnulacion', { id_guia: idGuia, motivoAnulacion: motivo });
    return response.data;
  }
};
