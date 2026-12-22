import { useState, useEffect } from 'react';
import { api } from '../../config/axios';
import { CONFIG } from '../../config/env';
import { BoleteriaFilterPanel } from './components/BoleteriaFilterPanel';
import { BoleteriaGrid } from './components/BoleteriaGrid';
import { CambiarFechaViajeModal } from './components/CambiarFechaViajeModal';
import { BoleteriaService } from '../../services/boleteria.service';
import toast from 'react-hot-toast';
import Swal from 'sweetalert2';
import { PdfViewerModal } from '../../components/PdfViewerModal';
import { buildPdfUrl } from '../../utils/pdfUrlUtils';
import { obtenerXmlBoleto, descargarXml } from '../../utils/xmlUtils';
import { validarCorreo, describirCorreo } from '../../utils/emailValidation';
import { tieneSolicitudAnulacionPendiente } from '../../utils/anulacionUtils';
import { validarCorreo as validarCorreoApi, getEstadoCorreo } from '../../services/sistema.service';
import { useAuth } from '../../context/AuthContext';
import { AlcancePropiosAviso } from '../../components/common/AlcancePropiosAviso';

export const BoleteriaPage = () => {
  const { alcanceSoloPropios } = useAuth();
  const verSoloPropios = alcanceSoloPropios('boletos');
  const [boletos, setBoletos] = useState([]);
  const [total, setTotal] = useState(0);
  const [loading, setLoading] = useState(false);

  // Estado de filtros y paginación
  const [filtros, setFiltros] = useState({});
  const [page, setPage] = useState(1);
  const limit = 20;

  // Modal cambio de fecha
  const [showCambiarFechaModal, setShowCambiarFechaModal] = useState(false);
  const [boletoParaCambioFecha, setBoletoParaCambioFecha] = useState(null);

  // Modal PDF
  const [pdfModalOpen, setPdfModalOpen] = useState(false);
  const [pdfUrl, setPdfUrl] = useState(null);

  // Estado para indicar el boleto que se está enviando al SRI
  const [reenviandoId, setReenviandoId] = useState(null);

  // Estado del servicio de correo: informa si el proveedor está rechazando
  // TODOS los envíos (p. ej. Amazon SES con la cuenta pausada).
  const [estadoCorreo, setEstadoCorreo] = useState(null);

  // Obtener usuario actual para permisos
  const currentUser = (() => {
    try {
      const userData = JSON.parse(sessionStorage.getItem('user_data') || '{}');
      return {
        id_usuario: userData.id_usuario || userData.id || userData.user_id,
        nombre_usuario: userData.nombre || userData.username || '',
      };
    } catch {
      return { id_usuario: null, nombre_usuario: '' };
    }
  })();

  const loadBoletos = async (currentFiltros, currentPage) => {
    setLoading(true);
    try {
      const params = {
        ...currentFiltros,
        limit,
        page: currentPage
      };

      const response = await BoleteriaService.getBoletos(params);

      setBoletos(response.data || []);
      setTotal(response.total || 0);
    } catch (error) {
      console.error('Error cargando boletería:', error);
      toast.error('Error al conectar con el servidor.');
    } finally {
      setLoading(false);
    }
  };

  useEffect(() => {
    loadBoletos(filtros, page);
  }, [filtros, page]);

  useEffect(() => {
    let activo = true;
    getEstadoCorreo().then((estado) => {
      if (activo) setEstadoCorreo(estado);
    });
    return () => { activo = false; };
  }, [page]);

  const handleSearch = (nuevosFiltros) => {
    setFiltros(nuevosFiltros);
    setPage(1);
  };

  const handleSriLote = async () => {
    const result = await Swal.fire({
      title: 'Enviar Lote al SRI',
      text: '¿Está seguro de enviar todos los comprobantes pendientes al SRI?',
      icon: 'question',
      showCancelButton: true,
      confirmButtonText: '<i class="fas fa-cloud-upload-alt"></i> Sí, enviar',
      cancelButtonText: 'Cancelar',
      confirmButtonColor: '#3498db',
      cancelButtonColor: '#95a5a6',
      reverseButtons: true
    });

    if (!result.isConfirmed) return;

    toast.promise(
      new Promise(resolve => setTimeout(resolve, 2000)),
      {
        loading: 'Enviando comprobantes al SRI...',
        success: 'Lote enviado correctamente',
        error: 'Error al enviar lote'
      }
    );
  };

  const openPdfViewer = (id_boleto, generador = 'boletoFactura') => {
    if (!id_boleto) return;
    const urlGenerador = buildPdfUrl(`/php/${generador}.php?id_boleto=${id_boleto}`);
    setPdfUrl(urlGenerador);
    setPdfModalOpen(true);
  };

  // Vista previa en hoja A4 (formato RIDE) para revisar el comprobante.
  const handleVisualizarPdf = (item) => openPdfViewer(item?.id_boleto, 'boletoFacturaA4');
  // La impresión sigue usando el ticket térmico de boletería (80 mm).
  const handleImprimir = (item) => openPdfViewer(item?.id_boleto, 'boletoFactura');

  const handleDescargarXml = async (item) => {
    if (!item?.id_boleto) return;
    const toastId = toast.loading('Generando XML del boleto...');
    try {
      const data = await obtenerXmlBoleto(item.id_boleto);
      const numero = [
        item.sucursal_emision_boleto || '001',
        item.punto_emision_boleto || '001',
        String(item.numero_boleto ?? '').padStart(9, '0')
      ].join('-');
      descargarXml(data.xml, `Boleto-${numero}.xml`);
      toast.success('XML descargado correctamente', { id: toastId });
    } catch (error) {
      console.error('[Descargar XML boleto] Error:', error);
      toast.error(error?.message || 'No se pudo descargar el XML del boleto', { id: toastId });
    }
  };

  const handleAnular = async (item) => {
    if (!item?.id_boleto) return;
    if (tieneSolicitudAnulacionPendiente(item)) {
      toast('Este boleto ya tiene una solicitud de anulación pendiente de aprobación.', { icon: 'ℹ️' });
      return;
    }
    if (Number(item.estado_boleto) === 3) {
      toast('Este boleto ya está anulado.', { icon: 'ℹ️' });
      return;
    }
    if (Number(item.despacho_realizado) === 1) {
      toast.error(
        'La salida del viaje de este boleto ya se realizó: el pasajero viajó y el asiento no se puede liberar. No se puede anular.',
        { duration: 6000 }
      );
      return;
    }

    const { value: motivo } = await Swal.fire({
      title: 'Solicitar anulación',
      html: `Boleto <b>#${item.id_boleto}</b> - ${item.nombres_boleto || ''}<br/><span style="font-size:12px;color:#64748b">La anulación será revisada y aprobada por un administrador.</span>`,
      input: 'textarea',
      inputPlaceholder: 'Ingrese el motivo de la anulación...',
      showCancelButton: true,
      confirmButtonText: 'Enviar solicitud',
      cancelButtonText: 'Cancelar',
      confirmButtonColor: '#d97706',
      inputValidator: (v) => !v?.trim() && 'Debe ingresar un motivo',
    });
    if (!motivo) return;

    try {
      const res = await BoleteriaService.anularBoleto(item.id_boleto, motivo);
      if (res.success) {
        toast.success(res.message || 'Solicitud enviada. Pendiente de aprobación.');
        loadBoletos(filtros, page);
      } else {
        toast.error(res.message || 'Error al solicitar la anulación');
      }
    } catch {
      toast.error('Error al conectar con el servidor');
    }
  };

  // Tasa FTTG de prueba: genera el QR del torniquete sin llamar a la API de FTTG.
  // Sirve para revisar el ticket antes de habilitar la tasa real por agencia.
  const handleProbarTasa = async (item) => {
    if (!item?.id_boleto) return;

    const { isConfirmed, isDenied } = await Swal.fire({
      title: 'Tasa de prueba (QR TTG)',
      html: `Boleto <b>#${item.id_boleto}</b> - ${item.nombres_boleto || ''}<br/>
        <span style="font-size:12px;color:#64748b">
          Genera un código de prueba para ver el QR del torniquete en el ticket.
          No se envía nada a FTTG ni se cobra tasa real.
        </span>`,
      icon: 'question',
      showDenyButton: true,
      showCancelButton: true,
      confirmButtonText: '<i class="fas fa-qrcode"></i> Generar y ver QR',
      denyButtonText: '<i class="fas fa-eraser"></i> Quitar prueba',
      cancelButtonText: 'Cancelar',
      confirmButtonColor: '#0891b2',
      denyButtonColor: '#64748b',
      cancelButtonColor: '#94a3b8',
      reverseButtons: true,
    });

    if (!isConfirmed && !isDenied) return;

    const accion = isConfirmed ? 'crear' : 'eliminar';
    const tId = toast.loading(accion === 'crear' ? 'Generando tasa de prueba...' : 'Quitando tasa de prueba...');
    try {
      const res = await BoleteriaService.gestionarTasaPrueba(item.id_boleto, accion);
      if (!res?.success) {
        toast.error(res?.message || 'No se pudo procesar la tasa de prueba', { id: tId });
        return;
      }
      toast.success(res.message || 'Listo', { id: tId });
      if (accion === 'crear') {
        // Evita reutilizar el PDF en caché con la marca de tiempo actual
        const url = `${CONFIG.PHP_URL}/boletoFactura.php?id_boleto=${item.id_boleto}&_t=${Date.now()}`;
        setPdfUrl(buildPdfUrl(url));
        setPdfModalOpen(true);
      }
    } catch (error) {
      const mensaje = error?.response?.data?.message || 'Error al conectar con el servidor';
      toast.error(mensaje, { id: tId });
    }
  };

  const handleCambiarFecha = (item) => {
    setBoletoParaCambioFecha(item);
    setShowCambiarFechaModal(true);
  };

  const handleCambioFechaExitoso = () => {
    loadBoletos(filtros, page);
  };

  const handleReenviarSri = async (item) => {
    if (!item?.id_boleto) return;
    setReenviandoId(item.id_boleto);
    console.log('[SRI Reenviar] === INICIO REENVÍO SRI ===', item);

    try {
      toast('Iniciando proceso de transmisión SRI...', { icon: 'ℹ️' });

      // 1. Preparar boleto (clave de acceso)
      console.log('[SRI Reenviar] Paso 1: Llamando a prepararBoletoSRI con id_boleto:', item.id_boleto);
      const prepRes = await BoleteriaService.prepararBoletoSRI(item.id_boleto);
      console.log('[SRI Reenviar] Respuesta prepararBoletoSRI:', prepRes);

      if (!prepRes?.success && !prepRes?.clave_acceso) {
        console.warn('[SRI Reenviar] Falló prepararBoletoSRI');
        toast.error(prepRes?.message || 'Error al preparar la clave de acceso SRI');
        return;
      }

      // 2. Generar XML (vía PHP negocioXmlBoleto.php)
      const phpUrl = CONFIG.PHP_URL;
      const xmlUrl = buildPdfUrl(`${phpUrl}/negocioXmlBoleto.php?id_boleto=${item.id_boleto}`);
      console.log('[SRI Reenviar] Paso 2: Solicitando XML a:', xmlUrl);
      const xmlRes = await fetch(xmlUrl);
      const xmlData = await xmlRes.json();
      console.log('[SRI Reenviar] Respuesta XML PHP:', xmlData);

      if (!xmlData.success || !xmlData.xml) {
        console.warn('[SRI Reenviar] Falló generación de XML:', xmlData);
        toast.error(xmlData.message || 'Error al generar el XML del comprobante');
        return;
      }

      // Obtener RUC de la empresa si el script PHP no lo incluyó en la respuesta
      let rucEmpresa = xmlData.ruc || '';
      if (!rucEmpresa) {
        try {
          const confRes = await api.get('/configuracion/configuracionSeleccion');
          if (confRes.data?.data?.[0]?.ruc_empresa) {
            rucEmpresa = confRes.data.data[0].ruc_empresa;
          }
        } catch (e) {
          console.warn('[SRI Reenviar] No se pudo obtener el RUC de la empresa:', e);
        }
      }

      // 3. Firmar y transmitir al SRI directamente al servicio de firma (CONFIG.API_FIRMA)
      const firmaUrl = CONFIG.API_FIRMA;
      console.log('[SRI Reenviar] Paso 3: Enviando a servicio de firma:', `${firmaUrl}/firmar-enviar`, { ruc: rucEmpresa, tieneXml: !!xmlData.xml, tieneClave: !!xmlData.p12_password });
      toast('Firmando y enviando comprobante al SRI...', { icon: '✍️' });

      if (!firmaUrl) {
        throw new Error('Servicio de firma no configurado en CONFIG.API_FIRMA');
      }

      const directRes = await fetch(`${firmaUrl}/firmar-enviar`, {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({
          xml: xmlData.xml,
          ruc: rucEmpresa,
          clave: xmlData.p12_password || ''
        })
      });
      const firmaData = await directRes.json();
      console.log('[SRI Reenviar] Respuesta servicio de firma:', firmaData);

      const msgsList = [];
      if (Array.isArray(firmaData.detalles?.mensajes)) msgsList.push(...firmaData.detalles.mensajes);
      if (Array.isArray(firmaData.infoRecepcion?.mensajes)) msgsList.push(...firmaData.infoRecepcion.mensajes);
      if (firmaData.autorizacion?.mensaje) {
        const aMsg = firmaData.autorizacion.mensaje;
        if (typeof aMsg === 'string') msgsList.push(aMsg);
        else if (Array.isArray(aMsg)) {
          aMsg.forEach(m => msgsList.push(typeof m === 'string' ? m : `${m.mensaje || ''}${m.informacionAdicional ? ' - ' + m.informacionAdicional : ''}`));
        }
      }
      const msgsText = msgsList.filter(Boolean).join(' | ') || firmaData.message || firmaData.mensaje || JSON.stringify(firmaData);

      let estadoSri = (firmaData.estado || (firmaData.success ? 'AUTORIZADO' : 'RECHAZADO')).toUpperCase();
      let mensajeSri = msgsText || firmaData.message || firmaData.mensaje || '';

      if (/Invalid password|PKCS#12 MAC could not be verified|serial\/tipo del certificado/i.test(msgsText)) {
        estadoSri = 'RECHAZADO';
        mensajeSri = 'La contraseña de la firma (.p12) no es correcta. Por favor configure bien la clave de la firma en la empresa.';
      } else if (/ERROR SECUENCIAL REGISTRADO|CLAVE ACCESO REGISTRADA|identificador.*(43|45)/i.test(msgsText)) {
        estadoSri = 'AUTORIZADO';
        mensajeSri = 'Comprobante autorizado por el SRI (Clave de acceso/secuencial ya registrado previamente)';
      } else if (estadoSri === 'DEVUELTA' || estadoSri === 'RECHAZADO') {
        mensajeSri = msgsText || `${estadoSri} por el SRI`;
      }

      // 4. Registrar estado de autorización en Backend
      console.log('[SRI Reenviar] Paso 4: Registrando estado en BD:', { id_boleto: item.id_boleto, estadoSri, mensajeSri });
      await BoleteriaService.autorizarBoleto(item.id_boleto, estadoSri, mensajeSri);

      if (estadoSri === 'AUTORIZADO' || estadoSri === 'AUTORIZADA') {
        toast.success('¡Boleto AUTORIZADO exitosamente por el SRI!');
      } else if (estadoSri === 'RECIBIDA') {
        toast('Comprobante RECIBIDO por el SRI (En proceso de autorización).', { icon: '⏳' });
      } else {
        toast.error(`SRI ${estadoSri}: ${mensajeSri || 'No se completó la autorización'}`);
      }

      loadBoletos(filtros, page);
    } catch (error) {
      console.error('[SRI Reenviar] ERROR CATCH GENERAL:', error);
      toast.error('Error al conectar con el servidor o servicio de firma SRI');
    } finally {
      setReenviandoId(null);
    }
  };

  const escaparHtml = (valor) => String(valor ?? '')
    .replace(/&/g, '&amp;')
    .replace(/</g, '&lt;')
    .replace(/>/g, '&gt;')
    .replace(/"/g, '&quot;')
    .replace(/'/g, '&#39;');

  const handleEnviarCorreo = async (item) => {
    if (!item?.id_boleto) return;

    const numero = [
      item.sucursal_emision_boleto || '001',
      item.punto_emision_boleto || '001',
      String(item.numero_boleto ?? '').padStart(9, '0')
    ].join('-');
    const correoBoleto = item.correo_boleto || '';
    const validacionInicial = validarCorreo(correoBoleto, { permitirVacio: true });
    const correoInicial = validacionInicial.valido
      ? correoBoleto
      : (validacionInicial.sugerencia || '');
    const avisoCorreo = validacionInicial.tieneCorreo && !validacionInicial.valido
      ? `<div style="margin:0 0 12px;padding:10px 12px;border:1px solid #fecaca;background:#fef2f2;border-radius:8px;color:#991b1b;font-size:12px;line-height:1.45;">
           <b><i class="fas fa-exclamation-triangle"></i> El correo guardado en el boleto no es válido.</b><br>
           ${escaparHtml(describirCorreo(validacionInicial))}<br>
           <span style="color:#b91c1c;">Corrige el correo para poder enviar el comprobante.</span>
         </div>`
      : (!validacionInicial.tieneCorreo
        ? `<div style="margin:0 0 12px;padding:10px 12px;border:1px solid #fde68a;background:#fffbeb;border-radius:8px;color:#92400e;font-size:12px;line-height:1.45;">
             <b><i class="fas fa-exclamation-triangle"></i> El boleto no tiene correo registrado.</b><br>
             Ingresa un correo válido para enviar el comprobante.
           </div>`
        : '');

    const { value: datos, isConfirmed } = await Swal.fire({
      title: 'Enviar comprobante por correo',
      html: `
        <div style="text-align:left;font-size:13px;line-height:1.5;">
          <p style="margin:0 0 12px;color:#475569;">
            Boleto <b>${escaparHtml(numero)}</b> — ${escaparHtml(item.nombres_boleto || '')}
          </p>
          ${avisoCorreo}
          <label style="display:block;font-weight:600;margin-bottom:4px;">Correo destinatario *</label>
          <input id="swal-correo" class="swal2-input" type="email" style="margin:0 0 10px;width:100%;"
                 placeholder="usuario@correo.com" value="${escaparHtml(correoInicial)}">
          <label style="display:block;font-weight:600;margin-bottom:4px;">Copia (opcional)</label>
          <input id="swal-copia" class="swal2-input" type="email" style="margin:0 0 10px;width:100%;"
                 placeholder="copia@correo.com">
          <label style="display:block;font-weight:600;margin-bottom:4px;">Mensaje (opcional)</label>
          <textarea id="swal-mensaje" class="swal2-textarea" style="margin:0;width:100%;height:70px;"
                    placeholder="Mensaje adicional para el pasajero"></textarea>
          <label style="display:flex;align-items:center;gap:8px;margin:10px 0 0;font-size:12px;color:#334155;">
            <input id="swal-guardar-correo" type="checkbox" ${!validacionInicial.tieneCorreo || !validacionInicial.valido ? 'checked' : ''}>
            Guardar este correo en el boleto y en el cliente
          </label>
          <p style="margin:12px 0 0;font-size:11.5px;color:#64748b;">
            Se adjuntarán el <b>PDF A4</b> (factura + boleto) y el <b>XML</b> del comprobante electrónico.
          </p>
        </div>`,
      focusConfirm: false,
      showCancelButton: true,
      showLoaderOnConfirm: true,
      confirmButtonText: '<i class="fas fa-paper-plane"></i> Enviar',
      cancelButtonText: 'Cancelar',
      confirmButtonColor: '#16a085',
      cancelButtonColor: '#95a5a6',
      reverseButtons: true,
      preConfirm: async () => {
        const correo = (document.getElementById('swal-correo')?.value || '').trim();
        const copia = (document.getElementById('swal-copia')?.value || '').trim();
        const mensaje = (document.getElementById('swal-mensaje')?.value || '').trim();
        const guardarCorreo = document.getElementById('swal-guardar-correo')?.checked === true;

        if (!correo) {
          Swal.showValidationMessage('Ingrese el correo del destinatario');
          return false;
        }

        const validacion = validarCorreo(correo);
        if (!validacion.valido) {
          Swal.showValidationMessage(describirCorreo(validacion));
          return false;
        }

        if (copia) {
          const validacionCopia = validarCorreo(copia);
          if (!validacionCopia.valido) {
            Swal.showValidationMessage(`Copia: ${describirCorreo(validacionCopia)}`);
            return false;
          }
        }

        // Verificación final del servidor (incluye DNS/MX). Si no responde, el
        // envío vuelve a validar y no se pierde la operación.
        const validacionServidor = await validarCorreoApi(correo);
        if (validacionServidor && !validacionServidor.valido) {
          Swal.showValidationMessage(describirCorreo(validacionServidor));
          return false;
        }

        return { correo, copia, mensaje, guardarCorreo };
      }
    });

    if (!isConfirmed || !datos) return;

    try {
      const res = await toast.promise(
        BoleteriaService.enviarCorreoBoleto(item.id_boleto, datos),
        {
          loading: 'Generando PDF y XML, enviando correo...',
          success: (r) => r?.message || `Comprobante enviado a ${datos.correo}`,
          error: (err) => err?.response?.data?.message || 'No se pudo enviar el correo'
        }
      );
      if (res?.advertencia) {
        toast(`Aviso: ${res.advertencia}`, { icon: '⚠️', duration: 7000 });
      }
      if (datos.guardarCorreo && res?.correoGuardado) {
        const guardado = res.correoGuardado;
        const detalle = [guardado.boleto ? 'boleto' : null, guardado.cliente ? 'cliente' : null]
          .filter(Boolean)
          .join(' y ');
        if (detalle) {
          toast.success(`Correo actualizado en el ${detalle}`);
        }
      }
      getEstadoCorreo().then(setEstadoCorreo);
    } catch (error) {
      console.error('[Enviar correo boleto] Error:', error?.response?.data || error);
      // Refrescar el estado para mostrar el aviso del proveedor si rechazó el envío.
      getEstadoCorreo().then(setEstadoCorreo);
    }
  };

  const boletosConCorreoInvalido = boletos.filter((boleto) => {
    const validacion = validarCorreo(boleto.correo_boleto, { permitirVacio: true });
    return validacion.tieneCorreo && !validacion.valido && validacion.codigo !== 'CORREO_GENERICO';
  }).length;
  const boletosSinCorreo = boletos.filter(
    (boleto) => !String(boleto.correo_boleto || '').trim()
  ).length;

  return (
    <div className="flex flex-col h-full gap-2 p-0 bg-slate-100/50">
      {/* ── CABECERA INTEGRADA ────────────────────────────────────────────────── */}
      <div className="bg-white border-b border-slate-200 shadow-sm shrink-0">

        {/* Fila Superior: Título + Botones Principales */}
        <div className="flex items-center justify-between px-4 py-2 bg-slate-50/50">
          <div className="flex items-center gap-3">
            <div className="w-8 h-8 rounded-lg bg-blue-100 text-blue-600 flex items-center justify-center shrink-0 shadow-sm border border-white">
              <i className="fas fa-ticket-alt text-sm"></i>
            </div>
            <div>
              <h1 className="text-sm font-black text-slate-800 uppercase tracking-tight leading-none">Control de Boletería y Facturación</h1>
              <p className="text-[9px] font-bold text-slate-400 uppercase tracking-widest mt-0.5">Gestión de Boletos</p>
            </div>
          </div>

          <div className="flex items-center gap-2">
            <button
              className="h-8 w-8 bg-white hover:bg-slate-50 text-slate-600 border border-slate-200 rounded-lg transition-all shadow-sm flex items-center justify-center"
              onClick={() => loadBoletos(filtros, page)}
              disabled={loading}
              title="Actualizar"
            >
              <i className={`fas fa-sync-alt text-[11px] ${loading ? 'fa-spin text-blue-500' : ''}`}></i>
            </button>
          </div>
        </div>
      </div>

      <div className="boleteria-content">
        <AlcancePropiosAviso mostrar={verSoloPropios} className="mx-3 mb-2" />
        <BoleteriaFilterPanel onSearch={handleSearch} onSriLote={handleSriLote} />

        {estadoCorreo?.bloqueado && (
          <div className="mx-3 mb-2 flex items-start gap-2 rounded-md border border-red-300 bg-red-100 px-3 py-2 text-xs text-red-800">
            <i className="fas fa-envelope-square mt-0.5 text-base"></i>
            <div>
              <b>El proveedor de correo está rechazando TODOS los envíos.</b>
              <div className="mt-0.5">{estadoCorreo.mensaje}</div>
              <div className="mt-0.5 text-red-700/80">
                Los correos de los clientes pueden ser válidos: el problema está en la cuenta del
                proveedor ({estadoCorreo.proveedor?.toUpperCase()} · remitente: {estadoCorreo.remitente}).
              </div>
            </div>
          </div>
        )}

        {(boletosConCorreoInvalido > 0 || boletosSinCorreo > 0) && (
          <div className="mx-3 mb-2 flex items-start gap-2 rounded-md border border-red-200 bg-red-50 px-3 py-2 text-xs text-red-700">
            <i className="fas fa-exclamation-triangle mt-0.5"></i>
            <div>
              <b>Revisa los correos de los clientes.</b>{' '}
              {boletosConCorreoInvalido > 0 && (
                <span>{boletosConCorreoInvalido} boleto(s) de esta página tienen un correo mal escrito.</span>
              )}{' '}
              {boletosSinCorreo > 0 && (
                <span>{boletosSinCorreo} boleto(s) no tienen correo registrado.</span>
              )}{' '}
              El comprobante no se enviará hasta corregir el correo.
            </div>
          </div>
        )}

        <div className="boleteria-grid-wrapper">
          <BoleteriaGrid
            data={boletos}
            loading={loading}
            page={page}
            limit={limit}
            total={total}
            onPageChange={setPage}
            onReload={() => loadBoletos(filtros, page)}
            onVisualizarPdf={handleVisualizarPdf}
            onImprimir={handleImprimir}
            onDescargarXml={handleDescargarXml}
            onAnular={handleAnular}
            onReenviarSri={handleReenviarSri}
            onEnviarCorreo={handleEnviarCorreo}
            onCambiarFecha={handleCambiarFecha}
            onProbarTasa={handleProbarTasa}
            currentUserId={currentUser.id_usuario}
            reenviandoId={reenviandoId}
          />
        </div>
      </div>

      {/* Modal Cambiar Fecha de Viaje */}
      <CambiarFechaViajeModal
        isOpen={showCambiarFechaModal}
        onClose={() => { setShowCambiarFechaModal(false); setBoletoParaCambioFecha(null); }}
        boleto={boletoParaCambioFecha}
        onCambioExitoso={handleCambioFechaExitoso}
      />

      {/* Modal PDF de impresión */}
      <PdfViewerModal
        open={pdfModalOpen}
        onClose={() => { setPdfModalOpen(false); setPdfUrl(null); }}
        url={pdfUrl}
        title="Boleto de Viaje"
        showPrintButton
      />
    </div>
  );
};
