import React, { useState, useEffect, useCallback, useRef, useMemo } from 'react';
import toast from 'react-hot-toast';
import Swal from 'sweetalert2';
import ViajesService from '../../services/viajes.service';
import { api } from '../../config/axios';
import { OperacionesService } from '../../services/operaciones.service';
import { pagoMultipleHabilitado, limpiarMedio, validarMediosLocal } from '../../components/operaciones/MediosPagoEditor';
import { buildPdfUrl } from '../../utils/pdfUrlUtils';
import { firmarEnviarPhp } from '../../utils/xmlUtils';
import { useAuth } from '../../context/AuthContext';

import DespachoFilterBar from './components/despacho/DespachoFilterBar';
import DespachoTripList from './components/despacho/DespachoTripList';
import DespachoTripDetail from './components/despacho/DespachoTripDetail';
import DespachoCambiarUnidadModal from './components/despacho/DespachoCambiarUnidadModal';
import DespachoCambiarTripulacionModal from './components/despacho/DespachoCambiarTripulacionModal';
import DespachoRetencionesModal from './components/despacho/DespachoRetencionesModal';

const formatDateStr = (date) => {
  if (!date) return '';
  if (typeof date === 'string') return date.slice(0, 10);
  const y = date.getFullYear();
  const m = String(date.getMonth() + 1).padStart(2, '0');
  const d = String(date.getDate()).padStart(2, '0');
  return `${y}-${m}-${d}`;
};

const round2 = (v) => Math.round((Number(v) + Number.EPSILON) * 100) / 100;

const ajustesIniciales = () => ({
  devolucion: { monto: '', motivo: '', autoriza: '' },
  egresos: [],
});

/**
 * DespachoViajesPage — Panel operativo modular de despacho de viajes con SRI y liquidación financiera.
 */
