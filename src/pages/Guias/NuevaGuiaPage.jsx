import { useState, useEffect, useRef, useMemo } from 'react';
import { useNavigate, useLocation } from 'react-router-dom';
import { useAuth } from '../../context/AuthContext';
import { RemitenteDestinatarioForm } from './components/RemitenteDestinatarioForm';
import { DetalleCargaGrid } from './components/DetalleCargaGrid';
import { CompaniaPanel } from './components/CompaniaPanel';
import { FormaPagoPanel } from './components/FormaPagoPanel';
import Modal from '../../components/common/Modal';
import { AperturaCajaForm } from '../CajaBoleteria/components/AperturaCajaForm';
import cajaService from '../../services/caja.service';
import { GuiaService } from '../../services/guia.service';
import { guardarContactosClientes } from '../../services/clienteDirectorio.service';
import { api } from '../../config/axios';
import { PdfViewerModal } from '../../components/PdfViewerModal';
import toast from 'react-hot-toast';
import Swal from 'sweetalert2';

import { calcularTotalesGuia } from '../../utils/ivaUtils';
import {
  validarIdentificacion,
  inferirTipoIdentificacion,
  inferirTipoIdentificacionCliente,
  maxLengthIdentificacion,
  sanitizarIdentificacion
} from '../../utils/identificacionUtils';
import { validarCorreo, describirCorreo } from '../../utils/emailValidation';


const getInitialCobrarIvaGuia = () => {
  try {
    const empData = JSON.parse(sessionStorage.getItem('empresa_data') || '{}');
    if (empData.cobrar_iva_guia !== undefined && empData.cobrar_iva_guia !== null) {
      return empData.cobrar_iva_guia === 1 || empData.cobrar_iva_guia === true;
    }
  } catch (e) { /* ignorar */ }
  return true;
};

/**
 * NuevaGuiaPage - Equivalente COMPLETO a NuevaGuia.js del ExtJS (2137 líneas)
 * 
 * Layout (replicando ExtJS):
 * Fila 1: Info Básica (50%) + Compañía (50%)
 * Fila 2: Remitente (33%) + Destinatario (33%) + Otros (33%)
 * Fila 3: Encomienda (50%) + Forma de Pago (50%)
 *   - Encomienda: Detalle grid + Valor Declarado + Número Manual
 *   - Forma Pago: Combo, montos, pagos agregados, A Pagar/Pagado/Diferencia
 * Fila 4: Descuento (radios) + Totales
 * Fila 5: Botones Guardar / Cancelar
 */
