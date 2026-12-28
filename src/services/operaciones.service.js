import { api } from '../config/axios';

const errorMsg = (error, fallback) => error?.response?.data?.message || error?.response?.data?.error || fallback;

const get = async (url, params, fallback) => {
  try {
    const res = await api.get(url, { params });
    return { success: res.data?.success !== false, ...res.data };
  } catch (error) {
    return { success: false, message: errorMsg(error, fallback), status: error?.response?.status };
  }
};

const post = async (url, data, fallback) => {
  try {
    const res = await api.post(url, data || {}, { jsonBody: true });
    return { success: res.data?.success !== false, ...res.data };
  } catch (error) {
    const payload = error?.response?.data || {};
    return { success: false, ...payload, message: errorMsg(error, fallback), status: error?.response?.status };
  }
};

export const OperacionesService = {
  // Configuración operativa por empresa
  getConfiguracion: () => get('/operaciones/configuracion', {}, 'No se pudo cargar la configuración operativa.'),
  guardarConfiguracion: (data) => post('/operaciones/configuracion', data, 'No se pudo guardar la configuración operativa.'),
  getBancos: () => get('/operaciones/bancos', {}, 'No se pudieron cargar los bancos.'),

  // Medios de pago y comprobantes
  prevalidarMedios: (medios) => post('/operaciones/pagos/prevalidar', { medios }, 'No se pudieron validar los medios de pago.'),
  registrarPagoObligaciones: (data) => post('/operaciones/pagos/obligaciones', data, 'No se pudo registrar el pago.'),
  registrarPagoBoleto: (data) => post('/operaciones/pagos/venta-boleteria', data, 'No se pudo registrar el pago del boleto.'),
  registrarPagoDocumento: (data) => post('/operaciones/pagos/documento', data, 'No se pudo registrar el cobro del documento.'),
  registrarMediosDespacho: (data) => post('/operaciones/pagos/despacho-viaje', data, 'No se pudieron registrar los medios del despacho.'),
  anularPago: (data) => post('/operaciones/pagos/anular', data, 'No se pudo anular el pago.'),
  getResumenCaja: (params) => get('/operaciones/pagos/resumen-caja', params, 'No se pudo obtener el resumen de caja.'),
  getMediosOrigen: (origen_tipo, origen_id) => get('/operaciones/pagos/origen', { origen_tipo, origen_id }, 'No se pudieron obtener los medios de pago.'),

  // Cartera de cheques
  getCarteraCheques: (params) => get('/operaciones/cartera-cheques', params, 'No se pudo cargar la cartera de cheques.'),
  marcarChequeCobrado: (data) => post('/operaciones/cartera-cheques/cobrar', data, 'No se pudo marcar el cheque como cobrado.'),
  rechazarCheque: (data) => post('/operaciones/cartera-cheques/rechazar', data, 'No se pudo rechazar el cheque.'),

  // Convenios de pago
  listarConvenios: (params) => get('/operaciones/convenio-pago', params, 'No se pudieron cargar los convenios de pago.'),
  detalleConvenio: (id) => get(`/operaciones/convenio-pago/${id}`, {}, 'No se pudo cargar el convenio de pago.'),
  crearConvenio: (data) => post('/operaciones/convenio-pago', data, 'No se pudo crear el convenio de pago.'),
  anularConvenio: (data) => post('/operaciones/convenio-pago/anular', data, 'No se pudo anular el convenio de pago.'),

  // Redespacho de encomiendas
  listarConfigRedespacho: () => get('/operaciones/redespacho/config', {}, 'No se pudo cargar la configuración de redespacho.'),
  guardarConfigRedespacho: (data) => post('/operaciones/redespacho/config', data, 'No se pudo guardar la configuración de redespacho.'),
  documentosElegibles: (params) => get('/operaciones/redespacho/documentos', params, 'No se pudieron cargar los documentos elegibles.'),
  listarRedespachos: (params) => get('/operaciones/redespacho', params, 'No se pudieron cargar los redespachos.'),
  detalleRedespacho: (id) => get(`/operaciones/redespacho/${id}`, {}, 'No se pudo cargar el redespacho.'),
  crearRedespacho: (data) => post('/operaciones/redespacho', data, 'No se pudo registrar el redespacho.'),
  pagarRedespacho: (data) => post('/operaciones/redespacho/pagar', data, 'No se pudo pagar el redespacho.'),
  anularRedespacho: (data) => post('/operaciones/redespacho/anular', data, 'No se pudo anular el redespacho.'),

  // Retenciones y saldo a favor
  listarReglasRetencion: (params) => get('/operaciones/retenciones/reglas', params, 'No se pudieron cargar las reglas de retención.'),
  guardarReglaRetencionTotal: (data) => post('/operaciones/retenciones/reglas', data, 'No se pudo guardar la regla de retención total.'),
  listarSaldosFavor: (params) => get('/operaciones/saldos-favor', params, 'No se pudieron cargar los saldos a favor.'),
  listarMovimientosSaldoFavor: (params) => get('/operaciones/saldos-favor/movimientos', params, 'No se pudieron cargar los movimientos de saldo a favor.'),
  aplicarSaldoFavor: (data) => post('/operaciones/saldos-favor/aplicar', data, 'No se pudo aplicar el saldo a favor.'),
  devolverSaldoFavor: (data) => post('/operaciones/saldos-favor/devolver', data, 'No se pudo registrar la devolución de saldo a favor.'),

  // Bonos
  cajasDisponiblesBono: () => get('/operaciones/bonos/cajas-disponibles', {}, 'No se pudieron verificar las cajas disponibles.'),
  agregarBono: (data) => post('/operaciones/bonos/agregar', data, 'No se pudo registrar el bono.'),
  anularBono: (data) => post('/operaciones/bonos/anular', data, 'No se pudo anular el bono.'),

  // Operación diaria / reporte
  getTableroTurnos: (params) => get('/operaciones/turnos', params, 'No se pudo cargar el tablero de turnos.'),
  getViajesDespachados: (params) => get('/operaciones/viajes-despachados', params, 'No se pudo cargar el reporte de viajes despachados.'),
};

export default OperacionesService;