export const DespachoViajesPage = () => {
  const { user } = useAuth();
  // ── Filtros de consulta ──────────────────────────────────────
  const todayStr = useMemo(() => formatDateStr(new Date()), []);
  const [fechaInicio, setFechaInicio] = useState(todayStr);
  const [fechaFin, setFechaFin] = useState(todayStr);
  const [misOrigenes, setMisOrigenes] = useState(false);
  const [filtroBus, setFiltroBus] = useState(null);
  const [filtroOcupacion, setFiltroOcupacion] = useState('TODOS'); // 'TODOS' | 'CON_PASAJEROS' | 'VACIOS'
  const [searchTerm, setSearchTerm] = useState('');

  // ── Estado de datos ──────────────────────────────────────────
  const [trips, setTrips] = useState([]);
  const [loading, setLoading] = useState(false);
  const [selectedTrip, setSelectedTrip] = useState(null);
  const [detailData, setDetailData] = useState(null);
  const [detailLoading, setDetailLoading] = useState(false);
  const [despachando, setDespachando] = useState(false);
  const [noCumpliendo, setNoCumpliendo] = useState(false);

  // Combos
  const [buses, setBuses] = useState([]);
  const [personal, setPersonal] = useState([]);
  const [usuarios, setUsuarios] = useState([]);

  // Modales
  const [showUnidadModal, setShowUnidadModal] = useState(false);
  const [showConductorModal, setShowConductorModal] = useState(false);
  const [showRetencionesModal, setShowRetencionesModal] = useState(false);
  const [modalRetencionesInfo, setModalRetencionesInfo] = useState(null);
  const [cambiando, setCambiando] = useState(false);
  // Pago del despacho: se llena en el propio panel y se envía al confirmar.
  const [configPagoDespacho, setConfigPagoDespacho] = useState({ pago_multiple_habilitado: 1 });
  const [pagoDespacho, setPagoDespacho] = useState({
    metodoPago: '',
    monto: '',
    numeroComprobante: '',
    imagenComprobante: '',
  });
  const [mediosDespacho, setMediosDespacho] = useState([]);

  useEffect(() => {
    let activo = true;
    OperacionesService.getConfiguracion().then((res) => { if (activo && res.success && res.data) setConfigPagoDespacho(res.data); }).catch(() => {});
    return () => { activo = false; };
  }, []);
  // «Retener todo (100%)»: opción manual del despacho; el excedente queda como
  // saldo a favor del socio/bus.
  const [retenerTodo, setRetenerTodo] = useState(false);
  const [recalculandoRetencion, setRecalculandoRetencion] = useState(false);
  // Ajustes del despacho: devolución de retención autorizada y egresos de la
  // oficina (taxi, etc.). Se reinician al cambiar de viaje y tras despachar.
  const [ajustesDespacho, setAjustesDespacho] = useState(ajustesIniciales);

  // Ref para evitar doble fetch de combos
  const fetchRef = useRef(false);

  // ── Cargar viajes ────────────────────────────────────────────
  const fetchTrips = useCallback(async () => {
    setLoading(true);
    try {
      const params = {};
      if (fechaInicio && fechaFin) {
        params.fecha_inicio = fechaInicio;
        params.fecha_fin = fechaFin;
      } else if (fechaInicio) {
        params.fecha = fechaInicio;
      }
      if (misOrigenes) params.mis_origenes = '1';
      if (filtroBus?.value) params.id_bus = filtroBus.value;

      const response = await ViajesService.getTripsToDispatch(params);
      if (response.success) {
        setTrips(response.data || []);
      } else {
        toast.error(response.message || 'Error al cargar viajes');
      }
    } catch {
      toast.error('Error al conectar con el servidor');
    } finally {
      setLoading(false);
    }
  }, [fechaInicio, fechaFin, misOrigenes, filtroBus]);

  // Cargar combos iniciales
  useEffect(() => {
    if (fetchRef.current) return;
    fetchRef.current = true;
    const loadCombos = async () => {
      const [bRes, pRes, uRes] = await Promise.all([
        ViajesService.getBuses(),
        ViajesService.getPersonal({ limit: 9999 }),
        ViajesService.getUsuarios(),
      ]);
      if (bRes.success) setBuses(bRes.data || []);
      if (pRes.success) setPersonal(pRes.data || []);
      if (uRes.success) setUsuarios(uRes.data || []);
    };
    loadCombos();
  }, []);

  // Cargar viajes cuando cambian filtros principales
  useEffect(() => {
    let ignore = false;
    const load = async () => {
      setLoading(true);
      try {
        const params = {};
        if (fechaInicio && fechaFin) {
          params.fecha_inicio = fechaInicio;
          params.fecha_fin = fechaFin;
        } else if (fechaInicio) {
          params.fecha = fechaInicio;
        }
        if (misOrigenes) params.mis_origenes = '1';
        if (filtroBus?.value) params.id_bus = filtroBus.value;

        const response = await ViajesService.getTripsToDispatch(params);
        if (!ignore) {
          if (response.success) {
            setTrips(response.data || []);
          } else {
            toast.error(response.message || 'Error al cargar viajes');
          }
        }
      } catch {
        if (!ignore) toast.error('Error al cargar viajes');
      } finally {
        if (!ignore) setLoading(false);
      }
    };
    load();
    return () => {
      ignore = true;
    };
  }, [fechaInicio, fechaFin, misOrigenes, filtroBus]);

  // ── Opciones de bus para SearchableSelect ─────────────────────
  const busOptions = useMemo(() => {
    return buses.map((b) => ({
      value: b.id_buses || b.bus_id,
      label: `Disco ${b.disco_buses || b.codigo_buses || '-'} — Placa: ${b.placa_buses || '-'}`,
    }));
  }, [buses]);

  // ── Seleccionar viaje (cargar detalle en panel derecho) ──────
  const handleSelectTrip = async (trip) => {
    setSelectedTrip(trip);
    setDetailLoading(true);
    setDetailData(null);
    setAjustesDespacho(ajustesIniciales());
    setRetenerTodo(false);
    setMediosDespacho([]);
    try {
      const id = trip.id_viajes || trip.id_viaje;
      const userSucursalId = user?.id_fksucursal_usuario || user?.sucursal_usuario || user?.id_sucursal || user?.id_fksucursal;
      const res = await ViajesService.getTripDetail(id, userSucursalId);
      if (res.success && res.data) {
        if (res.data.unidad && res.data.unidad.id) {
          try {
            const cxcRes = await ViajesService.getCxCUnidad(res.data.unidad.id);
            if (cxcRes.success) {
              res.data.cxc = cxcRes.data?.cxc_pendiente || '0.00';
            }
          } catch {
            /* ignorar */
          }
        }
        setDetailData(res.data);
        // Precargar el monto del turno en el bloque de pago del panel.
        const pendiente = res.data?.despacho_pendiente;
        const entregaSugeridaData = (pendiente?.hay_pendientes ? pendiente.entrega : null)
          ?? res.data?.valores?.sucursal_usuario?.entrega
          ?? res.data?.valores?.entrega
          ?? 0;
        const neto = Math.max(0, Number(entregaSugeridaData) || 0);
        setPagoDespacho({
          metodoPago: '',
          monto: neto > 0 ? neto.toFixed(2) : '',
          numeroComprobante: '',
          imagenComprobante: '',
        });
      } else {
        Swal.fire({
          title: 'Error',
          text: 'No se pudo cargar el detalle del viaje seleccionado',
          icon: 'error',
          confirmButtonText: 'Entendido',
        });
      }
    } catch {
      toast.error('Error al cargar detalle del viaje');
    } finally {
      setDetailLoading(false);
    }
  };

  // ── Neto del turno y ajustes ─────────────────────────────────
  // Base = lo que la oficina debe entregar según el motor de retenciones.
  const netoBase = useMemo(() => {
    if (retenerTodo) return 0;
    const pendiente = detailData?.despacho_pendiente;
    const valor = (pendiente?.hay_pendientes ? pendiente.entrega : null)
      ?? detailData?.valores?.sucursal_usuario?.entrega
      ?? detailData?.valores?.entrega
      ?? 0;
    return round2(Math.max(0, parseFloat(valor) || 0));
  }, [detailData, retenerTodo]);

  const retencionBase = useMemo(() => {
    if (retenerTodo) {
      const pendiente = detailData?.despacho_pendiente;
      const valor = pendiente?.hay_pendientes
        ? pendiente.boletos
        : (detailData?.valores?.sucursal_usuario?.boletos ?? detailData?.valores?.boletos ?? 0);
      return round2(Math.max(0, parseFloat(valor) || 0));
    }
    const pendiente = detailData?.despacho_pendiente;
    const valor = (pendiente?.hay_pendientes ? pendiente.retencion : null)
      ?? detailData?.valores?.sucursal_usuario?.retencion_aplicada
      ?? detailData?.valores?.retencion
      ?? 0;
    return round2(Math.max(0, parseFloat(valor) || 0));
  }, [detailData, retenerTodo]);

  const netoAjustado = useMemo(() => {
    const devolucion = parseFloat(ajustesDespacho.devolucion.monto) || 0;
    const totalEgresos = ajustesDespacho.egresos.reduce(
      (s, e) => s + (parseFloat(e.monto) || 0),
      0
    );
    return round2(Math.max(0, netoBase + devolucion - totalEgresos));
  }, [netoBase, ajustesDespacho]);

  // Cuando cambian los ajustes, el monto a entregar se sincroniza con el neto
  // resultante. Si el oficinista edita el monto a mano (sin tocar ajustes),
  // su valor se respeta.
  const ultimoNetoAjustado = useRef(null);
  useEffect(() => {
    if (!detailData) return;
    if (ultimoNetoAjustado.current === netoAjustado) return;
    ultimoNetoAjustado.current = netoAjustado;
    setPagoDespacho((p) => ({ ...p, monto: netoAjustado.toFixed(2) }));
  }, [netoAjustado, detailData]);

  const idOperadorDespacho = String(user?.id_usuario ?? user?.id ?? '');

  const ajustesValidos = () => {
    const devolucion = ajustesDespacho.devolucion;
    const montoDevolucion = round2(parseFloat(devolucion.monto) || 0);
    if (montoDevolucion > 0) {
      if (montoDevolucion > retencionBase + 0.009) {
        toast.error(`La devolución no puede superar la retención del turno ($${retencionBase.toFixed(2)}).`);
        return false;
      }
      if (String(devolucion.motivo || '').trim().length < 3) {
        toast.error('Ingrese el motivo de la devolución de retención.');
        return false;
      }
      if (!devolucion.autoriza) {
        toast.error('Seleccione quién autorizó la devolución de retención.');
        return false;
      }
      if (String(devolucion.autoriza) === idOperadorDespacho) {
        toast.error('La devolución debe ser autorizada por otro usuario.');
        return false;
      }
    }
    for (const egreso of ajustesDespacho.egresos) {
      const montoEgreso = parseFloat(egreso.monto) || 0;
      const motivo = String(egreso.motivo || '').trim();
      if (montoEgreso <= 0 && !motivo) continue;
      if (montoEgreso <= 0) {
        toast.error('Ingrese el monto de cada egreso.');
        return false;
      }
      if (motivo.length < 3) {
        toast.error('Describa el motivo de cada egreso.');
        return false;
      }
    }
    const totalEgresos = ajustesDespacho.egresos.reduce(
      (s, e) => s + (parseFloat(e.monto) || 0),
      0
    );
    if (netoBase + montoDevolucion - totalEgresos < -0.05) {
      toast.error('Los egresos superan el dinero disponible para entregar al conductor.');
      return false;
    }
    return true;
  };

  // ── Despachar viaje ──────────────────────────────────────────
  // El pago se elige en el propio panel (efectivo o transferencia con número
  // y foto del comprobante). Al pulsar DESPACHAR se valida y se registra.
  const handleRetenerTodoChange = async (checked) => {
    if (recalculandoRetencion) return;
    const trip = selectedTrip;
    setRetenerTodo(checked);
    if (!trip) return;
    setRecalculandoRetencion(true);
    try {
      const id = trip.id_viajes || trip.id_viaje;
      const userSucursalId = user?.id_fksucursal_usuario || user?.sucursal_usuario || user?.id_sucursal || user?.id_fksucursal;
      const res = await ViajesService.getTripDetail(id, userSucursalId, checked);
      if (res.success && res.data) {
        if (detailData?.cxc !== undefined) res.data.cxc = detailData.cxc;
        setDetailData(res.data);
      } else {
        setRetenerTodo(!checked);
        toast.error(res.message || 'No se pudo recalcular el despacho');
      }
    } catch {
      setRetenerTodo(!checked);
      toast.error('No se pudo recalcular el despacho');
    } finally {
      setRecalculandoRetencion(false);
    }
  };

  const handleDespachar = async () => {
    if (recalculandoRetencion) {
      toast.error('Espere a que termine de recalcularse la retención.');
      return;
    }
    const pendiente = detailData?.despacho_pendiente;
    // Despacho por turno: la oficina puede despachar varias veces el mismo
    // viaje; lo que no se puede es despachar sin ventas nuevas.
    const hayVentasPendientes = pendiente
      ? Boolean(pendiente.hay_pendientes)
      : !detailData?.despachado_en_mi_sucursal;
    if (!hayVentasPendientes) {
      toast.error('No hay ventas nuevas por despachar en este viaje para su oficina.');
      return;
    }
    const requiereMediosPago = netoAjustado > 0.009;
    const validacionPago = validarMediosLocal(mediosDespacho, configPagoDespacho);
    if (requiereMediosPago && !validacionPago.ok) {
      toast.error(validacionPago.error || 'Complete los medios de pago del dinero que entrega la oficina.');
      return;
    }
    const esTransferencia = requiereMediosPago && pagoDespacho.metodoPago === 'TRANSFERENCIA';
    const monto = requiereMediosPago ? parseFloat(pagoDespacho.monto) : 0;
    if (!Number.isFinite(monto) || monto < 0) {
      toast.error('Ingrese el monto que entrega la oficina.');
      return;
    }
    if (!ajustesValidos()) return;

    const devolucionMonto = round2(parseFloat(ajustesDespacho.devolucion.monto) || 0);
    const totalEgresos = round2(ajustesDespacho.egresos.reduce(
      (s, e) => s + (parseFloat(e.monto) || 0),
      0
    ));
    const nombreAutoriza = usuarios.find(
      (u) => String(u.id_usuario) === String(ajustesDespacho.devolucion.autoriza)
    )?.nombre_usuario || '';
    const detalleAjustes =
      (devolucionMonto > 0
        ? `<br>Devolución retención: <b>$${devolucionMonto.toFixed(2)}</b>${nombreAutoriza ? ` (autoriza: ${nombreAutoriza})` : ''}`
        : '') +
      (totalEgresos > 0 ? `<br>Egresos: <b>$${totalEgresos.toFixed(2)}</b>` : '');

    const confirmacion = await Swal.fire({
      title: '¿Confirmar despacho de viaje?',
      html:
        `Viaje <b>N° ${selectedTrip?.id_viajes || selectedTrip?.id_viaje}</b> · ` +
        `Pago: <b>${esTransferencia ? 'TRANSFERENCIA' : 'EFECTIVO'}</b><br>` +
        `Monto entregado: <b>$${monto.toFixed(2)}</b>` +
        (retenerTodo ? `<br><b>Retener todo (100%)</b>: el excedente queda como saldo a favor del socio` : '') +
        (esTransferencia ? `<br>Comprobante: <b>${String(pagoDespacho.numeroComprobante).trim()}</b>` : '') +
        detalleAjustes,
      icon: 'question',
      showCancelButton: true,
      confirmButtonColor: '#059669',
      cancelButtonColor: '#64748b',
      confirmButtonText: '<i class="fas fa-check-circle mr-1"></i> Sí, despachar',
      cancelButtonText: 'Cancelar',
    });
    if (!confirmacion.isConfirmed) return;

    await ejecutarDespacho({
      monto: Math.round((monto + Number.EPSILON) * 100) / 100,
      metodoPago: requiereMediosPago ? pagoDespacho.metodoPago : 'EFECTIVO',
      numeroComprobante: esTransferencia ? String(pagoDespacho.numeroComprobante).trim() : '',
      imagenComprobante: esTransferencia ? pagoDespacho.imagenComprobante : '',
    });
  };

  const ejecutarDespacho = async (datosPago) => {
    const tripId = selectedTrip?.id_viajes || selectedTrip?.id_viaje;
    setDespachando(true);
    try {
      const payload = {
        id_viaje: tripId,
        id_unidad: detailData?.unidad?.id || null,
        id_conductor: detailData?.conductor?.id || null,
        id_auxiliar: detailData?.auxiliar?.id || null,
        monto_entrega: datosPago.monto,
        metodo_pago: datosPago.metodoPago,
        numero_comprobante: datosPago.numeroComprobante,
        imagen_comprobante: datosPago.imagenComprobante,
        retener_todo: retenerTodo,
        devolucion: {
          monto: round2(parseFloat(ajustesDespacho.devolucion.monto) || 0),
          motivo: String(ajustesDespacho.devolucion.motivo || '').trim(),
          id_usuario_autoriza: parseInt(ajustesDespacho.devolucion.autoriza, 10) || 0,
        },
        egresos: ajustesDespacho.egresos
          .map((e) => ({
            monto: round2(parseFloat(e.monto) || 0),
            motivo: String(e.motivo || '').trim(),
          }))
          .filter((e) => e.monto > 0),
      };
      const res = await ViajesService.dispatchTrip(payload);
      if (res.success) {
        const idDespachoNuevo = res.data?.id_despacho;
        if (idDespachoNuevo && Number(datosPago.monto) > 0 && mediosDespacho.length > 0 && pagoMultipleHabilitado(configPagoDespacho)) {
          const pagoRes = await OperacionesService.registrarMediosDespacho({
            id_despacho: idDespachoNuevo,
            medios: mediosDespacho.map(limpiarMedio),
            observacion: 'Pago del dinero entregado en el despacho',
          });
          if (!pagoRes.success) {
            toast.error(`Despacho registrado, pero no se registraron los medios de pago: ${pagoRes.message || 'error desconocido'}`, { duration: 9000 });
          }
        }
        setPagoDespacho({ metodoPago: '', monto: '', numeroComprobante: '', imagenComprobante: '' });
        setAjustesDespacho(ajustesIniciales());
        setRetenerTodo(false);
        setRecalculandoRetencion(false);
        ultimoNetoAjustado.current = null;
        const boletos = res.data?.boletos || [];
        if (boletos.length > 0) {
          await autorizarBoletos(boletos);
        } else {
          toast.success('Viaje despachado correctamente');
        }

        // Impresión con QZ Tray o apertura de PDF
        const metodoImpresion = localStorage.getItem('metodo_impresion') || 'manual';
        const printerBoletos = localStorage.getItem('printer_boletos') || localStorage.getItem('printer_guias');
        const baseUrl = import.meta.env.VITE_URL_BASE || window.location.origin;
        const nombreUsuario = user?.nombre_usuario || user?.nombre || user?.username || '';
        // Se imprime por el id del despacho recién creado: por viaje el PDF
        // podía tomar el despacho de otro turno/oficina y mostrar otro nombre.
        const pdfParams = idDespachoNuevo
          ? `id_despacho=${idDespachoNuevo}&id_viajes=${tripId}`
          : `id_viajes=${tripId}`;
        const pdfUrl = baseUrl + buildPdfUrl(`/php/despachoViajePdf.php?${pdfParams}&usuario=${encodeURIComponent(nombreUsuario)}${user?.id_usuario ? `&id_usuario=${user.id_usuario}` : ''}`);

        if (metodoImpresion === 'directa') {
          try {
            if (!printerBoletos) {
              toast.error('No hay impresora directa configurada. Abriendo PDF...');
              window.open(pdfUrl, '_blank');
            } else {
              const loadQZ = () =>
                new Promise((resolve, reject) => {
                  if (window.qz) return resolve();
                  const s = document.createElement('script');
                  s.src = '/qz.js';
                  s.onload = () => resolve();
                  s.onerror = () => reject(new Error('No se pudo cargar qz.js'));
                  document.head.appendChild(s);
                });

              const configurarQZ = () => {
                if (!window.qz) return;
                window.qz.security.setSignatureAlgorithm('SHA256');
                window.qz.security.setCertificatePromise((resolve) => {
                  fetch('/digital-certificate.crt', {
                    cache: 'no-store',
                    headers: { 'Cache-Control': 'no-cache' },
                  })
                    .then((r) => (r.ok ? r.text() : null))
                    .then(resolve)
                    .catch(() => resolve(null));
                });
                window.qz.security.setSignaturePromise((toSign) => (resolve) => {
                  api
                    .get('/configuracion/sign-message', { params: { request: toSign } })
                    .then((r) => resolve(r.data))
                    .catch(() => resolve(null));
                });
              };

              const conectarQZ = () => {
                if (!window.qz) return Promise.reject('Librería no cargada');
                if (window.qz.websocket.isActive()) return Promise.resolve();
                const TIMEOUT_MS = 3000;
                let timeoutId;
                const timeoutPromise = new Promise((_, reject) => {
                  timeoutId = setTimeout(() => reject(new Error('Timeout')), TIMEOUT_MS);
                });
                return Promise.race([
                  window.qz.websocket.connect({ retries: 0, delay: 0, usingSecure: false }),
                  timeoutPromise,
                ]).finally(() => clearTimeout(timeoutId));
              };

              await loadQZ();
              configurarQZ();
              await conectarQZ();

              const config = window.qz.configs.create(printerBoletos, {
                scaleContent: true,
                units: 'mm',
                margins: { top: 0, bottom: 0, left: 8, right: 2 },
              });
              const data = [
                {
                  type: 'pixel',
                  format: 'pdf',
                  flavor: 'file',
                  data: pdfUrl,
                },
              ];
              await window.qz.print(config, data);
              toast.success('Despacho impreso en ' + printerBoletos);
            }
          } catch (e) {
            console.error('[QZ] Error al imprimir despacho:', e);
            toast.error('Error al imprimir vía QZ. Abriendo PDF...');
            window.open(pdfUrl, '_blank');
          }
        } else {
          window.open(pdfUrl, '_blank');
        }

        setSelectedTrip(null);
        setDetailData(null);
        fetchTrips();
        return true;
      }
      toast.error(res.message || 'Error al despachar viaje');
      return false;
    } catch {
      toast.error('Error al despachar el viaje');
      return false;
    } finally {
      setDespachando(false);
    }
  };

  // ── Marcar viaje como "No Cumple" (Anular / No despachar) ──
  const handleNoCumple = async () => {
    const tripId = selectedTrip?.id_viajes || selectedTrip?.id_viaje;
    const { value: motivo, isConfirmed } = await Swal.fire({
      title: '¿Marcar viaje como NO CUMPLE?',
      html: `
        <div style="text-align: left; font-size: 13px; line-height: 1.5;">
          <p class="text-slate-600 mb-2">
            El viaje <b>N° ${tripId}</b> (${selectedTrip?.origen || ''} ➔ ${selectedTrip?.destino || ''}) se anulará (no será despachado), <b>no será tomado en cuenta en despachos automáticos</b> y se anularán cobros/deudas automáticas pendientes asociadas.
          </p>
          <label style="font-weight: 600; color: #334155; display: block; margin-top: 8px; margin-bottom: 4px;">Motivo u Observación (opcional):</label>
        </div>
      `,
      input: 'text',
      inputPlaceholder: 'Ej: Unidad no se presentó, desperfecto mecánico, etc.',
      icon: 'warning',
      showCancelButton: true,
      confirmButtonColor: '#dc2626',
      cancelButtonColor: '#64748b',
      confirmButtonText: '<i class="fas fa-ban mr-1"></i> Sí, marcar No Cumple',
      cancelButtonText: 'Cancelar',
    });

    if (!isConfirmed) return;

    setNoCumpliendo(true);
    try {
      const res = await ViajesService.marcarNoCumple({
        id_viaje: tripId,
        motivo: motivo || 'No cumple con el despacho',
      });

      if (res.success) {
        toast.success(res.message || 'Viaje marcado como No Cumple correctamente');
        setSelectedTrip(null);
        setDetailData(null);
        fetchTrips();
      } else {
        toast.error(res.message || 'Error al procesar No Cumple');
      }
    } catch {
      toast.error('Error al conectar con el servidor');
    } finally {
      setNoCumpliendo(false);
    }
  };

  // ── Autorizar boletos (SRI) ──────────────────────────────────
  const autorizarBoletos = async (ids) => {
    const total = ids.length;
    let exitosos = 0;
    let fallidos = 0;
    const baseUrl = import.meta.env.VITE_URL_BASE || window.location.origin;
    const toastId = toast.loading(`Autorizando boletos SRI (0/${total})...`);

    for (let i = 0; i < ids.length; i++) {
      const id_boleto = ids[i];
      toast.loading(`Autorizando boletos SRI (${i + 1}/${total})...`, { id: toastId });

      try {
        await api.post('/boleto/actualizarClaveAcceso', { id_boleto });

        const xmlRes = await fetch(buildPdfUrl(`${baseUrl}/php/negocioXmlBoleto.php?id_boleto=${id_boleto}`), { credentials: 'include' });
        const xmlData = await xmlRes.json();

        if (xmlData.success && xmlData.xml) {
          try {
            const firmaData = await firmarEnviarPhp(xmlData.xml, xmlData.ruc || '');
            const estado = (firmaData?.estado || 'RECIBIDA').toUpperCase();
            const msgsList = [];
            if (Array.isArray(firmaData?.detalles?.mensajes))
              msgsList.push(...firmaData.detalles.mensajes);
            if (Array.isArray(firmaData?.infoRecepcion?.mensajes))
              msgsList.push(...firmaData.infoRecepcion.mensajes);
            if (firmaData?.autorizacion?.mensaje) {
              const aMsg = firmaData.autorizacion.mensaje;
              if (typeof aMsg === 'string') msgsList.push(aMsg);
              else if (Array.isArray(aMsg)) {
                aMsg.forEach((m) =>
                  msgsList.push(
                    typeof m === 'string'
                      ? m
                      : `${m.mensaje || ''}${m.informacionAdicional ? ' - ' + m.informacionAdicional : ''}`
                  )
                );
              }
            }
            const mensaje =
              msgsList.filter(Boolean).join(' | ') ||
              firmaData?.message ||
              firmaData?.mensaje ||
              'Procesado';

            if (estado === 'AUTORIZADO' || estado === 'RECIBIDA') {
              exitosos++;
            } else {
              fallidos++;
            }

            await api.post('/boleto/registrarAutorizacion', { id_boleto, estado, mensaje });
          } catch {
            fallidos++;
          }
        } else {
          fallidos++;
        }
      } catch {
        fallidos++;
      }
    }

    toast.dismiss(toastId);

    await Swal.fire({
      title: 'Despacho y Autorización SRI',
      html:
        `<div style="text-align:left; font-size:13px; line-height:1.6;">` +
        `Viaje despachado correctamente y proceso SRI finalizado.<br><br>` +
        `<div style="background:#f8fafc; padding:12px; border-radius:8px; border:1px solid #e2e8f0;">` +
        `<b>Resumen de Comprobantes:</b><br>` +
        `• Total boletos: <b>${total}</b><br>` +
        `• Autorizados SRI: <span style="color:#16a34a; font-weight:bold;">${exitosos}</span><br>` +
        `• Fallidos / Pendientes: <span style="color:#dc2626; font-weight:bold;">${fallidos}</span>` +
        `</div></div>`,
      icon: fallidos > 0 ? 'warning' : 'success',
      confirmButtonText: 'Aceptar',
      confirmButtonColor: '#2563eb',
    });
  };

  // ── Cambiar Unidad ──────────────────────────────────────────
  const handleCambiarUnidad = async (idBus) => {
    if (!idBus) {
      toast.error('Seleccione una unidad');
      return;
    }
    setCambiando(true);
    try {
      const res = await ViajesService.changeBusTrip({
        id_viaje: selectedTrip.id_viajes || selectedTrip.id_viaje,
        id_bus: idBus,
        id_chofer: detailData?.conductor?.id || null,
        id_auxiliar: detailData?.auxiliar?.id || null,
      });
      if (res.success) {
        toast.success(res.message || 'Unidad actualizada correctamente');
        setShowUnidadModal(false);
        handleSelectTrip(selectedTrip);
      } else {
        toast.error(res.message || 'Error al actualizar unidad');
      }
    } catch {
      toast.error('Error al cambiar unidad');
    } finally {
      setCambiando(false);
    }
  };

  // ── Cambiar Conductor / Auxiliar ────────────────────────────
  const handleCambiarConductor = async (idChofer, idAuxiliar) => {
    if (!idChofer) {
      toast.error('Seleccione un conductor');
      return;
    }
    setCambiando(true);
    try {
      const res = await ViajesService.changeBusTrip({
        id_viaje: selectedTrip.id_viajes || selectedTrip.id_viaje,
        id_bus: detailData?.unidad?.id || null,
        id_chofer: idChofer,
        id_auxiliar: idAuxiliar || null,
      });
      if (res.success) {
        toast.success(res.message || 'Tripulación actualizada correctamente');
        setShowConductorModal(false);
        handleSelectTrip(selectedTrip);
      } else {
        toast.error(res.message || 'Error al actualizar tripulación');
      }
    } catch {
      toast.error('Error al cambiar tripulación');
    } finally {
      setCambiando(false);
    }
  };

  const handleClearFilters = () => {
    setFechaInicio(todayStr);
    setFechaFin(todayStr);
    setMisOrigenes(false);
    setFiltroBus(null);
    setFiltroOcupacion('TODOS');
    setSearchTerm('');
  };

  const handleSearchKeyDown = async (e) => {
    if (e.key === 'Enter') {
      e.preventDefault();
      const term = searchTerm.trim();
      if (term) {
        setLoading(true);
        try {
          const params = { estado: 'todos' };
          if (!isNaN(term)) {
            params.id_viaje = term;
          } else {
            params.nombre = term;
            params.fecha_inicio = fechaInicio;
            params.fecha_fin = fechaFin;
          }
          if (misOrigenes) params.mis_origenes = '1';
          if (filtroBus?.value) params.id_bus = filtroBus.value;

          const res = await ViajesService.getTripsToDispatch(params);
          if (res.success) {
            setTrips(res.data || []);
            if ((res.data || []).length === 0) {
              toast.error(`No se encontraron viajes con: "${term}"`);
            } else {
              toast.success(`${res.data.length} viaje(s) encontrado(s)`);
              if (res.data.length === 1) {
                handleSelectTrip(res.data[0]);
              }
            }
          } else {
            toast.error(res.message || 'Error al buscar viaje');
          }
        } catch {
          toast.error('Error al consultar viaje');
        } finally {
          setLoading(false);
        }
      } else {
        fetchTrips();
      }
    }
  };

  const handleClearSearch = () => {
    setSearchTerm('');
    fetchTrips();
  };

  // Filtrado en memoria por texto y ocupación
  const filteredTrips = useMemo(() => {
    let result = trips;

    // Filtro por ocupación
    if (filtroOcupacion === 'CON_PASAJEROS') {
      result = result.filter((t) => (t.asientos_ocupados || t.cantidad_boletos || 0) > 0);
    } else if (filtroOcupacion === 'VACIOS') {
      result = result.filter((t) => (t.asientos_ocupados || t.cantidad_boletos || 0) === 0);
    }

    // Filtro por búsqueda rápida
    if (searchTerm.trim()) {
      const term = searchTerm.toLowerCase().trim();
      result = result.filter((t) => {
        const ruta = `${t.origen || ''} ${t.destino || ''}`.toLowerCase();
        const nroViaje = String(t.id_viajes || t.id_viaje || t.codigo_viaje || '');
        const bus = `${t.disco_buses || t.numero_unidad || ''} ${t.placa_buses || t.placa || ''}`.toLowerCase();
        const hora = (t.hora_salida || '').toLowerCase();
        return ruta.includes(term) || nroViaje.includes(term) || bus.includes(term) || hora.includes(term);
      });
    }

    return result;
  }, [trips, filtroOcupacion, searchTerm]);

  // Agrupación de viajes por ruta
  const viajesPorRuta = useMemo(() => {
    const groups = {};
    filteredTrips.forEach((t) => {
      const key = `${t.origen || 'Origen'} ➔ ${t.destino || 'Destino'}`;
      if (!groups[key]) groups[key] = [];
      groups[key].push(t);
    });
    return Object.entries(groups);
  }, [filteredTrips]);

  // Métricas rápidas
  const totalPasajerosListados = useMemo(() => {
    return filteredTrips.reduce((acc, t) => acc + (t.asientos_ocupados || t.cantidad_boletos || 0), 0);
  }, [filteredTrips]);

  const viajeDesc = `${selectedTrip?.origen || ''} ➔ ${selectedTrip?.destino || ''} (N° ${
    selectedTrip?.id_viajes || selectedTrip?.id_viaje || ''
  })`;

  return (
    <div className="flex flex-col h-full bg-slate-50/50 overflow-hidden font-sans">
      {/* ── BARRA SUPERIOR Y FILTROS ── */}
      <DespachoFilterBar
        filteredTripsCount={filteredTrips.length}
        totalPasajerosListados={totalPasajerosListados}
        loading={loading}
        fechaInicio={fechaInicio}
        fechaFin={fechaFin}
        onDateChange={({ startDateStr, endDateStr }) => {
          setFechaInicio(startDateStr || '');
          setFechaFin(endDateStr || startDateStr || '');
        }}
        busOptions={busOptions}
        filtroBus={filtroBus}
        onBusChange={(val) => setFiltroBus(val)}
        filtroOcupacion={filtroOcupacion}
        onOcupacionChange={(val) => setFiltroOcupacion(val)}
        misOrigenes={misOrigenes}
        onMisOrigenesChange={(val) => setMisOrigenes(val)}
        onClearFilters={handleClearFilters}
        onRefresh={fetchTrips}
      />

      {/* ── CONTENEDOR PRINCIPAL: PANEL IZQUIERDO Y DERECHO ── */}
      <div className="flex-1 flex overflow-hidden">
        {/* Panel izquierdo: Listado de viajes */}
        <DespachoTripList
          searchTerm={searchTerm}
          onSearchChange={(val) => setSearchTerm(val)}
          onSearchKeyDown={handleSearchKeyDown}
          onClearSearch={handleClearSearch}
          loading={loading}
          viajesPorRuta={viajesPorRuta}
          selectedTrip={selectedTrip}
          onSelectTrip={handleSelectTrip}
        />

        {/* Panel derecho: Detalle del viaje seleccionado */}
        <DespachoTripDetail
          selectedTrip={selectedTrip}
          detailLoading={detailLoading}
          detailData={detailData}
          despachando={despachando}
          noCumpliendo={noCumpliendo}
          onDespachar={handleDespachar}
          onNoCumple={handleNoCumple}
          pagoDespacho={pagoDespacho}
          onPagoChange={(cambio) => setPagoDespacho((p) => ({ ...p, ...cambio }))}
          mediosPago={mediosDespacho}
          configPagoDespacho={configPagoDespacho}
          onMediosChange={(lista) => {
            setMediosDespacho(lista);
            const totalLista = Math.round(lista.reduce((acc, m) => acc + (Number(m.monto) || 0), 0) * 100) / 100;
            const transferencia = lista.find((m) => m.tipo === 'TRANSFERENCIA');
            setPagoDespacho((p) => ({
              ...p,
              metodoPago: transferencia ? 'TRANSFERENCIA' : 'EFECTIVO',
              monto: totalLista.toFixed(2),
              numeroComprobante: transferencia?.numero_comprobante || '',
              imagenComprobante: transferencia?.archivo || '',
            }));
          }}
          usuarios={usuarios}
          ajustesDespacho={ajustesDespacho}
          onDevolucionChange={(cambio) => setAjustesDespacho((a) => ({
            ...a,
            devolucion: { ...a.devolucion, ...cambio },
          }))}
          onEgresosChange={(egresos) => setAjustesDespacho((a) => ({ ...a, egresos }))}
          retencionBase={retencionBase}
          netoBase={netoBase}
          netoAjustado={netoAjustado}
          retenerTodo={retenerTodo}
          recalculandoRetencion={recalculandoRetencion}
          onRetenerTodoChange={handleRetenerTodoChange}
          idOperador={idOperadorDespacho}
          onOpenUnidadModal={() => setShowUnidadModal(true)}
          onOpenConductorModal={() => setShowConductorModal(true)}
          onOpenRetencionesModal={(valoresVista, sucursalActiva) => {
            setModalRetencionesInfo({ valoresVista, sucursalActiva });
            setShowRetencionesModal(true);
          }}
        />
      </div>

      {/* ── MODALES ── */}
      {showUnidadModal && (
        <DespachoCambiarUnidadModal
          buses={buses}
          currentId={detailData?.unidad?.id || ''}
          onChange={handleCambiarUnidad}
          cambiando={cambiando}
          onClose={() => setShowUnidadModal(false)}
          viajeDesc={viajeDesc}
          despachosCount={detailData?.despachos_viaje?.length || 0}
        />
      )}

      {showConductorModal && (
        <DespachoCambiarTripulacionModal
          personal={personal}
          currentChoferId={detailData?.conductor?.id || ''}
          currentAuxiliarId={detailData?.auxiliar?.id || ''}
          onSave={handleCambiarConductor}
          cambiando={cambiando}
          onClose={() => setShowConductorModal(false)}
          viajeDesc={viajeDesc}
        />
      )}

      {showRetencionesModal && (
        <DespachoRetencionesModal
          valores={detailData?.valores}
          valoresVista={modalRetencionesInfo?.valoresVista}
          sucursalActual={modalRetencionesInfo?.sucursalActiva || detailData?.sucursal_actual}
          deudas={detailData?.deudas_pendientes}
          unidad={detailData?.unidad}
          onClose={() => {
            setShowRetencionesModal(false);
            setModalRetencionesInfo(null);
          }}
          viajeDesc={viajeDesc}
        />
      )}
    </div>
  );
};

export default DespachoViajesPage;