export const NuevaGuiaPage = () => {
  const navigate = useNavigate();
  const { user } = useAuth();

  // ── Validación de caja al entrar ─────────────────────
  const [cajaResolved, setCajaResolved] = useState(false);
  const [showCajaModal, setShowCajaModal] = useState(false);
  const [localCajaId, setLocalCajaId] = useState(null);
  const [cajaChecking, setCajaChecking] = useState(true);

  // ── Helper: sanitizar número (acepta tanto punto como coma) ─
  const sanitizeNum = (val) => typeof val === 'string' ? val.replace(/,/g, '.') : String(val || '');

  // ── Loading ──────────────────────────────────────────
  const [loading, setLoading] = useState(false);
  const [saving, setSaving] = useState(false);
  // Candado síncrono: evita que un doble clic / doble Enter dispare dos
  // inserciones antes de que React alcance a deshabilitar el botón.
  const savingRef = useRef(false);

  // ── Field errors (rojo) ──────────────────────────────
  const [fieldErrors, setFieldErrors] = useState({});

  // ── Edición ──────────────────────────────────────────
  const location = useLocation();
  const editarGuiaObj = location.state?.editarGuia; // Objeto de respuesta de API (data, data_detalle) o array
  const idGuiaEdit = location.state?.idGuia;
  const isEditing = !!idGuiaEdit;

  // ── Combos ───────────────────────────────────────────
  const [, setSucursales] = useState([]);
  const [destinos, setDestinos] = useState([]);
  const [tiposEnvio, setTiposEnvio] = useState([]);
  const [selectedTipoEnvioObj, setSelectedTipoEnvioObj] = useState(null);

  // ── Cabecera (ExtJS: origen_guia, destino_guia, tipo_envio) ────
  const [origen, setOrigen] = useState(user?.nombre_canton || user?.canton || '');
  const origenOriginalRef = useRef(user?.nombre_canton || user?.canton || '');
  const [destino, setDestino] = useState(''); // ID del destino seleccionado
  const [destinoTexto, setDestinoTexto] = useState(''); // texto para el input
  const [destinoAbierto, setDestinoAbierto] = useState(false);
  const [tipoEnvio, setTipoEnvio] = useState('');

  // ── Clientes (ExtJS: remitente, destinatario) ────────
  const [remitente, setRemitente] = useState(null);
  const [destinatario, setDestinatario] = useState(null);
  const [convenio, setConvenio] = useState(null);

  // ── NUEVO: "A quién se factura" (ExtJS: facturar_a) ─
  const [facturarA, setFacturarA] = useState('1'); // 1=Remitente, 2=Destinatario, 3=Otros

  // ── NUEVO: Otros (ExtJS: datos otros - tercer remitente/destinatario)
  const [otrosIdentidad, setOtrosIdentidad] = useState('');
  const [otrosNombre, setOtrosNombre] = useState('');
  const [otrosTelefono, setOtrosTelefono] = useState('');
  const [otrosCorreo, setOtrosCorreo] = useState('');
  const [otrosDireccion, setOtrosDireccion] = useState('');
  const [otrosLoading, setOtrosLoading] = useState(false);
  const [otrosShowCreate, setOtrosShowCreate] = useState(false);
  const [otrosNewCliente, setOtrosNewCliente] = useState({
    identificacion_cliente: '',
    tipo_identificacion_cliente: 'C',
    nombre_cliente: '',
    direccion_cliente: '',
    email_cliente: '',
    telefono_cliente: ''
  });

  // ── NUEVO: Compañía (ExtJS: id_compania) ────────────
  const [compania, setCompania] = useState(null);
  const [showMultiCompaniaModal, setShowMultiCompaniaModal] = useState(false);
  const [multiCompaniaOptions, setMultiCompaniaOptions] = useState([]);

  // ── Detalle (ExtJS: store items) ────────────────────
  const [detalles, setDetalles] = useState([]);

  // ── Descuento (ExtJS: tipodescuento - 0=Normal, 1=50%, 2=100%) ─
  const [descuentoTipo, setDescuentoTipo] = useState('0');

  // ── Valor Declarado (ExtJS: valor_declarado, porcentaje, valor_declarado_valor) ─
  const [valorDeclaradoActivo, setValorDeclaradoActivo] = useState(false);
  const [valorDeclaradoPorcentaje, setValorDeclaradoPorcentaje] = useState('');
  const [valorDeclaradoValor, setValorDeclaradoValor] = useState('');

  const [numeroManual, setNumeroManual] = useState(false);
  const [numeroManualGuia, setNumeroManualGuia] = useState('');

  // ── NUEVO: Pagos (ExtJS: pagos store) ───────────────
  const [pagos, setPagos] = useState([]);
  const [pagadoPor, setPagadoPor] = useState('1'); // 1=Remitente, 2=Destinatario → canceladopor
  // Cobros existentes precargados en modo edición (para el panel de pagos)
  const [comprobantesIni, setComprobantesIni] = useState(null);
  // Señal para limpiar el estado interno de los paneles al resetear
  const [formResetKey, setFormResetKey] = useState(0);

  // ── Modal PDF ────────────────────────────────────────
  const [pdfModalOpen, setPdfModalOpen] = useState(false);
  const [pdfUrl, setPdfUrl] = useState(null);
  const [pdfTitle, setPdfTitle] = useState('Guía');

  // ── Observación (ExtJS: observacion) ─────────────────
  const [observacion, setObservacion] = useState('');

  // ── Configuración y usuario ──────────────────────────────
  const [defaultFormaPagoId, setDefaultFormaPagoId] = useState('');
  const [configTipoTarifa, setConfigTipoTarifa] = useState(0);
  const [cobrarIvaGuia, setCobrarIvaGuia] = useState(getInitialCobrarIvaGuia);
  const [autoCompletarDestinatario, setAutoCompletarDestinatario] = useState(true);
  const [metodoImpresion, setMetodoImpresion] = useState('manual');
  const [printerGuias, setPrinterGuias] = useState('');

  // ── Validar caja al montar (vía API, con guard) ────
  const cajaCheckRef = useRef(false);
  useEffect(() => {
    if (cajaCheckRef.current) return;
    cajaCheckRef.current = true;
    const checkCaja = async () => {
      try {
        const res = await cajaService.validarCaja();
        const cajaId = res.id_caja || (res.data && res.data.id_caja);
        if (res.success && cajaId) {
          setLocalCajaId(cajaId);
          setCajaResolved(true);
        } else {
          toast.error('No tiene una caja aperturada. Debe aperturar caja antes de crear guías.');
          setShowCajaModal(true);
        }
      } catch (err) {
        console.error('Error validando caja:', err);
        toast.error('Error al verificar el estado de la caja');
        setShowCajaModal(true);
      } finally {
        setCajaChecking(false);
      }
    };
    checkCaja();
  }, []);

  // ── Cargar combos al montar (con guard para evitar doble fetch en StrictMode) ──
  const loadedRef = useRef(false);
  useEffect(() => {
    if (!cajaResolved) return;
    if (loadedRef.current) return;
    loadedRef.current = true;
    loadCombos();

    // Cargar método de impresión del usuario
    const userId = user?.id_usuario || user?.id;
    if (userId) {
      api.get('/impresoras/miConfig', { params: { id_usuario: userId } }).then(res => {
        if (res.data?.success && res.data?.data) {
          setMetodoImpresion(res.data.data.metodo_impresion || 'manual');
          setPrinterGuias(res.data.data.printer_guias || '');
        }
      }).catch(() => { });
    }
  }, [cajaResolved]);

  // ── changeAquienFactura: limpiar Otros ───────────────────
  useEffect(() => {
    if (facturarA !== '3') {
      setOtrosIdentidad('');
      setOtrosNombre('');
      setOtrosTelefono('');
      setOtrosCorreo('');
      setOtrosDireccion('');
      setOtrosShowCreate(false);
    }
  }, [facturarA]);

  // ── Compañía desde destino seleccionado ─────────────────
  // Removido useEffect: La selección ahora se maneja directamente en handleSetDestino
  // para permitir la selección manual si hay múltiples compañías.
  const normalizeComboData = (arr, idField, nombreField) => {
    if (!Array.isArray(arr)) return [];
    return arr.map(item => ({
      ...item,
      id: item[idField] !== undefined ? item[idField] : item.id,
      nombre: item[nombreField] || item.lugar_destino || item.nombre_destino || item.nombre || '',
      nombre_destino: item.nombre_destino || '',
      lugar_destino: item.lugar_destino || item[nombreField] || item.nombre_destino || '',
      idfk_compania_asociada_destino: item.idfk_compania_asociada_destino || item.id_compania_asociada,
      nombre_compania_asociada: item.nombre_compania_asociada || '',
      ruc_compania_asociada: item.ruc_compania_asociada || item.ruc_compania || item.ruc || '',
      telefono_compania_asociada: item.telefono_compania_asociada || item.numero_contacto || '',
      correo_compania_asociada: item.correo_compania_asociada || ''
    }));
  };

  const loadCombos = async () => {
    setLoading(true);
    try {
      const [sucRes, destRes, teRes, configRes, userRes] = await Promise.allSettled([
        GuiaService.getSucursalesCombo(),
        GuiaService.getDestinosCombo(),
        GuiaService.getTiposEnvio(),
        GuiaService.configuracionSeleccion(),
        GuiaService.buscarUsuario()
      ]);

      // ── Normalizar combos ──
      if (sucRes.status === 'fulfilled') {
        const raw = sucRes.value?.data || [];
        setSucursales(normalizeComboData(raw, 'id_sucursal', 'nombre_sucursal'));
      }
      if (destRes.status === 'fulfilled') {
        const raw = destRes.value?.data || [];
        setDestinos(normalizeComboData(raw, 'id_destino', 'lugar_destino'));
      }
      if (teRes.status === 'fulfilled') {
        const raw = teRes.value?.data || [];
        setTiposEnvio(normalizeComboData(raw, 'id_tipo_envio', 'nombre_envio'));
      }

      // ── Configuración: forma de pago por defecto + tipo tarifa ──
      if (configRes.status === 'fulfilled') {
        const cfgArr = configRes.value?.data;
        if (Array.isArray(cfgArr) && cfgArr.length > 0) {
          const cfg = cfgArr[0];
          if (cfg.id_forma_pago_configuracion) {
            setDefaultFormaPagoId(String(cfg.id_forma_pago_configuracion));
          }
          setConfigTipoTarifa(parseInt(cfg.tipo_tarifa_configuracion) || 0);
          if (cfg.cobrar_iva_guia !== undefined && cfg.cobrar_iva_guia !== null) {
            setCobrarIvaGuia(cfg.cobrar_iva_guia === 1 || cfg.cobrar_iva_guia === true);
          }
          if (cfg.autocompletar_destinatario_remitente !== undefined && cfg.autocompletar_destinatario_remitente !== null) {
            setAutoCompletarDestinatario(cfg.autocompletar_destinatario_remitente === 1 || cfg.autocompletar_destinatario_remitente === true);
          }
        }
      }

      // ── Usuario: origen = nombre_canton o ciudad (NO sucursal) ──
      if (userRes.status === 'fulfilled') {
        const uData = userRes.value?.data;
        if (uData && (uData.nombre_canton || uData.canton || uData.ciudad)) {
          const val = uData.nombre_canton || uData.canton || uData.ciudad;
          setOrigen(val);
          origenOriginalRef.current = val;
        }
      }

      // Fallback: si no hay ciudad, usar la ciudad de la primera sucursal
      if (!origenOriginalRef.current && sucRes.status === 'fulfilled') {
        const raw = sucRes.value?.data || [];
        if (raw.length > 0) {
          const val = raw[0].nombre_canton || raw[0].ciudad || raw[0].nombre_sucursal || raw[0].nombre || '';
          setOrigen(val);
          origenOriginalRef.current = val;
        }
      }

      // Tipo de envío por defecto (si no es edición)
      if (!isEditing && teRes.status === 'fulfilled' && teRes.value?.data?.length > 0) {
        const first = teRes.value.data[0];
        setTipoEnvio(String(first.id_tipo_envio));
        setSelectedTipoEnvioObj(normalizeComboData([first], 'id_tipo_envio', 'nombre_envio')[0]);
      }
    } catch (error) {
      console.error('Error cargando combos:', error);
    } finally {
      setLoading(false);
    }
  };

  // ── Populate form data if editing ───────────────────
  useEffect(() => {
    if (isEditing && editarGuiaObj && !loading && destinos.length > 0 && tiposEnvio.length > 0) {
      // ExtJS envia un objeto que puede tener .data como array y .data_detalle o .detalleguia
      const cabeceraArr = Array.isArray(editarGuiaObj) ? editarGuiaObj : (editarGuiaObj.data || []);
      const cabecera = cabeceraArr[0];
      if (!cabecera) return;

      const detallesArr = editarGuiaObj.data_detalle || editarGuiaObj.detalleguia || [];

      // Origen, Destino
      setOrigen(cabecera.origen_guia || cabecera.origen || '');

      const destinoText = cabecera.destino_guia || cabecera.destino || '';
      setDestinoTexto(destinoText);
      const dMatch = destinos.find(d => 
        (d.lugar_destino || '').toLowerCase() === destinoText.toLowerCase() ||
        (d.nombre || '').toLowerCase() === destinoText.toLowerCase() ||
        (d.nombre_destino || '').toLowerCase() === destinoText.toLowerCase()
      );
      if (dMatch) setDestino(String(dMatch.id));

      // Remitente
      setRemitente({
        id_cliente: cabecera.id_remitente || cabecera.idclienterem || 0,
        cedula: cabecera.cedula_remitente || cabecera.cedula_cliente_remitente || '',
        nombres: cabecera.nombre_remitente || cabecera.nombre_cliente_remitente || '',
        direccion: cabecera.direccion_remitente || '',
        telefono: cabecera.telefono_remitente || cabecera.telefono_cliente_emisor || '',
        email: cabecera.email_remitente || '',
        tipo_identificacion: cabecera.tipo_identificacion_remitente || ''
      });

      // Destinatario
      setDestinatario({
        id_cliente: cabecera.id_destinatario || cabecera.idclienterec || 0,
        cedula: cabecera.cedula_destinatario || cabecera.cedula_cliente_receptor || '',
        nombres: cabecera.nombre_destinatario || cabecera.nombre_cliente_receptor || '',
        direccion: cabecera.direccion_destinatario || '',
        telefono: cabecera.telefono_destinatario || cabecera.telefono_cliente_receptor || '',
        telefono2: cabecera.telefono2_destinatario || '',
        email: cabecera.email_destinatario || '',
        tipo_identificacion: cabecera.tipo_identificacion_destinatario || ''
      });

      // Bandera (1=Remitente, 2=Destinatario, 3=Otros)
      const band = String(cabecera.bandera || cabecera.bandera_guia || 1);
      setFacturarA(band);

      if (band === '3') {
        setOtrosIdentidad(cabecera.cedula_otros || cabecera.cedula_cliente_otros || '');
        setOtrosNombre(cabecera.nombre_otros || cabecera.nombre_cliente_otros || '');
        setOtrosTelefono(cabecera.telefono_otros || cabecera.telefono_cliente_otros || '');
        setOtrosCorreo(cabecera.email_otros || cabecera.correo_cliente_otros || '');
        setOtrosDireccion(cabecera.direccion_otros || cabecera.direccion_cliente_otros || '');
      }

      // Compañía asociada
      const idComp = cabecera.id_fkcompania_asociada || cabecera.id_compania || cabecera.idcompania;
      if (idComp) {
        setCompania({
          id: idComp,
          id_compania: idComp,
          id_compania_asociada: idComp,
          nombre: cabecera.nombre_compania_asociada || cabecera.nombre_compania || '',
          ruc: cabecera.ruc_compania_asociada || cabecera.ruc_compania || '',
          telefono: cabecera.telefono_compania_asociada || cabecera.telefono_compania || '',
          correo: cabecera.correo_compania_asociada || cabecera.correo_compania || ''
        });
      } else {
        setCompania(null);
      }

      // Detalles
      if (detallesArr.length > 0) {
        const idTipo = detallesArr[0].id_fktipo_envio_detalle_guia || detallesArr[0].id_tipo_envio;
        if (idTipo) setTipoEnvio(String(idTipo));

        const mapDetalles = detallesArr.map((d, idx) => ({
          id: d.id_detalle_guia || d.id || `edit-${idx}-${Date.now()}`,
          contenido: d.contenido_guia || d.contenido_detalle_guia || '',
          peso: parseFloat(d.peso_guia || d.peso_detalle_guia) || 0,
          precioUnitario: parseFloat(d.costo_detalle_guia || d.subtotal_detalle_guia) || 0,
          cantidad: parseFloat(d.cantidad_detalle_guia || d.cantidad) || 1,
          descuento: parseFloat(d.tipo_descuento_detalle_guia || d.descuento) || 0,
          iva: parseFloat(d.tipo_iva_detalle_guia || d.iva) || 0,
          tarifa: parseFloat(d.total_tarifa_detalle_guia || d.tarifa) || 0,
          subtotal: parseFloat(d.total_detalle_guia || d.subtotal) || 0
        }));
        setDetalles(mapDetalles);
      }

      // Otros
      setDescuentoTipo(String(cabecera.tipodescuento || cabecera.descuento_tipo || cabecera.tipo_descuento_guia || '0'));
      setObservacion(cabecera.observacion_guia || cabecera.observacion || '');

      const vDec = parseFloat(cabecera.valor_declarado_valor || cabecera.valor_declarado || 0);
      if (vDec > 0) {
        setValorDeclaradoActivo(true);
        setValorDeclaradoPorcentaje(cabecera.porcentaje || '');
        setValorDeclaradoValor(vDec);
      }

      const numMan = cabecera.numero_manual || cabecera.si_numero_manual || 0;
      if (numMan === 1 || numMan === '1' || numMan === true || (cabecera.numero_manual_guia && String(cabecera.numero_manual_guia).trim() !== '')) {
        setNumeroManual(true);
        setNumeroManualGuia(cabecera.numero_manual_guia || '');
      }
    }
  }, [isEditing, editarGuiaObj, loading, destinos, tiposEnvio]);

  // ── Cargar cobros existentes en modo edición (una vez) ──
  useEffect(() => {
    if (!isEditing || !idGuiaEdit || comprobantesIni !== null) return;
    let vivo = true;
    (async () => {
      try {
        const r = await GuiaService.getComprobantesPorCaja(idGuiaEdit);
        const rows = Array.isArray(r?.data) ? r.data : [];
        const mapped = rows
          .filter(c => String(c.estado_comprobante_cobro || '').toUpperCase() !== 'ANULADA')
          .map(c => ({
            id: c.id_comprobante_cobro,
            _existing: true,
            id_comprobante_cobro: c.id_comprobante_cobro,
            id_forma_pago: String(c.id_fkforma_pago ?? ''),
            nombre: c.nombre_forma_pago || 'Pago',
            monto: parseFloat(c.monto_comprobante_cobro) || 0,
            pagado_por: pagadoPor,
            detalle: c.observacion_comprobante_cobro || ''
          }));
        if (!vivo) return;
        setComprobantesIni(mapped);
        if (mapped.length > 0) setPagos(mapped);
      } catch (e) {
        console.warn('No se pudieron cargar los cobros de la guía', e);
        if (vivo) setComprobantesIni([]);
      }
    })();
    return () => { vivo = false; };
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [isEditing, idGuiaEdit]);

  // ── Handler crear/aperturar caja ────────────────────
  const handleCrearCaja = async (data) => {
    try {
      const response = await cajaService.insertarAperturaCaja(data);
      if (response.success) {
        toast.success('Caja aperturada exitosamente');
        setShowCajaModal(false);
        const verify = await cajaService.validarCaja();
        const verifyId = verify.id_caja || verify.data?.id_caja;
        if (verify.success && verifyId) {
          setLocalCajaId(verifyId);
        }
        setCajaResolved(true);
      } else {
        toast.error(response.message || 'Error al aperturar caja');
      }
    } catch (error) {
      toast.error('Error al aperturar caja');
    }
  };

  const handleCerrarModalCaja = () => {
    setShowCajaModal(false);
    navigate('/guias');
  };

  // ── Handler buscar "Otros" por identidad ──────────────
  const handleBuscarOtros = async () => {
    if (!otrosIdentidad || otrosIdentidad.length < 5) return;
    setOtrosLoading(true);
    try {
      const res = await GuiaService.buscarClientePorIdentificacion(otrosIdentidad);
      // El API de clientes devuelve { success, total, data: [ { ... } ] }
      const lista = Array.isArray(res?.data) ? res.data : (res?.data ? [res.data] : []);
      const data = lista[0];
      if (res?.success !== false && data && (data.id_cliente || data.id)) {
        const nombre = data.nombre_cliente || data.nombres || data.nombre || '';
        const telefono = data.telefono_cliente || data.telefono || '';
        const correo = data.email_cliente || data.email || data.correo || '';
        const direccion = data.direccion_cliente || data.direccion || '';

        setOtrosNombre(nombre);
        setOtrosTelefono(telefono);
        setOtrosCorreo(correo);
        setOtrosDireccion(direccion);

        const validacionCorreoOtros = validarCorreo(correo, { permitirVacio: true });
        if (!telefono || !correo || !validacionCorreoOtros.valido) {
          toast.error(
            correo && !validacionCorreoOtros.valido
              ? `El correo del cliente "Otros" no es válido: ${describirCorreo(validacionCorreoOtros)}`
              : 'El cliente "Otros" no tiene correo o teléfono. Debe actualizarlos para continuar.'
          );
        } else {
          toast.success('Cliente "Otros" encontrado');
        }
      } else {
        toast('Cliente no encontrado. Puede crear uno nuevo.');
      }
    } catch (e) {
      console.error('Error buscando otros:', e);
    } finally {
      setOtrosLoading(false);
    }
  };

  const handleLimpiarOtros = () => {
    setOtrosIdentidad('');
    setOtrosNombre('');
    setOtrosTelefono('');
    setOtrosCorreo('');
    setOtrosDireccion('');
  };

  // ── Handler Nuevo Cliente Otros ──────────────────────
  const handleNuevoClienteOtros = async () => {
    if (!otrosNewCliente.nombre_cliente || !otrosNewCliente.identificacion_cliente) {
      toast.error('Identificación y Nombre son obligatorios');
      return;
    }
    const validacionIdentificacion = validarIdentificacion(
      otrosNewCliente.identificacion_cliente,
      otrosNewCliente.tipo_identificacion_cliente
    );
    if (!validacionIdentificacion.valido) {
      toast.error(validacionIdentificacion.mensaje);
      return;
    }
    if (otrosNewCliente.email_cliente) {
      const validacionCorreo = validarCorreo(otrosNewCliente.email_cliente);
      if (!validacionCorreo.valido) {
        toast.error(describirCorreo(validacionCorreo));
        return;
      }
    }
    setOtrosLoading(true);
    try {
      const { api } = await import('../../config/axios');
      await api.post('/cliente/ingresarActualizarCliente', {
        identificacion_cliente: otrosNewCliente.identificacion_cliente,
        tipo_identificacion_cliente: otrosNewCliente.tipo_identificacion_cliente,
        nombre_cliente: otrosNewCliente.nombre_cliente,
        direccion_cliente: otrosNewCliente.direccion_cliente,
        email_cliente: otrosNewCliente.email_cliente,
        telefono_cliente: otrosNewCliente.telefono_cliente
      });
      setOtrosIdentidad(otrosNewCliente.identificacion_cliente);
      setOtrosNombre(otrosNewCliente.nombre_cliente);
      setOtrosTelefono(otrosNewCliente.telefono_cliente);
      setOtrosCorreo(otrosNewCliente.email_cliente);
      setOtrosDireccion(otrosNewCliente.direccion_cliente);
      setOtrosShowCreate(false);
      toast.success('Cliente creado exitosamente');
    } catch (error) {
      console.error('Error creando cliente:', error);
      toast.error('Error al crear el cliente');
    } finally {
      setOtrosLoading(false);
    }
  };

  // ── Handler Convenio ────────────────────────────────
  const handleConvenioFound = (conv) => {
    setConvenio(conv);
  };

  // ── Autocompletar destinatario desde remitente ──────
  const handleDestinatarioAutoFill = (data) => {
    if (!autoCompletarDestinatario) return;
    if (!data) return;
    const aux = data.id_cliente_receptor || data.id_cliente || data.cedula_cliente_receptor;
    if (!aux) return;
    const clienteData = {
      id_cliente: data.id_cliente_receptor || data.id_cliente || 0,
      cedula: data.cedula_cliente_receptor || data.identificacion_cliente || '',
      nombres: data.nombre_cliente_receptor || data.nombre_cliente || '',
      direccion: data.direccion_cliente_receptor || data.direccion_cliente || '',
      telefono: data.telefono_cliente_receptor || data.telefono_cliente || '',
      email: data.correo_cliente_receptor || data.email_cliente_receptor || data.email_cliente || '',
      telefono2: data.telefono2_cliente_receptor || data.telefono2 || ''
    };
    if (clienteData.nombres) {
      handleSetDestinatario(clienteData);
      toast.success('Destinatario autocompletado del último envío');
    }
  };

  // ── Wrappers para limpiar errores al cambiar campos ──
  const handleSetRemitente = (data) => { setRemitente(data); setFieldErrors(prev => ({ ...prev, remitente: undefined })); };
  const handleSetDestinatario = (data) => { setDestinatario(data); setFieldErrors(prev => ({ ...prev, destinatario: undefined })); };
  const handleSetCompania = (data) => { setCompania(data); setFieldErrors(prev => ({ ...prev, compania: undefined })); };
  const handleSetDestino = (id, texto, companyToSet = undefined) => { 
    setDestino(id); 
    setDestinoTexto(texto); 
    setFieldErrors(prev => ({ ...prev, destino: undefined })); 

    if (companyToSet !== undefined) {
      setCompania(companyToSet);
    } else {
      if (!id && !texto) {
        setCompania(null);
        return;
      }
      const matches = destinos.filter(d => 
        (id && String(d.id || d.id_destino) === String(id)) ||
        (texto && (
          (d.nombre || '').toLowerCase() === texto.toLowerCase() ||
          (d.nombre_destino || '').toLowerCase() === texto.toLowerCase() ||
          (d.lugar_destino || '').toLowerCase() === texto.toLowerCase()
        ))
      );

      if (matches.length === 1) {
        const match = matches[0];
        if (match.idfk_compania_asociada_destino || match.id_compania_asociada) {
          setCompania({
            id: match.idfk_compania_asociada_destino || match.id_compania_asociada,
            id_compania: match.idfk_compania_asociada_destino || match.id_compania_asociada,
            id_compania_asociada: match.idfk_compania_asociada_destino || match.id_compania_asociada,
            nombre: match.nombre_compania_asociada || '',
            ruc: match.ruc_compania_asociada || match.ruc_compania || match.ruc || '',
            telefono: match.telefono_compania_asociada || match.numero_contacto || '',
            correo: match.correo_compania_asociada || ''
          });
        } else {
          setCompania(null);
        }
      } else if (matches.length > 1) {
        const primerMatch = matches[0];
        const mismaCompania = matches.every(m => (m.idfk_compania_asociada_destino || m.id_compania_asociada) === (primerMatch.idfk_compania_asociada_destino || primerMatch.id_compania_asociada));
        if (mismaCompania && (primerMatch.idfk_compania_asociada_destino || primerMatch.id_compania_asociada)) {
          setCompania({
            id: primerMatch.idfk_compania_asociada_destino || primerMatch.id_compania_asociada,
            id_compania: primerMatch.idfk_compania_asociada_destino || primerMatch.id_compania_asociada,
            id_compania_asociada: primerMatch.idfk_compania_asociada_destino || primerMatch.id_compania_asociada,
            nombre: primerMatch.nombre_compania_asociada || '',
            ruc: primerMatch.ruc_compania_asociada || primerMatch.ruc_compania || primerMatch.ruc || '',
            telefono: primerMatch.telefono_compania_asociada || primerMatch.numero_contacto || '',
            correo: primerMatch.correo_compania_asociada || ''
          });
        } else {
          setMultiCompaniaOptions(matches);
          setShowMultiCompaniaModal(true);
        }
      } else {
        setCompania(null);
      }
    }
  };
  const handleSetTipoEnvio = (val) => { setTipoEnvio(val); setFieldErrors(prev => ({ ...prev, tipoEnvio: undefined })); };
  const handleSetDetalles = (data) => { setDetalles(data); setFieldErrors(prev => ({ ...prev, detalles: undefined })); };

  const bandera = parseInt(facturarA) || 1; // 1=Remitente, 2=Destinatario, 3=Otros
  const canceladopor = pagadoPor === '1' ? 0 : 1; // 0=Remitente, 1=Destinatario

  // Totales de la guía en un solo lugar: los usan el resumen, el panel de
  // forma de pago (auto-pago / "A Pagar") y el guardado. Antes el panel de
  // pagos ignoraba el descuento global (50%/100%) y el cobro automático
  // quedaba mayor que el total de la factura.
  const totalesGuia = useMemo(
    () => calcularTotalesGuia({ detalles, descuentoTipo, tiposEnvio, cobrarIvaGuia }),
    [detalles, descuentoTipo, tiposEnvio, cobrarIvaGuia]
  );

  // El correo y el celular capturados en la guía deben quedar en el directorio
  // de clientes; antes solo se guardaban en la guía y el cliente que volvía a
  // comprar los tenía que dictar otra vez.
  const guardarContactosDeLaGuia = () => {
    const clientes = [
      {
        identificacion: remitente?.cedula,
        tipo_identificacion: remitente?.tipo_identificacion,
        nombre: remitente?.nombres,
        direccion: remitente?.direccion,
        telefono: remitente?.telefono,
        email: remitente?.email,
      },
      {
        identificacion: destinatario?.cedula,
        tipo_identificacion: destinatario?.tipo_identificacion,
        nombre: destinatario?.nombres,
        direccion: destinatario?.direccion,
        telefono: destinatario?.telefono,
        email: destinatario?.email,
      },
    ];
    if (facturarA === '3') {
      clientes.push({
        identificacion: otrosIdentidad,
        nombre: otrosNombre,
        direccion: otrosDireccion,
        telefono: otrosTelefono,
        email: otrosCorreo,
      });
    }

    void guardarContactosClientes(clientes).then((guardado) => {
      if (!guardado) {
        toast(
          'La guía se guardó, pero el directorio de clientes no guardó el correo/teléfono. Vuelva a intentarlo.',
          { icon: '⚠️', duration: 7000 }
        );
      }
    });
  };

  // ── Handler Guardar ──────────────────────────────────
  const handleGuardarInterno = async () => {
    // ── Validaciones completas con errores en rojo ANTES de confirmación ──
    // En edición solo se exigen remitente, destinatario y destino (los valores van bloqueados)
    const errors = {};
    if (!remitente || !remitente.cedula || !remitente.nombres) errors.remitente = true;
    if (!destinatario || !destinatario.cedula || !destinatario.nombres) errors.destinatario = true;
    if (!origen) errors.origen = true;
    if (!destino || !destinoTexto) errors.destino = true;
    if (!isEditing) {
      if (!compania) errors.compania = true;
      if (!tipoEnvio) errors.tipoEnvio = true;
      if (facturarA === '3') {
        if (!otrosIdentidad || !otrosNombre || !otrosTelefono || !otrosCorreo) {
          errors.otros = true;
          toast.error('Debe completar el correo y teléfono en la sección "Otros"');
        }
      }
      if (detalles.length === 0) errors.detalles = true;
      const detalleInvalido = detalles.find(d => !d.contenido || (parseFloat(d.precioUnitario) <= 0 && parseFloat(d.subtotal) <= 0));
      if (detalleInvalido) errors.detalles = true;
    }

    if (Object.keys(errors).length > 0) {
      setFieldErrors(errors);
      toast.error('Complete los campos marcados en rojo antes de guardar');
      return;
    }
    setFieldErrors({});

    // Validar caja aperturada (ExtJS: validarcaja antes de guardar)
    const cajaId = localCajaId || user?.id_caja_global || user?.id_caja;
    if (!cajaId) {
      toast.error('No hay una caja aperturada. Debe aperturar una caja primero.');
      return;
    }

    // Confirmación (ExtJS behavior)
    const confirmGuardar = await Swal.fire({ title: '¿Guardar guía?', text: '¿Está seguro de guardar la guía?', icon: 'question', showCancelButton: true, confirmButtonText: 'Sí, guardar', cancelButtonText: 'Cancelar' });
    if (!confirmGuardar.isConfirmed) return;

    // ── EDICIÓN RESTRINGIDA: solo destino + remitente + destinatario ──
    // Los valores (detalles, totales, pagos, factura) NO se envían ni se tocan.
    if (isEditing) {
      if (!remitente?.cedula || !remitente?.nombres || !destinatario?.cedula || !destinatario?.nombres || !destinoTexto) {
        toast.error('Complete remitente, destinatario y destino antes de guardar');
        return;
      }
      setSaving(true);
      try {
        const editParams = {
          id_guia: parseInt(idGuiaEdit),
          destino_guia: destinoTexto || '',
          destino: destinoTexto || '',
          idclienterem: remitente.id_cliente || 0,
          id_remitente: remitente.id_cliente || null,
          cedula_remitente: remitente.cedula,
          tipo_identificacion_remitente: inferirTipoIdentificacion(remitente.cedula, remitente.tipo_identificacion),
          nombre_remitente: remitente.nombres,
          direccion_remitente: remitente.direccion,
          direccionemisor: remitente.direccion,
          telefono_remitente: remitente.telefono,
          telefonoemisor: remitente.telefono,
          email_remitente: remitente.email,
          correoemisor: remitente.email,
          idclienterec: destinatario.id_cliente || 0,
          id_destinatario: destinatario.id_cliente || null,
          cedula_destinatario: destinatario.cedula,
          tipo_identificacion_destinatario: inferirTipoIdentificacion(destinatario.cedula, destinatario.tipo_identificacion),
          cedula_receptor: destinatario.cedula,
          nombre_destinatario: destinatario.nombres,
          nombre_receptor: destinatario.nombres,
          direccion_destinatario: destinatario.direccion,
          direccionreceptor: destinatario.direccion,
          telefono_destinatario: destinatario.telefono,
          telefonoreceptor: destinatario.telefono,
          email_destinatario: destinatario.email,
          correorecptor: destinatario.email,
        };
        const editResult = await GuiaService.actualizarGuia(editParams);
        if (editResult && editResult.success) {
          guardarContactosDeLaGuia();
          toast.success('Guía actualizada correctamente');
          navigate('/guias');
        } else {
          toast.error(editResult?.message || 'No se pudo actualizar la guía');
        }
      } catch (err) {
        console.error(err);
        toast.error('Error al actualizar la guía');
      } finally {
        setSaving(false);
      }
      return;
    }

    // ID del cliente según bandera (1=Remitente, 2=Destinatario, 3=Otros)
    const idClienteFactura = facturarA === '1'
      ? (remitente?.id_cliente || 0)
      : facturarA === '2'
        ? (destinatario?.id_cliente || 0)
        : 0;

    const {
      totalSubtotal, subtotalConIva, subtotalSinIva, totalDescuento, totalTarifa, totalIva, totalGeneral,
    } = totalesGuia;

    const parametros = {
      // Cabecera (coincide con ExtJS form field names)
      origen_guia: origen || user?.sucursal || user?.nombre_sucursal || user?.canton || '',
      origen: origen || user?.sucursal || user?.nombre_sucursal || user?.canton || '',
      destino_guia: destinoTexto || '',
      destino: destinoTexto || '',
      tipo_envio: parseInt(tipoEnvio) || null,
      id_fktipo_envio_guia: parseInt(tipoEnvio) || null,
      fechaguia: new Date().toISOString().split('T')[0],

      // Bandera (determina qué ID de cliente usar para factura: 1=Remitente, 2=Destinatario, 3=Otros)
      bandera: bandera,

      // Quién paga (0=Remitente, 1=Destinatario)
      canceladopor: canceladopor,

      // Caja global (del usuario autenticado o recién creada)
      id_caja_global: localCajaId || user?.id_caja_global || null,

      // Remitente (usa idclienterem como ExtJS)
      idclienterem: remitente.id_cliente || 0,
      id_remitente: remitente.id_cliente || null,
      cedula_remitente: remitente.cedula,
      tipo_identificacion_remitente: inferirTipoIdentificacion(remitente.cedula, remitente.tipo_identificacion),
      nombre_remitente: remitente.nombres,
      direccion_remitente: remitente.direccion,
      direccionemisor: remitente.direccion,
      telefono_remitente: remitente.telefono,
      telefonoemisor: remitente.telefono,
      email_remitente: remitente.email,
      correoemisor: remitente.email,

      // Destinatario (usa idclienterec como ExtJS)
      idclienterec: destinatario.id_cliente || 0,
      id_destinatario: destinatario.id_cliente || null,
      cedula_destinatario: destinatario.cedula,
      tipo_identificacion_destinatario: inferirTipoIdentificacion(destinatario.cedula, destinatario.tipo_identificacion),
      cedula_receptor: destinatario.cedula,
      nombre_destinatario: destinatario.nombres,
      nombre_receptor: destinatario.nombres,
      direccion_destinatario: destinatario.direccion,
      direccionreceptor: destinatario.direccion,
      telefono_destinatario: destinatario.telefono,
      telefonoreceptor: destinatario.telefono,
      email_destinatario: destinatario.email,
      correorecptor: destinatario.email,
      telefono2_destinatario: destinatario.telefono2 || '',

      // A quién se factura
      facturar_a: parseInt(facturarA) || 1,
      a_quien_factura: parseInt(facturarA) || 1,

      // Compañía (ExtJS field name: idcompania)
      id_compania: compania?.id || compania?.id_compania || null,
      idcompania: compania?.id || compania?.id_compania || null,
      nombre_compania: compania?.nombre || '',
      ruc_compania: compania?.ruc || '',
      telefono_compania: compania?.telefono || '',

      // Otros (si facturar_a = 3)
      id_cliente_otros: 0,
      identidad_otros: facturarA === '3' ? otrosIdentidad : null,
      cedula_otros: facturarA === '3' ? otrosIdentidad : null,
      tipo_identificacion_otros: facturarA === '3' ? inferirTipoIdentificacion(otrosIdentidad) : null,
      nombre_otros: facturarA === '3' ? otrosNombre : null,
      telefono_otros: facturarA === '3' ? otrosTelefono : null,
      email_otros: facturarA === '3' ? otrosCorreo : null,
      correo_otros: facturarA === '3' ? otrosCorreo : null,
      direccion_otros: facturarA === '3' ? otrosDireccion : null,

      // Descuento (tipodescuento como en ExtJS)
      descuento_tipo: descuentoTipo,
      tipodescuento: descuentoTipo,

      // Valor Declarado (ExtJS: porcentaje + valor_declarado_valor)
      porcentaje: valorDeclaradoActivo ? (parseFloat(sanitizeNum(valorDeclaradoPorcentaje)) || 0) : 0,
      valor_declarado: valorDeclaradoActivo
        ? (parseFloat(sanitizeNum(valorDeclaradoValor)) || (totalGeneral * (parseFloat(sanitizeNum(valorDeclaradoPorcentaje)) || 0) / 100) || 0)
        : 0,
      valor_declarado_valor: valorDeclaradoActivo ? (parseFloat(sanitizeNum(valorDeclaradoValor)) || 0) : 0,

      // Número Manual
      numero_manual: numeroManual ? 1 : 0,
      si_numero_manual: numeroManual ? 1 : 0,
      numero_manual_guia: numeroManual ? numeroManualGuia : null,

      // Detalles (array con nombres exactos que espera el backend = ExtJS)
      detalle_guia: detalles.map(d => ({
        // Cada bulto conserva el tipo de envío elegido al agregarlo; si no lo
        // tiene, se usa el del combo principal como respaldo.
        id_fktipo_envio_detalle_guia: parseInt(d.tipoEnvioId || tipoEnvio) || null,
        contenido_guia: d.contenido || '',
        peso_guia: d.peso || 0,
        costo_detalle_guia: d.precioUnitario || 0,
        documento_detalle_guia: '',
        tipo_descuento_detalle_guia: d.descuento || 0,
        tipo_iva_detalle_guia: d.iva || 0,
        total_detalle_guia: d.total || 0,
        subtotal_detalle_guia: d.subtotal || 0,
        cantidad_detalle_guia: d.cantidad || 1,
        total_tarifa_detalle_guia: d.tarifa || 0,
        id_guia: 0,
        sucursal: parseInt(user?.id_sucursal || user?.sucursal) || 0
      })),

      // Pagos (array con nombres exactos = ExtJS; en edición se incluye el
      // id del comprobante existente para actualizarlo en vez de duplicarlo)
      comprobante_cobro: pagos
        .filter(p => (parseFloat(p.monto) || 0) > 0 && p.id_forma_pago)
        .map(p => ({
          id_comprobante_cobro: p._existing ? p.id : null,
          concepto_detalle: p.nombre || '',
          monto_comprobante: p.monto || 0,
          id_fkcliente: idClienteFactura,
          id_fkforma: Number(p.id_forma_pago),
          observacion_comprobante: p.detalle || ''
        })),

      // Totales calculados
      subtotal_12: subtotalConIva,
      subtotal12: subtotalConIva,
      subtotal_0: subtotalSinIva,
      subtotal0: subtotalSinIva,
      subtotalguia: totalSubtotal,
      descuentoguia: totalDescuento,
      tarifa_factura: totalTarifa,
      valor_tarifa_adicional_guia: totalTarifa,
      impuestoiva: totalIva,
      total_factura: totalGeneral,

      // Valor total (display)
      valor_total: totalGeneral,
      total: totalGeneral,

      // Metadatos
      observacion: observacion,
      id_usuario: user?.id_usuario || user?.id,
      id_sucursal: user?.id_sucursal || user?.sucursal || null,
      sucursal: parseInt(user?.id_sucursal || user?.sucursal) || 0,
      estado: 'Pendiente'
    };

    setSaving(true);
    try {
      const result = await GuiaService.insertarGuia(parametros);

      if (result && result.success) {
        // Verificar tipo de respuesta (tipo 3 = no hay caja aperturada)
        if (result.tipo === 3) {
          toast.error(result.mensaje || 'No hay una caja aperturada');
          return;
        }
        const idGuia = result.message || result.id_guia;
        toast.success(`Guía guardada exitosamente. N° ${idGuia || ''}`);
        guardarContactosDeLaGuia();

        // Capturar datos necesarios antes del reset del formulario
        const idUsuario = user?.id_usuario || 0;
        const tenantId = user?.tenant_id || user?.id_tenant || 1;
        const generatorUrl = `/php/guiaPdfImpresion.php?id_guia=${idGuia}&id_usuario_global=${idUsuario}&tenantId=${tenantId}`;
        const fullPdfUrl = `${window.location.origin}${generatorUrl}`;
        const currentMetodo = metodoImpresion;
        const currentPrinter = printerGuias;
        const celDest = (destinatario?.telefono || destinatario?.telefono2 || '').replace(/\D/g, '');
        const nomDest = destinatario?.nombres || 'cliente';
        const celRem = (remitente?.telefono || '').replace(/\D/g, '');
        const nomRem = remitente?.nombres || 'cliente';

        // Reset rápido del formulario (300ms) para que el operador continúe de inmediato
        setTimeout(() => handleResetForm(), 300);

        // Auto-imprimir / abrir PDF y enviar WhatsApp en segundo plano
        if (idGuia) {
          if (currentMetodo !== 'directa') {
            // Abrir visor de inmediato mostrando el nuevo spinner de carga
            setPdfTitle(`Guía N° ${idGuia}`);
            setPdfUrl(generatorUrl);
            setPdfModalOpen(true);
          }

          // Proceso en background (QZ Tray y WhatsApp) sin bloquear la UI
          (async () => {
            try {
              if (currentMetodo === 'directa') {
                if (!currentPrinter) {
                  toast.error('No hay impresora de guías configurada');
                  setPdfTitle(`Guía N° ${idGuia}`);
                  setPdfUrl(generatorUrl);
                  setPdfModalOpen(true);
                } else {
                  const loadQZ = () => new Promise((resolve, reject) => {
                    if (window.qz) return resolve();
                    const s = document.createElement('script');
                    s.src = '/qz.js';
                    s.onload = () => resolve();
                    s.onerror = () => reject(new Error('No se pudo cargar qz.js'));
                    document.head.appendChild(s);
                  });

                  const configurarQZ = () => {
                    if (!window.qz) return;
                    qz.security.setSignatureAlgorithm('SHA256');
                    qz.security.setCertificatePromise((resolve) => {
                      fetch('/digital-certificate.crt', { cache: 'no-store', headers: { 'Cache-Control': 'no-cache' } })
                        .then(r => r.ok ? r.text() : null).then(resolve).catch(() => resolve(null));
                    });
                    qz.security.setSignaturePromise((toSign) => (resolve) => {
                      api.get('/configuracion/sign-message', { params: { request: toSign } })
                        .then(res => resolve(res.data))
                        .catch(err => {
                          console.error('Error signing message', err);
                          resolve(null);
                        });
                    });
                  };

                  const conectarQZ = () => {
                    if (!window.qz) return Promise.reject('Librería no cargada');
                    if (qz.websocket.isActive()) return Promise.resolve();
                    const TIMEOUT_MS = 3000;
                    let timeoutId;
                    const timeoutPromise = new Promise((_, reject) => {
                      timeoutId = setTimeout(() => reject(new Error('Timeout')), TIMEOUT_MS);
                    });
                    return Promise.race([
                      qz.websocket.connect({ retries: 0, delay: 0, usingSecure: false }),
                      timeoutPromise
                    ]).finally(() => clearTimeout(timeoutId));
                  };

                  await loadQZ();
                  configurarQZ();
                  await conectarQZ();

                  const copiasGuias = parseInt(localStorage.getItem('copias_guias')) || 1;
                  const config = window.qz.configs.create(currentPrinter, {
                    copies: copiasGuias,
                    scaleContent: true,
                    units: 'mm',
                    margins: { top: 0, bottom: 0, left: 8, right: 2 }
                  });
                  const data = [{
                    type: 'pixel',
                    format: 'pdf',
                    flavor: 'file',
                    data: fullPdfUrl
                  }];
                  await window.qz.print(config, data);
                  toast.success('Guía impresa en ' + currentPrinter);
                }
              }

              // Enviar WhatsApp en background
              const telefonosAEnviar = [];
              if (celDest.length >= 9) {
                telefonosAEnviar.push({ numero: celDest, nombre: nomDest });
              }
              if (celRem.length >= 9 && celRem !== celDest) {
                telefonosAEnviar.push({ numero: celRem, nombre: nomRem });
              }

              const empDataStr = sessionStorage.getItem('empresa_data');
              const empData = empDataStr ? JSON.parse(empDataStr) : null;
              const enviarWhatsapp = empData ? empData.enviar_whatsapp === 1 : false;

              if (enviarWhatsapp && telefonosAEnviar.length > 0) {
                for (const t of telefonosAEnviar) {
                  try {
                    const mensajeGuia = `Estimado(a) ${t.nombre},\n\nAdjuntamos la guía N° ${idGuia} de su encomienda. ¡Gracias por preferirnos!`;
                    await api.post('/whatsapp/enviar', {
                      number: t.numero,
                      message: mensajeGuia,
                      fileUrl: fullPdfUrl
                    });
                  } catch (e) {
                    console.error('Error enviando WhatsApp guia a ' + t.numero, e);
                  }
                }
                toast.success('Guía enviada por WhatsApp');
              }
            } catch (err) {
              console.error('Error en proceso de impresión/notificación de guía:', err);
              if (currentMetodo === 'directa') {
                toast.error('Error al imprimir vía QZ Tray. Abriendo PDF manual...');
                setPdfTitle(`Guía N° ${idGuia}`);
                setPdfUrl(generatorUrl);
                setPdfModalOpen(true);
              }
            }
          })();
        }
      } else {
        toast.error(result?.data || 'Error al guardar la guía');
      }
    } catch (error) {
      console.error('Error guardando guía:', error);
      toast.error(error?.response?.data?.message || 'Error al guardar la guía');
    } finally {
      setSaving(false);
    }
  };

  // Envoltorio con candado: un doble clic / doble Enter ya no crea dos guías.
  const handleGuardar = async () => {
    if (savingRef.current) return;
    savingRef.current = true;
    try {
      await handleGuardarInterno();
    } finally {
      savingRef.current = false;
    }
  };

  // ── Reset form for next guía ─────────────────────────
  const handleResetForm = () => {
    setFieldErrors({});
    setOrigen(origenOriginalRef.current);
    setDestino('');
    setDestinoTexto('');
    setTipoEnvio('');
    setRemitente(null);
    setDestinatario(null);
    setFacturarA('1');
    setConvenio(null);
    setCompania(null);
    setDetalles([]);
    setDescuentoTipo('0');
    setValorDeclaradoActivo(false);
    setValorDeclaradoPorcentaje('');
    setValorDeclaradoValor('');
    setNumeroManual(false);
    setNumeroManualGuia('');
    setPagos([]);
    setPagadoPor('1');
    setObservacion('');
    setOtrosIdentidad('');
    setOtrosNombre('');
    setOtrosTelefono('');
    setOtrosCorreo('');
    setOtrosDireccion('');
    setSelectedTipoEnvioObj(null);
    setFormResetKey(k => k + 1);
    toast.success('Formulario listo para nueva guía');
  };

  // ── Handler Cancelar (confirmación como ExtJS) ────────
  const handleCancelar = async () => {
    const hasChanges = remitente || destinatario || detalles.length > 0 || observacion;
    if (hasChanges) {
      const confirmCancel = await Swal.fire({ title: '¿Cancelar?', text: '¿Desea cancelar la guía? Se perderán los cambios.', icon: 'warning', showCancelButton: true, confirmButtonText: 'Sí, cancelar', cancelButtonText: 'No' });
      if (!confirmCancel.isConfirmed) return;
    }
    navigate('/guias');
  };

  if (cajaChecking || loading) {
    return (
      <div className="flex items-center justify-center h-96">
        <div className="text-center">
          <div className="w-12 h-12 border-4 border-indigo-200 border-t-indigo-600 rounded-full animate-spin mx-auto mb-4"></div>
          <p className="text-xs font-bold text-slate-500 uppercase tracking-widest">Cargando formulario...</p>
        </div>
      </div>
    );
  }

  const cardClass = "bg-white rounded-xl shadow-sm border border-slate-200/80";
  const inputClass = "w-full h-8 px-2.5 text-xs border border-slate-200 rounded-lg focus:outline-none focus:ring-2 focus:ring-indigo-500/20 focus:border-indigo-400 bg-white text-slate-700 transition-all duration-150";
  const inputRO = `${inputClass} bg-slate-50 cursor-not-allowed text-slate-400 border-dashed`;
  const labelClass = "block text-[10px] font-semibold text-slate-500 uppercase tracking-wider mb-1.5";
  const sectionTitle = { fontSize: '13px', fontWeight: 700, color: '#0f172a', marginBottom: '12px', display: 'flex', alignItems: 'center', gap: '10px', letterSpacing: '-0.01em' };
  const sectionIcon = { width: '26px', height: '26px', borderRadius: '7px', display: 'flex', alignItems: 'center', justifyContent: 'center', fontSize: '11px' };

  return (
    <div className="flex flex-col h-full bg-gradient-to-br from-slate-50 to-slate-100/60">
      {/* ── CABECERA ─────────────────────────────────────── */}
      <div className="bg-white border-b border-slate-200/80 shadow-sm shrink-0">
        <div className="flex items-center justify-between px-5 py-3">
          <div className="flex items-center gap-3.5">
            <div className="w-9 h-9 rounded-xl bg-gradient-to-br from-emerald-500 to-emerald-600 text-white flex items-center justify-center shadow-md shadow-emerald-200">
              <i className="fas fa-plus-circle text-sm"></i>
            </div>
            <div>
              <h1 className="text-sm font-extrabold text-slate-800 uppercase tracking-tight leading-none">{isEditing ? `Editar Guía N° ${idGuiaEdit}` : 'Nueva Guía'}</h1>
              <p className="text-[10px] font-semibold text-slate-400 uppercase tracking-widest mt-0.5">{isEditing ? 'Modificación de Encomienda' : 'Registro de Encomienda'}</p>
            </div>
          </div>
        </div>
      </div>

      {/* ── CONTENIDO SCROLLABLE ──────────────────────────── */}
      <div className="flex-1 overflow-y-auto p-5 space-y-5">

        {/* ═══════════════════════════════════════════════════
            FILA 1: Info Básica (50%) + Datos Compañía (50%)
            ExtJS: layout column 50/50
        ═══════════════════════════════════════════════════ */}
        <div style={{ display: 'grid', gridTemplateColumns: '1fr 1fr', gap: '12px' }}>
          {/* Info Básica */}
          <div className={cardClass} style={{ padding: '16px' }}>
            <h3 style={sectionTitle}>
              <div style={{ ...sectionIcon, background: 'linear-gradient(135deg, #eef2ff, #e0e7ff)' }}>
                <i className="fas fa-map-marker-alt" style={{ color: '#4f46e5', fontSize: '11px' }}></i>
              </div>
              Datos de la Guía
            </h3>
            <div style={{ display: 'grid', gridTemplateColumns: '1fr 1fr 1fr', gap: '10px' }}>
              {/* Origen = nombre_canton del usuario (read-only, NO sucursal) */}
              <div>
                <label className={labelClass}>Origen *</label>
                <input type="text" className={fieldErrors.origen ? `${inputRO} border-2 border-red-400 ring-2 ring-red-200` : inputRO} readOnly value={origen} placeholder="Cargando..." />
              </div>
              {/* Destino (autocomplete escribible) */}
              <div style={{ position: 'relative' }}>
                <label className={labelClass}>Destino *</label>
                <div style={{ display: 'flex', gap: '4px', alignItems: 'center' }}>
                  <input type="text" className={fieldErrors.destino ? `${inputClass} border-2 border-red-400` : inputClass} style={{ flex: 1 }}
                    value={destinoTexto}
                    onChange={(e) => {
                      const val = e.target.value;
                      setDestinoTexto(val);
                      setFieldErrors(prev => ({ ...prev, destino: undefined }));
                      setDestinoAbierto(true);

                      const exactMatch = destinos.find(d => 
                        (d.lugar_destino || '').toLowerCase() === val.trim().toLowerCase() ||
                        (d.nombre || '').toLowerCase() === val.trim().toLowerCase() ||
                        (d.nombre_destino || '').toLowerCase() === val.trim().toLowerCase()
                      );
                      if (exactMatch) {
                        handleSetDestino(String(exactMatch.id || exactMatch.id_destino), exactMatch.lugar_destino || exactMatch.nombre || exactMatch.nombre_destino);
                      } else {
                        setDestino('');
                        setCompania(null);
                      }
                    }}
                    onFocus={() => {
                      setDestinoAbierto(true);
                    }}
                    onKeyDown={(e) => {
                      if (e.key === 'Enter') {
                        e.preventDefault();
                        const val = destinoTexto.trim().toLowerCase();
                        const filtrados = destinos.filter(d => 
                          (d.lugar_destino || '').toLowerCase().includes(val) ||
                          (d.nombre || '').toLowerCase().includes(val) ||
                          (d.nombre_destino || '').toLowerCase().includes(val)
                        );
                        if (filtrados.length > 0) {
                          const primero = filtrados[0];
                          handleSetDestino(String(primero.id || primero.id_destino), primero.lugar_destino || primero.nombre || primero.nombre_destino || '');
                        }
                        setDestinoAbierto(false);
                      }
                    }}
                    onBlur={() => {
                      setTimeout(() => {
                        setDestinoAbierto(false);
                        if (destinoTexto && !destino) {
                          const val = destinoTexto.trim().toLowerCase();
                          const found = destinos.find(d => 
                            (d.lugar_destino || '').toLowerCase().includes(val) ||
                            (d.nombre || '').toLowerCase().includes(val) ||
                            (d.nombre_destino || '').toLowerCase().includes(val)
                          );
                          if (found) {
                            handleSetDestino(String(found.id || found.id_destino), found.lugar_destino || found.nombre || found.nombre_destino || '');
                          }
                        }
                      }, 250);
                    }}
                    placeholder="Escriba para buscar destino..." />
                  <button onClick={async () => {
                    try {
                      const res = await GuiaService.getDestinosCombo();
                      setDestinos(normalizeComboData(res?.data || [], 'id_destino', 'lugar_destino'));
                      toast.success('Destinos actualizados');
                    } catch (e) {
                      toast.error('Error al actualizar destinos');
                    }
                  }} className="h-8 w-8 flex items-center justify-center bg-slate-100 hover:bg-slate-200 text-slate-500 rounded-md text-xs" title="Refrescar destinos">
                    <i className="fas fa-sync-alt"></i>
                  </button>
                </div>
                {destinoAbierto && (
                  <div style={{ position: 'absolute', top: '100%', left: 0, right: '42px', zIndex: 50, background: 'white', border: '1px solid #e2e8f0', borderRadius: '8px', maxHeight: '200px', overflowY: 'auto', boxShadow: '0 4px 16px rgba(0,0,0,0.1)' }}>
                    {destinos.filter(d => {
                      const val = destinoTexto.toLowerCase();
                      return (d.lugar_destino || '').toLowerCase().includes(val) ||
                        (d.nombre || '').toLowerCase().includes(val) ||
                        (d.nombre_destino || '').toLowerCase().includes(val);
                    }).map(d => (
                      <div key={d.id || d.id_destino}
                        onMouseDown={() => {
                          const nombre = d.lugar_destino || d.nombre || d.nombre_destino || '';
                          handleSetDestino(String(d.id || d.id_destino), nombre);
                          setDestinoAbierto(false);
                        }}
                        style={{ padding: '8px 12px', cursor: 'pointer', fontSize: '12px', borderBottom: '1px solid #f1f5f9', transition: 'background 0.1s' }}
                        onMouseEnter={(e) => e.currentTarget.style.background = '#f1f5f9'}
                        onMouseLeave={(e) => e.currentTarget.style.background = 'transparent'}>
                        <div className="font-semibold text-slate-700">{d.lugar_destino || d.nombre}</div>
                        {d.nombre_destino && d.nombre_destino !== (d.lugar_destino || d.nombre) && (
                          <div className="text-[11px] text-slate-500 flex items-center gap-1 mt-0.5">
                            <i className="fas fa-map-marker-alt text-[10px] text-slate-400"></i> {d.nombre_destino}
                          </div>
                        )}
                        {d.nombre_compania_asociada && (
                          <div className="text-[10px] text-indigo-600 flex items-center gap-1 font-medium mt-0.5">
                            <i className="fas fa-building text-[9px]"></i> {d.nombre_compania_asociada}
                          </div>
                        )}
                      </div>
                    ))}
                    {destinos.filter(d => {
                      const val = destinoTexto.toLowerCase();
                      return (d.lugar_destino || '').toLowerCase().includes(val) ||
                        (d.nombre || '').toLowerCase().includes(val) ||
                        (d.nombre_destino || '').toLowerCase().includes(val);
                    }).length === 0 && (
                      <div style={{ padding: '10px 12px', fontSize: '11px', color: '#94a3b8', fontStyle: 'italic' }}>Sin resultados</div>
                    )}
                  </div>
                )}
              </div>
              {/* A quién se factura (bloqueado en edición: no cambia la facturación) */}
              <div>
                <label className={labelClass}>A quién se factura</label>
                <select className={inputClass} value={facturarA} onChange={(e) => setFacturarA(e.target.value)} disabled={isEditing}>
                  <option value="1">Remitente</option>
                  <option value="2">Destinatario</option>
                  <option value="3">Otros</option>
                </select>
              </div>
            </div>
            {/* Observación - dentro de Info Básica como en ExtJS (bloqueada en edición) */}
            <div style={{ marginTop: '10px' }}>
              <label className={labelClass}>Observación</label>
              <textarea
                className={inputClass} rows="2"
                placeholder="Observaciones de la guía (opcional)..."
                value={observacion}
                onChange={(e) => setObservacion(e.target.value)}
                disabled={isEditing}
                style={{ resize: 'vertical', minHeight: '36px', paddingTop: '6px' }}
              ></textarea>
            </div>
          </div>

          {/* Compañía (solo lectura en edición) */}
          <CompaniaPanel
            cliente={remitente}
            compania={compania}
            onSeleccionarCompania={handleSetCompania}
            error={fieldErrors.compania}
            destinos={destinos}
            onSeleccionarDestino={(id, txt) => handleSetDestino(id, txt)}
            readOnly={isEditing}
            resetSignal={formResetKey}
          />
        </div>

        {/* ═══════════════════════════════════════════════════
            FILA 2: Remitente (33%) + Destinatario (33%) + Otros (33%)
            ExtJS: layout column 0.33/0.33/0.33
        ═══════════════════════════════════════════════════ */}
        <div style={{ display: 'grid', gridTemplateColumns: '1fr 1fr 1fr', gap: '12px' }}>
          <RemitenteDestinatarioForm
            tipo="Remitente"
            cliente={remitente}
            onChange={handleSetRemitente}
            onConvenioFound={handleConvenioFound}
            onDestinatarioAutoFill={handleDestinatarioAutoFill}
            autoCompletarDestinatario={autoCompletarDestinatario}
            error={fieldErrors.remitente}
            resetSignal={formResetKey}
          />
          <RemitenteDestinatarioForm
            tipo="Destinatario"
            cliente={destinatario}
            onChange={handleSetDestinatario}
            remitenteId={remitente?.id_cliente}
            error={fieldErrors.destinatario}
            resetSignal={formResetKey}
          />

          {/* ── OTROS (tercera persona) — bloqueado en edición ── */}
          <fieldset disabled={isEditing} style={{ border: 'none', margin: 0, padding: 0, minWidth: 0 }}>
          <div className={cardClass} style={{ padding: '16px', opacity: facturarA !== '3' ? 0.5 : 1 }}>
            <h3 style={sectionTitle}>
              <div style={{ ...sectionIcon, background: 'linear-gradient(135deg, #fef3c7, #fde68a)' }}>
                <i className="fas fa-user-friends" style={{ color: '#d97706', fontSize: '11px' }}></i>
              </div>
              Otros
              {isEditing && <span style={{ fontSize: '9px', fontWeight: 700, color: '#94a3b8', background: '#f1f5f9', padding: '2px 8px', borderRadius: '10px' }}>SOLO LECTURA</span>}
            </h3>

            {/* Identidad + Botones */}
            <div style={{ display: 'flex', gap: '4px', marginBottom: '10px' }}>
              <input type="text" className={inputClass} placeholder="Cédula, RUC o pasaporte"
                value={otrosIdentidad} onChange={(e) => setOtrosIdentidad(sanitizarIdentificacion(e.target.value))}
                maxLength={20}
                disabled={facturarA !== '3'}
                style={{ flex: 1 }} />
              <button onClick={handleBuscarOtros} disabled={otrosLoading || facturarA !== '3'}
                className="h-8 px-2 bg-indigo-500 hover:bg-indigo-600 text-white rounded-md text-xs font-bold shadow-sm disabled:opacity-50"
                title="Buscar cliente">
                <i className={`fas ${otrosLoading ? 'fa-spinner fa-spin' : 'fa-search'}`}></i>
              </button>
              <button onClick={() => {
                setOtrosShowCreate(true);
                if (otrosIdentidad) {
                  setOtrosNewCliente(prev => ({
                    ...prev,
                    identificacion_cliente: otrosIdentidad,
                    tipo_identificacion_cliente: inferirTipoIdentificacionCliente(otrosIdentidad)
                  }));
                }
              }}
                disabled={facturarA !== '3'}
                className="h-8 px-2 bg-amber-500 hover:bg-amber-600 text-white rounded-md text-xs font-bold shadow-sm disabled:opacity-50"
                title="Nuevo cliente">
                <i className="fas fa-user-plus"></i>
              </button>
            </div>

            {otrosShowCreate ? (
              <div style={{ padding: '10px', background: '#f8fafc', borderRadius: '8px', marginBottom: '10px' }}>
                <h4 style={{ fontSize: '12px', fontWeight: 700, marginBottom: '8px', color: '#334155' }}>
                  <i className="fas fa-user-plus"></i> Crear Otros
                </h4>
                <div style={{ display: 'grid', gridTemplateColumns: '1fr 1fr', gap: '6px' }}>
                  <div>
                    <label className={labelClass}>Identificación *</label>
                    <input className={inputClass} value={otrosNewCliente.identificacion_cliente}
                      maxLength={maxLengthIdentificacion(otrosNewCliente.tipo_identificacion_cliente)}
                      onChange={(e) => setOtrosNewCliente({ ...otrosNewCliente, identificacion_cliente: sanitizarIdentificacion(e.target.value, otrosNewCliente.tipo_identificacion_cliente) })} />
                  </div>
                  <div>
                    <label className={labelClass}>Tipo ID</label>
                    <select className={inputClass} value={otrosNewCliente.tipo_identificacion_cliente}
                      onChange={(e) => {
                        const tipo = e.target.value;
                        setOtrosNewCliente(prev => ({
                          ...prev,
                          tipo_identificacion_cliente: tipo,
                          identificacion_cliente: sanitizarIdentificacion(prev.identificacion_cliente, tipo)
                            .slice(0, maxLengthIdentificacion(tipo))
                        }));
                      }}>
                      <option value="C">Cédula</option>
                      <option value="R">RUC</option>
                      <option value="P">Pasaporte</option>
                    </select>
                  </div>
                  <div style={{ gridColumn: 'span 2' }}>
                    <label className={labelClass}>Nombre / Razón Social *</label>
                    <input className={inputClass} value={otrosNewCliente.nombre_cliente}
                      onChange={(e) => setOtrosNewCliente({ ...otrosNewCliente, nombre_cliente: e.target.value.toUpperCase() })} />
                  </div>
                  <div>
                    <label className={labelClass}>Dirección</label>
                    <input className={inputClass} value={otrosNewCliente.direccion_cliente}
                      onChange={(e) => setOtrosNewCliente({ ...otrosNewCliente, direccion_cliente: e.target.value.toUpperCase() })} />
                  </div>
                  <div>
                    <label className={labelClass}>Teléfono</label>
                    <input className={inputClass} inputMode="numeric" maxLength={10} value={otrosNewCliente.telefono_cliente}
                      onChange={(e) => setOtrosNewCliente({ ...otrosNewCliente, telefono_cliente: e.target.value.replace(/\D/g, '').slice(0, 10) })} />
                  </div>
                  <div style={{ gridColumn: 'span 2' }}>
                    <label className={labelClass}>Email</label>
                    <input className={inputClass} type="email" value={otrosNewCliente.email_cliente}
                      onChange={(e) => setOtrosNewCliente({ ...otrosNewCliente, email_cliente: e.target.value })} />
                  </div>
                </div>
                <div style={{ display: 'flex', gap: '8px', justifyContent: 'flex-end', marginTop: '10px' }}>
                  <button onClick={() => setOtrosShowCreate(false)}
                    className="px-3 py-1.5 border border-slate-200 text-slate-600 rounded-md hover:bg-slate-50 text-xs font-bold">
                    Cancelar
                  </button>
                  <button onClick={handleNuevoClienteOtros} disabled={otrosLoading}
                    className="px-3 py-1.5 bg-emerald-600 hover:bg-emerald-700 text-white rounded-md text-xs font-bold shadow-sm disabled:opacity-70">
                    {otrosLoading ? <><i className="fas fa-spinner fa-spin"></i> Guardando...</> : <><i className="fas fa-save"></i> Guardar</>}
                  </button>
                </div>
              </div>
            ) : (
              <>
                <div style={{ display: 'grid', gridTemplateColumns: '1fr 1fr', gap: '8px', marginBottom: '8px' }}>
                  <div style={{ gridColumn: 'span 2' }}>
                    <label className={labelClass}>Razón Social</label>
                    <input type="text" className={inputRO} readOnly value={otrosNombre} />
                  </div>
                  <div>
                    <label className={labelClass}>Teléfono</label>
                    <input type="text" className={inputRO} inputMode="numeric" maxLength={10} readOnly value={otrosTelefono} />
                  </div>
                  <div>
                    <label className={labelClass}>Correo</label>
                    <input type="text" className={inputRO} readOnly value={otrosCorreo} />
                  </div>
                  <div style={{ gridColumn: 'span 2' }}>
                    <label className={labelClass}>Dirección</label>
                    <input type="text" className={inputRO} readOnly value={otrosDireccion} />
                  </div>
                </div>

                <button onClick={handleLimpiarOtros}
                  className="w-full h-7 bg-slate-100 hover:bg-slate-200 text-slate-600 rounded-md text-[10px] font-bold">
                  <i className="fas fa-eraser mr-1"></i> Limpiar
                </button>
              </>
            )}
          </div>
          </fieldset>
        </div>

        {/* ═══════════════════════════════════════════════════
            FILA 3: Encomienda (50%) + Forma de Pago (50%)
            ExtJS: layout column 50/50
        ═══════════════════════════════════════════════════ */}
        <div style={{ display: 'grid', gridTemplateColumns: '1fr 1fr', gap: '12px', alignItems: 'start' }}>

          {/* ── Encomienda: Detalle + Valor Declarado + Número Manual ── */}
          <div className={cardClass} style={{ padding: '16px' }}>
            <h3 style={sectionTitle}>
              <div style={{ ...sectionIcon, background: 'linear-gradient(135deg, #fef3c7, #fde68a)' }}>
                <i className="fas fa-box-open" style={{ color: '#d97706', fontSize: '11px' }}></i>
              </div>
              ENCOMIENDA
              {detalles.length > 0 && <span style={{ fontSize: '10px', fontWeight: 600, color: '#94a3b8', background: '#f1f5f9', padding: '2px 8px', borderRadius: '10px' }}>{detalles.length} bulto{detalles.length !== 1 ? 's' : ''}</span>}
            </h3>

            {/* DETALLES + TOTAL header (como ExtJS) */}
            <div style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'center', marginBottom: '10px', padding: '6px 10px', background: '#f8fafc', borderRadius: '6px', border: '1px solid #e2e8f0' }}>
              <span style={{ fontWeight: 700, fontSize: '16px', color: '#1e293b', letterSpacing: '0.05em' }}>DETALLES</span>
              <div style={{ display: 'flex', alignItems: 'center', gap: '10px' }}>
                <span style={{ fontWeight: 600, fontSize: '11px', color: '#6366f1' }}>TOTAL:</span>
                <span style={{ fontWeight: 800, fontSize: '18px', color: '#6366f1' }}>
                  ${detalles.reduce((s, d) => s + (d.total || 0), 0).toFixed(2)}
                </span>
              </div>
            </div>
            {/* Tipo de Envío - dentro de ENCOMIENDA como en ExtJS (bloqueado en edición) */}
            <div style={{ marginBottom: '10px' }}>
              <label className={labelClass}>Tipo de Envío *</label>
              <select className={fieldErrors.tipoEnvio ? `${inputClass} border-2 border-red-400` : inputClass} value={tipoEnvio} disabled={isEditing} onChange={(e) => {
                const val = e.target.value;
                handleSetTipoEnvio(val);
                const obj = tiposEnvio.find(t => String(t.id || t.value) === val);
                setSelectedTipoEnvioObj(obj || null);
              }}>
                <option value="">Seleccione tipo...</option>
                {tiposEnvio.map(t => (
                  <option key={t.id || t.value || t.id_tipo_envio} value={t.id || t.value || t.id_tipo_envio}>
                    {t.nombre || t.label || t.text}
                  </option>
                ))}
              </select>
            </div>
            <DetalleCargaGrid
              detalles={detalles}
              onChange={handleSetDetalles}
              convenio={convenio}
              costoEnvioPorDefecto={selectedTipoEnvioObj?.costo_envio}
              tiposEnvio={tiposEnvio}
              tipoEnvioId={tipoEnvio}
              error={fieldErrors.detalles}
              cobrarIvaGuia={cobrarIvaGuia}
              isEditing={isEditing}
              resetSignal={formResetKey}
            />

            {/* ── Número Manual (bloqueado en edición) ── */}
            <fieldset disabled={isEditing} style={{ border: 'none', margin: 0, padding: 0, minWidth: 0 }}>
            <div style={{ marginTop: '12px', display: 'flex', alignItems: 'center', gap: '8px', padding: '8px', background: '#f8fafc', borderRadius: '8px', border: '1px solid #e2e8f0' }}>
              <label style={{ display: 'flex', alignItems: 'center', gap: '6px', cursor: 'pointer', fontSize: '11px', color: '#475569', fontWeight: 600 }}>
                <input type="checkbox" checked={numeroManual} onChange={(e) => setNumeroManual(e.target.checked)}
                  className="w-4 h-4 rounded border-slate-300 text-indigo-600 focus:ring-indigo-500" />
                Número Manual
              </label>
              {numeroManual && (
                <input type="text" className={inputClass} style={{ width: '120px' }}
                  value={numeroManualGuia} onChange={(e) => setNumeroManualGuia(e.target.value)}
                  placeholder="# Guía" />
              )}
            </div>
            </fieldset>

            {/* ── Valor Declarado (bloqueado en edición) ── */}
            <fieldset disabled={isEditing} style={{ border: 'none', margin: 0, padding: 0, minWidth: 0 }}>
            <div style={{ marginTop: '10px', padding: '10px 12px', background: '#f8fafc', borderRadius: '8px', border: '1px solid #e2e8f0' }}>
              <label style={{ fontSize: '10px', fontWeight: 700, color: '#475569', textTransform: 'uppercase', letterSpacing: '0.05em', marginBottom: '8px', display: 'block' }}>
                Valor Declarado
              </label>
              <div style={{ display: 'flex', gap: '12px', alignItems: 'center' }}>
                <label style={{ display: 'flex', alignItems: 'center', gap: '4px', cursor: 'pointer', padding: '4px 10px', borderRadius: '6px', border: `1.5px solid ${!valorDeclaradoActivo ? '#6366f1' : '#e2e8f0'}`, background: !valorDeclaradoActivo ? '#eef2ff' : 'transparent', fontSize: '11px', fontWeight: 600, color: !valorDeclaradoActivo ? '#4f46e5' : '#64748b' }}>
                  <input type="radio" name="valorDeclarado" checked={!valorDeclaradoActivo}
                    onChange={() => setValorDeclaradoActivo(false)} />
                  Sin valor
                </label>
                <label style={{ display: 'flex', alignItems: 'center', gap: '4px', cursor: 'pointer', padding: '4px 10px', borderRadius: '6px', border: `1.5px solid ${valorDeclaradoActivo ? '#f59e0b' : '#e2e8f0'}`, background: valorDeclaradoActivo ? '#fef3c7' : 'transparent', fontSize: '11px', fontWeight: 600, color: valorDeclaradoActivo ? '#d97706' : '#64748b' }}>
                  <input type="radio" name="valorDeclarado" checked={valorDeclaradoActivo}
                    onChange={() => setValorDeclaradoActivo(true)} />
                  Con valor
                </label>
                {valorDeclaradoActivo && (
                  <>
                    <div style={{ display: 'flex', alignItems: 'center', gap: '4px' }}>
                      <input type="text" inputMode="decimal" className={inputClass} style={{ width: '70px' }}
                        value={valorDeclaradoPorcentaje}
                        onChange={(e) => setValorDeclaradoPorcentaje(sanitizeNum(e.target.value))}
                        placeholder="%" />
                      <span style={{ fontSize: '10px', fontWeight: 600, color: '#64748b' }}>%</span>
                    </div>
                    <div style={{ display: 'flex', alignItems: 'center', gap: '4px' }}>
                      <input type="text" inputMode="decimal" className={inputClass} style={{ width: '100px' }}
                        value={valorDeclaradoValor}
                        onChange={(e) => setValorDeclaradoValor(sanitizeNum(e.target.value))}
                        placeholder="$ 0.00" />
                      <span style={{ fontSize: '10px', fontWeight: 600, color: '#64748b' }}>$</span>
                    </div>
                  </>
                )}
              </div>
            </div>
            </fieldset>
          </div>

          {/* ── Columna Derecha: Descuento + Forma de Pago ── */}
          <div style={{ display: 'flex', flexDirection: 'column', gap: '12px' }}>
            {/* Descuento (bloqueado en edición) */}
            <fieldset disabled={isEditing} style={{ border: 'none', margin: 0, padding: 0, minWidth: 0 }}>
            <div className={cardClass} style={{ padding: '16px' }}>
              <h3 style={sectionTitle}>
                <div style={{ ...sectionIcon, background: 'linear-gradient(135deg, #fce7f3, #fbcfe8)' }}>
                  <i className="fas fa-percentage" style={{ color: '#db2777', fontSize: '11px' }}></i>
                </div>
                Descuento
              </h3>
              <div style={{ display: 'flex', gap: '16px', fontSize: '11px', color: '#475569' }}>
                <label style={{ display: 'flex', alignItems: 'center', gap: '4px', cursor: 'pointer', padding: '8px 12px', borderRadius: '8px', border: `2px solid ${descuentoTipo === '0' ? '#6366f1' : '#e2e8f0'}`, background: descuentoTipo === '0' ? '#eef2ff' : 'white' }}>
                  <input type="radio" name="descuento" value="0" checked={descuentoTipo === '0'}
                    onChange={(e) => setDescuentoTipo(e.target.value)} />
                  Tarifa Normal
                </label>
                <label style={{ display: 'flex', alignItems: 'center', gap: '4px', cursor: 'pointer', padding: '8px 12px', borderRadius: '8px', border: `2px solid ${descuentoTipo === '1' ? '#f59e0b' : '#e2e8f0'}`, background: descuentoTipo === '1' ? '#fef3c7' : 'white', opacity: convenio || parseInt(configTipoTarifa) !== 0 ? 1 : 0.6 }}>
                  <input type="radio" name="descuento" value="1" checked={descuentoTipo === '1'}
                    onChange={(e) => setDescuentoTipo(e.target.value)} disabled={!convenio && parseInt(configTipoTarifa) === 0} />
                  Tarifa 50%
                </label>
                <label style={{ display: 'flex', alignItems: 'center', gap: '4px', cursor: 'pointer', padding: '8px 12px', borderRadius: '8px', border: `2px solid ${descuentoTipo === '2' ? '#10b981' : '#e2e8f0'}`, background: descuentoTipo === '2' ? '#d1fae5' : 'white', opacity: convenio || parseInt(configTipoTarifa) !== 0 ? 1 : 0.6 }}>
                  <input type="radio" name="descuento" value="2" checked={descuentoTipo === '2'}
                    onChange={(e) => setDescuentoTipo(e.target.value)} disabled={!convenio && parseInt(configTipoTarifa) === 0} />
                  Cortesía 100%
                </label>
              </div>
            </div>
            </fieldset>

            {/* ── Forma de Pago (solo lectura en edición) ── */}
            {!isEditing ? (
              <FormaPagoPanel
                detalles={detalles}
                convenio={convenio}
                onPagosChange={setPagos}
                pagadoPor={pagadoPor}
                onPagadoPorChange={setPagadoPor}
                defaultFormaPagoId={defaultFormaPagoId}
                configTipoTarifa={configTipoTarifa}
                totalAPagar={totalesGuia.totalGeneral}
                resetSignal={formResetKey}
              />
            ) : (
              <FormaPagoPanel
                detalles={detalles}
                convenio={convenio}
                onPagosChange={setPagos}
                pagadoPor={pagadoPor}
                onPagadoPorChange={setPagadoPor}
                defaultFormaPagoId={defaultFormaPagoId}
                configTipoTarifa={configTipoTarifa}
                totalAPagar={totalesGuia.totalGeneral}
                initialPagos={comprobantesIni}
                isEditing={true}
                readOnly={true}
                resetSignal={formResetKey}
              />
            )}
          </div>
        </div>

        {/* Hidden fields para compatibilidad con ExtJS */}
        <input type="hidden" name="total" value={detalles.reduce((s, d) => s + (d.total || 0), 0)} />
        <input type="hidden" name="tipodescuento" value={descuentoTipo} />

      </div>

      {/* ═══════════════════════════════════════════════════
          FILA 5: Totales + Botones Guardar / Cancelar (sticky)
      ═══════════════════════════════════════════════════ */}
      <div style={{ position: 'sticky', bottom: 0, background: 'white', borderTop: '2px solid #e2e8f0', boxShadow: '0 -6px 20px rgba(0,0,0,0.08)', zIndex: 40, flexShrink: 0 }}>

        <div style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'stretch', padding: '10px 28px' }}>

          {/* ── Contenedor Izquierdo: Totales ──────────────── */}
          <div style={{ display: 'flex', alignItems: 'center', gap: '20px' }}>

            {/* Cantidad de items */}
            <div style={{ display: 'flex', flexDirection: 'column', alignItems: 'center', padding: '4px 12px', background: '#f1f5f9', borderRadius: '8px', minWidth: '60px' }}>
              <span style={{ fontSize: '9px', fontWeight: 700, color: '#64748b', textTransform: 'uppercase', letterSpacing: '0.08em' }}>Cantidad</span>
              <span style={{ fontSize: '16px', fontWeight: 800, color: '#334155' }}>{detalles.length}</span>
            </div>

            <div style={{ width: '1px', height: '32px', background: '#cbd5e1' }}></div>

            {/* Precio Unitario (promedio) */}
            <div style={{ display: 'flex', flexDirection: 'column', padding: '4px 8px' }}>
              <span style={{ fontSize: '9px', fontWeight: 700, color: '#64748b', textTransform: 'uppercase', letterSpacing: '0.08em' }}>P. Unit.</span>
              <span style={{ fontFamily: 'monospace', fontSize: '14px', fontWeight: 700, color: '#475569' }}>
                ${(() => {
                  const totalC = detalles.reduce((s, d) => s + (d.cantidad || 1), 0);
                  const totalP = detalles.reduce((s, d) => s + ((d.precioUnitario || 0) * (d.cantidad || 1)), 0);
                  return totalC > 0 ? (totalP / totalC).toFixed(2) : '0.00';
                })()}
              </span>
            </div>

            <div style={{ width: '1px', height: '32px', background: '#cbd5e1' }}></div>

            {/* Subtotal */}
            <div style={{ display: 'flex', flexDirection: 'column', padding: '4px 8px' }}>
              <span style={{ fontSize: '9px', fontWeight: 700, color: '#64748b', textTransform: 'uppercase', letterSpacing: '0.08em' }}>Subtotal</span>
              <span style={{ fontFamily: 'monospace', fontSize: '14px', fontWeight: 700, color: '#475569' }}>
                ${detalles.reduce((s, d) => s + (d.subtotal || 0), 0).toFixed(2)}
              </span>
            </div>

            {/* Descuento */}
            <div style={{ display: 'flex', flexDirection: 'column', padding: '4px 8px' }}>
              <span style={{ fontSize: '9px', fontWeight: 700, color: '#64748b', textTransform: 'uppercase', letterSpacing: '0.08em' }}>Desc.</span>
              <span style={{ fontFamily: 'monospace', fontSize: '14px', fontWeight: 700, color: '#16a34a' }}>
                ${(() => {
                  const base = detalles.reduce((s, d) => s + (d.subtotal || 0), 0);
                  if (descuentoTipo === '2') return base.toFixed(2);
                  if (descuentoTipo === '1') return (base * 0.50).toFixed(2);
                  return detalles.reduce((s, d) => s + (d.descuento || 0), 0).toFixed(2);
                })()}
              </span>
            </div>

            {/* IVA */}
            <div style={{ display: 'flex', flexDirection: 'column', padding: '4px 8px' }}>
              <span style={{ fontSize: '9px', fontWeight: 700, color: '#64748b', textTransform: 'uppercase', letterSpacing: '0.08em' }}>IVA</span>
              <span style={{ fontFamily: 'monospace', fontSize: '14px', fontWeight: 700, color: '#475569' }}>
                ${(() => {
                  if (!cobrarIvaGuia) return '0.00';
                  return detalles.reduce((s, d) => s + (d.iva || 0), 0).toFixed(2);
                })()}
              </span>
            </div>

            {/* Tarifa */}
            <div style={{ display: 'flex', flexDirection: 'column', padding: '4px 8px' }}>
              <span style={{ fontSize: '9px', fontWeight: 700, color: '#64748b', textTransform: 'uppercase', letterSpacing: '0.08em' }}>Tarifa</span>
              <span style={{ fontFamily: 'monospace', fontSize: '14px', fontWeight: 700, color: '#475569' }}>
                ${detalles.reduce((s, d) => s + (d.tarifa || 0), 0).toFixed(2)}
              </span>
            </div>

            <div style={{ width: '1px', height: '32px', background: '#cbd5e1' }}></div>

            {/* Total a Pagar */}
            <div style={{ display: 'flex', flexDirection: 'column', padding: '4px 12px', background: '#f0fdf4', borderRadius: '8px', minWidth: '100px' }}>
              <span style={{ fontSize: '9px', fontWeight: 700, color: '#059669', textTransform: 'uppercase', letterSpacing: '0.08em' }}>Total a Pagar</span>
              <span style={{ fontFamily: 'monospace', fontSize: '20px', fontWeight: 900, color: '#059669' }}>
                ${totalesGuia.totalGeneral.toFixed(2)}
              </span>
            </div>

          </div>

          {/* ── Contenedor Derecho: Estado cobro + Botones ── */}
          <div style={{ display: 'flex', alignItems: 'center', gap: '16px' }}>

            {/* Estado de cobro */}
            {(() => {
              const totalG = totalesGuia.totalGeneral;
              const totalPagado = pagos.reduce((s, p) => s + (parseFloat(p.monto) || 0), 0);
              const cobrado = Math.abs(totalPagado - totalG) < 0.01 && totalG > 0;
              return (
                <div style={{ display: 'flex', alignItems: 'center', gap: '6px', background: cobrado ? '#f0fdf4' : '#fffbeb', padding: '6px 12px', borderRadius: '8px' }}>
                  <i className={`fas ${cobrado ? 'fa-check-circle' : 'fa-hourglass-half'}`}
                    style={{ color: cobrado ? '#059669' : '#f59e0b', fontSize: '14px' }}></i>
                  <span style={{ fontSize: '13px', fontWeight: 800, color: cobrado ? '#059669' : '#d97706' }}>
                    {cobrado ? 'Cobrado' : 'No cobrado'}
                  </span>
                </div>
              );
            })()}

            {/* Botones */}
            <button onClick={handleCancelar}
              style={{ background: 'linear-gradient(135deg, #ef4444, #dc2626)', borderRadius: '10px', width: '140px', height: '40px', fontSize: '13px', fontWeight: 700, color: 'white', border: 'none', cursor: 'pointer', boxShadow: '0 4px 14px rgba(239,68,68,0.3)', letterSpacing: '0.02em', display: 'flex', alignItems: 'center', justifyContent: 'center', gap: '6px', transition: 'all 0.15s' }}>
              <i className="fas fa-window-close"></i>Cancelar
            </button>
            <button onClick={handleGuardar} disabled={saving}
              style={{ background: 'linear-gradient(135deg, #059669, #047857)', borderRadius: '10px', width: '140px', height: '40px', fontSize: '13px', fontWeight: 700, color: 'white', border: 'none', cursor: saving ? 'wait' : 'pointer', boxShadow: '0 4px 14px rgba(5,150,105,0.35)', letterSpacing: '0.02em', display: 'flex', alignItems: 'center', justifyContent: 'center', gap: '6px', transition: 'all 0.15s' }}>
              {saving ? <><i className="fas fa-spinner fa-spin"></i>Procesando...</> : <><i className="fas fa-save"></i>Guardar</>}
            </button>
          </div>

        </div>

      </div>

      {/* ── Modal PDF de impresión ──────────────────────── */}
      <PdfViewerModal
        open={pdfModalOpen}
        onClose={() => { setPdfModalOpen(false); setPdfUrl(null); }}
        url={pdfUrl}
        title={pdfTitle}
        showPrintButton={true}
      />

      {/* ── Modal Apertura de Caja ────────────────────────── */}
      <Modal isOpen={showCajaModal} onClose={handleCerrarModalCaja} title="Apertura de Caja" width="max-w-2xl">
        <AperturaCajaForm
          onSubmit={handleCrearCaja}
          onCancel={handleCerrarModalCaja}
        />
      </Modal>
      {/* Modal Selección Múltiple Compañías */}
      <Modal isOpen={showMultiCompaniaModal} onClose={() => setShowMultiCompaniaModal(false)} title="Seleccionar Compañía" width="max-w-md">
        <div className="p-4">
          <p className="text-sm text-slate-600 mb-4">El destino seleccionado tiene múltiples compañías asociadas. Por favor seleccione una:</p>
          <div className="flex flex-col gap-2 max-h-[50vh] overflow-y-auto">
            {multiCompaniaOptions.map((opt, idx) => (
              <div key={idx}
                onClick={() => {
                  if (opt.idfk_compania_asociada_destino) {
                    setCompania({
                      id: opt.idfk_compania_asociada_destino,
                      id_compania_asociada: opt.idfk_compania_asociada_destino,
                      nombre: opt.nombre_compania_asociada || '',
                      ruc: opt.ruc_compania_asociada || opt.ruc_compania || opt.ruc || '',
                      telefono: opt.numero_contacto || '',
                      correo: ''
                    });
                  } else {
                    setCompania(null);
                  }
                  setShowMultiCompaniaModal(false);
                }}
                className="p-3 border border-slate-200 rounded-lg hover:bg-indigo-50 hover:border-indigo-200 cursor-pointer transition-colors flex justify-between items-center group"
              >
                <div>
                  <div className="text-sm font-bold text-slate-800 group-hover:text-indigo-700">
                    <i className="fas fa-building text-slate-400 mr-2 group-hover:text-indigo-500"></i>
                    {opt.nombre_compania_asociada || 'Sin compañía'}
                  </div>
                  {opt.ruc_compania_asociada && (
                    <div className="text-[10px] text-slate-500 mt-1">RUC: {opt.ruc_compania_asociada}</div>
                  )}
                </div>
                <i className="fas fa-chevron-right text-slate-300 group-hover:text-indigo-400"></i>
              </div>
            ))}
          </div>
        </div>
      </Modal>
    </div>
  );
};