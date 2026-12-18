import React, { useState, useEffect, useMemo, useCallback } from 'react';
import { useNavigate } from 'react-router-dom';
import { dialog } from '../../components/common/dialog/dialog';
import toast from 'react-hot-toast';
import { cobrosService } from '../../services/cobros.service';
import { PagoDeudaModal } from '../../components/common/PagoDeudaModal';
import { DateRangePicker } from '../../components/common/DateRangePicker';
import { useAuth } from '../../hooks/useAuth';
import { api } from '../../config/axios';
import { SearchableSelect } from '../../components/common/SearchableSelect';
import { ConceptosCuotaAdminModal } from './ConceptosCuotaAdminModal';
import { buildPdfUrl } from '../../utils/pdfUrlUtils';

const MESES = [
  { value: '01', label: 'Enero' },
  { value: '02', label: 'Febrero' },
  { value: '03', label: 'Marzo' },
  { value: '04', label: 'Abril' },
  { value: '05', label: 'Mayo' },
  { value: '06', label: 'Junio' },
  { value: '07', label: 'Julio' },
  { value: '08', label: 'Agosto' },
  { value: '09', label: 'Septiembre' },
  { value: '10', label: 'Octubre' },
  { value: '11', label: 'Noviembre' },
  { value: '12', label: 'Diciembre' },
];

const formatCurrency = (v) => `$${parseFloat(v || 0).toFixed(2)}`;

const formatFecha = (f) => {
  if (!f || f === '0000-00-00' || String(f).startsWith('0000-00-00')) return '-';
  try {
    const d = new Date(f);
    if (isNaN(d.getTime())) return String(f);
    return d.toLocaleDateString('es-EC', { day: '2-digit', month: '2-digit', year: 'numeric' });
  } catch {
    return String(f);
  }
};

export const CuotaAdminPage = () => {
  const navigate = useNavigate();
  const { user } = useAuth();
  const esSuperAdmin = parseInt(user?.rol_usuario ?? user?.rol ?? 0, 10) === 5;
  // ── Estados de Datos y Paginación ───────────────────────────
  const [data, setData] = useState([]);
  const [total, setTotal] = useState(0);
  const [totales, setTotales] = useState(null);
  const [loading, setLoading] = useState(false);
  const [page, setPage] = useState(1);
  const [pageSize, setPageSize] = useState(25);

  // ── Filtros ──────────────────────────────────────────────────
  const [fechaDesde, setFechaDesde] = useState('');
  const [fechaHasta, setFechaHasta] = useState('');
  const [filtroEstado, setFiltroEstado] = useState('todos'); // 'todos' | 'pendiente' | 'parcial' | 'pagado' | 'anulado'
  const [searchTerm, setSearchTerm] = useState('');

  // ── Oficina / agencia / sucursal ─────────────────────────────
  const esAdministrador = [1, 5].includes(parseInt(user?.rol_usuario ?? user?.rol ?? 0, 10));
  const [sucursales, setSucursales] = useState([]);
  const [idSucursal, setIdSucursal] = useState('');

  // ── Conceptos (categorías) de la cuota administrativa ────────
  const [conceptos, setConceptos] = useState([]);
  const [conceptoSel, setConceptoSel] = useState('');
  const [filtroConcepto, setFiltroConcepto] = useState('');
  const [showConceptosModal, setShowConceptosModal] = useState(false);

  // ── Modales ──────────────────────────────────────────────────
  const [showGenerarModal, setShowGenerarModal] = useState(false);
  const [cuotaSeleccionada, setCuotaSeleccionada] = useState(null);

  // ── Formulario Generación Masiva ─────────────────────────────
  const now = useMemo(() => new Date(), []);
  const [mesGen, setMesGen] = useState(String(now.getMonth() + 1).padStart(2, '0'));
  const [anioGen, setAnioGen] = useState(String(now.getFullYear()));
  const [valorGen, setValorGen] = useState('700.00');
  const [generando, setGenerando] = useState(false);

  // ── Generación Individual ────────────────────────────────────
  const [modoGen, setModoGen] = useState('masivo'); // 'masivo' | 'individual'
  const [socios, setSocios] = useState([]);
  const [loadingSocios, setLoadingSocios] = useState(false);
  const [socioGen, setSocioGen] = useState('');
  const [busquedaSocio, setBusquedaSocio] = useState('');

  // ── Estado de la cuota del periodo seleccionado ──────────────
  const [estadoPeriodo, setEstadoPeriodo] = useState({ loading: false, data: [], resumen: null, error: null });

  const socioSeleccionado = useMemo(
    () => socios.find((s) => String(s.id_socio) === String(socioGen)) || null,
    [socios, socioGen]
  );

  const sociosFiltrados = useMemo(() => {
    const s = busquedaSocio.trim().toLowerCase();
    if (!s) return socios;
    return socios.filter((item) => {
      const nombre = (item.socio_nombre || '').toLowerCase();
      const cedula = String(item.socio_cedula || '').toLowerCase();
      const discos = String(item.discos || '').toLowerCase();
      return nombre.includes(s) || cedula.includes(s) || discos.includes(s);
    });
  }, [socios, busquedaSocio]);

  const estadoPorSocio = useMemo(() => {
    const mapa = new Map();
    (estadoPeriodo.data || []).forEach((s) => mapa.set(String(s.id_socio), s));
    return mapa;
  }, [estadoPeriodo.data]);

  const socioEstado = useMemo(
    () => (socioGen ? estadoPorSocio.get(String(socioGen)) || null : null),
    [estadoPorSocio, socioGen]
  );

  const pendientesPeriodo = useMemo(
    () => (estadoPeriodo.data || []).filter((s) => !s.ya_generada),
    [estadoPeriodo.data]
  );

  const cargarSocios = useCallback(async () => {
    setLoadingSocios(true);
    try {
      const res = await cobrosService.listarSociosCuotaAdmin();
      if (res.success) setSocios(res.data || []);
      else toast.error(res.message || 'No se pudieron cargar los socios');
    } catch {
      toast.error('Error al cargar socios');
    } finally {
      setLoadingSocios(false);
    }
  }, []);

  const cargarConceptos = useCallback(async () => {
    const res = await cobrosService.listarConceptosCuotaAdmin();
    if (res.success) {
      setConceptos(res.data || []);
      if (res.aviso) toast(res.aviso, { icon: '⚠️', duration: 8000 });
    } else {
      // Si el servidor todavía no tiene el módulo desplegado no se interrumpe
      // la pantalla: se trabaja con el valor manual de la cuota.
      console.warn('Conceptos de la cuota no disponibles:', res.message);
      setConceptos([]);
    }
    return res;
  }, []);

  useEffect(() => { cargarConceptos(); }, [cargarConceptos]);

  useEffect(() => {
    if (!esAdministrador) return;
    let vigente = true;
    api.get('/sucursal/sucursalListar')
      .then(({ data }) => {
        if (!vigente) return;
        const lista = data?.data || data || [];
        setSucursales(Array.isArray(lista) ? lista : []);
      })
      .catch(() => {});
    return () => { vigente = false; };
  }, [esAdministrador]);

  const cargarEstadoPeriodo = useCallback(async (mes, anio) => {
    setEstadoPeriodo((prev) => ({ ...prev, loading: true, error: null }));
    try {
      const res = await cobrosService.estadoCuotaAdmin({ mes, anio });
      if (res.success) {
        setEstadoPeriodo({ loading: false, data: res.data || [], resumen: res.resumen || null, error: null });
      } else {
        setEstadoPeriodo({ loading: false, data: [], resumen: null, error: res.message || 'No se pudo consultar el periodo' });
      }
    } catch {
      setEstadoPeriodo({ loading: false, data: [], resumen: null, error: 'Error al consultar el periodo' });
    }
  }, []);

  useEffect(() => {
    if (!showGenerarModal) return;
    cargarEstadoPeriodo(mesGen, anioGen);
  }, [showGenerarModal, mesGen, anioGen, cargarEstadoPeriodo]);

  const abrirGenerarModal = () => {
    setShowGenerarModal(true);
    setEstadoPeriodo({ loading: true, data: [], resumen: null, error: null });
    if (socios.length === 0) cargarSocios();
  };

  const years = useMemo(() => {
    return Array.from({ length: 5 }, (_, i) => String(now.getFullYear() - 2 + i));
  }, [now]);

  const mesGenLabel = useMemo(
    () => MESES.find((m) => m.value === mesGen)?.label || mesGen,
    [mesGen]
  );

  // ── Conceptos (categorías) disponibles ───────────────────────
  const conceptosActivos = useMemo(() => conceptos.filter((c) => c.activo !== false), [conceptos]);

  const conceptoSelObj = useMemo(
    () => conceptosActivos.find((c) => String(c.id_concepto_cuota) === String(conceptoSel)) || null,
    [conceptosActivos, conceptoSel]
  );

  // Los rubros distintos de «Cuota administrativa» (Llantas, Ayudas, Cuotas...)
  // se cargan como cargos adicionales: masivos o por bus, sin bloquearse
  // porque el socio ya tenga la cuota del mes.
  const esCargoExtra = Boolean(conceptoSelObj)
    && !/^cuota\s+administrativa$/i.test(String(conceptoSelObj.nombre_concepto || '').trim());

  useEffect(() => {
    if (conceptosActivos.length === 0) return;
    setConceptoSel((prev) => {
      if (prev && conceptosActivos.some((c) => String(c.id_concepto_cuota) === String(prev))) return prev;
      const admin = conceptosActivos.find((c) => /^cuota\s+administrativa$/i.test(String(c.nombre_concepto || '').trim()));
      return admin ? String(admin.id_concepto_cuota) : '';
    });
  }, [conceptosActivos]);

  const valorCuotaFinal = parseFloat(valorGen) || 0;

  // ── Cargar Listado de Cuotas ─────────────────────────────────
  const loadData = useCallback(async () => {
    setLoading(true);
    try {
      const params = {
        limit: pageSize,
        page,
        id_tipo_deuda: 3, // Cuota administrativa
      };
      if (filtroEstado && filtroEstado !== 'todos') {
        params.estado = filtroEstado;
      }
      if (fechaDesde && fechaHasta) {
        params.fecha_desde = fechaDesde;
        params.fecha_hasta = fechaHasta;
      }
      if (idSucursal) {
        params.id_sucursal = idSucursal;
      }
      if (filtroConcepto) {
        params.id_concepto_cuota = filtroConcepto;
      }

      const res = await cobrosService.listarDeudas(params);
      if (res.success) {
        // El backend ya separa deudas tipo CUOTA_ADMIN de los cobros de
        // despacho; aquí solo se descartan conceptos de despacho.
        const cuotasAdmin = (res.data || []).filter((item) => {
          const c = (item.concepto || '').toUpperCase();
          const t = (item.tipo_nombre || '').toUpperCase();
          const o = (item.observacion || '').toUpperCase();
          return !(c.includes('DESPACHO') || t.includes('DESPACHO') || o.includes('DESPACHO'));
        });
        setData(cuotasAdmin);
        setTotal(res.total || cuotasAdmin.length);
        setTotales(res.totales || null);
      } else {
        toast.error(res.message || 'Error al cargar cuotas');
      }
    } catch {
      toast.error('Error al conectar con el servidor');
    } finally {
      setLoading(false);
    }
  }, [page, pageSize, filtroEstado, fechaDesde, fechaHasta, idSucursal, filtroConcepto]);

  useEffect(() => {
    loadData();
  }, [loadData]);

  // ── Reporte imprimible (PDF por oficina) ─────────────────────
  const imprimirReporte = useCallback(() => {
    const params = new URLSearchParams();
    params.set('id_sucursal', idSucursal || '');
    if (fechaDesde) params.set('fecha_desde', fechaDesde);
    if (fechaHasta) params.set('fecha_hasta', fechaHasta);
    if (filtroEstado && filtroEstado !== 'todos') params.set('estado', filtroEstado);
    if (filtroConcepto) params.set('id_concepto_cuota', filtroConcepto);
    window.open(buildPdfUrl(`/php/pdfCuotasAdministrativas.php?${params.toString()}`), '_blank', 'noopener');
  }, [idSucursal, fechaDesde, fechaHasta, filtroEstado, filtroConcepto]);

  // ── Filtrado rápido en memoria por texto y exclusión estricta ──
  const filteredData = useMemo(() => {
    const list = data.filter((item) => {
      const c = (item.concepto || '').toUpperCase();
      const t = (item.tipo_nombre || '').toUpperCase();
      const o = (item.observacion || '').toUpperCase();
      if (c.includes('DESPACHO') || t.includes('DESPACHO') || o.includes('DESPACHO')) return false;
      return true;
    });

    if (!searchTerm.trim()) return list;
    const s = searchTerm.toLowerCase().trim();
    return list.filter((item) => {
      const socio = (item.socio_nombre || '').toLowerCase();
      const bus = String(item.disco_buses || '').toLowerCase();
      const concepto = (item.concepto || '').toLowerCase();
      const observacion = (item.observacion || '').toLowerCase();
      return socio.includes(s) || bus.includes(s) || concepto.includes(s) || observacion.includes(s);
    });
  }, [data, searchTerm]);

  // ── Métricas de resumen ──────────────────────────────────────
  const metrics = useMemo(() => {
    // Los totales del servidor cubren todos los registros del filtro, no solo
    // la página visible (25 de 33), así que los KPI no se quedan cortos.
    if (totales) {
      return {
        emitido: parseFloat(totales.emitido || 0),
        pagado: parseFloat(totales.pagado || 0),
        pendiente: parseFloat(totales.pendiente || 0),
      };
    }

    let emitido = 0;
    let pagado = 0;
    let pendiente = 0;

    filteredData.forEach((d) => {
      if (d.estado !== 'anulado') {
        emitido += parseFloat(d.valor_original || 0);
        pagado += parseFloat(d.valor_pagado || 0);
        pendiente += parseFloat(d.saldo_pendiente || 0);
      }
    });

    return { emitido, pagado, pendiente };
  }, [filteredData, totales]);

  // ── Generar Cuota (masiva o individual) ──────────────────────
  const handleGenerarCuota = async (e) => {
    e?.preventDefault();
    const mesObj = MESES.find((m) => m.value === mesGen);
    const esIndividual = modoGen === 'individual';
    const esCargoExtra = Boolean(conceptoSelObj)
      && !/^cuota\s+administrativa$/i.test(String(conceptoSelObj.nombre_concepto || '').trim());
    const rubroNombre = conceptoSelObj?.nombre_concepto || 'Cuota administrativa';

    if (esIndividual && !socioSeleccionado) {
      toast.error('Seleccione un socio para generar el cargo');
      return;
    }
    if (!esCargoExtra && !esIndividual && estadoPeriodo.resumen && pendientesPeriodo.length === 0) {
      toast('Todos los socios ya tienen la cuota de este periodo', { icon: 'ℹ️' });
      return;
    }
    if (!esCargoExtra && esIndividual && socioEstado?.ya_generada) {
      toast('El socio ya tiene la cuota de este periodo', { icon: 'ℹ️' });
      return;
    }
    if (esCargoExtra && !esIndividual && socios.length === 0) {
      toast.error('No hay socios activos para cargar el rubro');
      return;
    }

    const detalleDestino = esIndividual
      ? `<b>Socio:</b> ${socioSeleccionado.socio_nombre || 'Socio'}${socioSeleccionado.socio_cedula ? ` (${socioSeleccionado.socio_cedula})` : ''}<br>
         <b>Bus:</b> ${socioSeleccionado.discos || 'Sin disco'}<br>`
      : (esCargoExtra
        ? `Se generará el cargo <b>${rubroNombre}</b> para <b>${socios.length}</b> socio(s) activo(s).<br><br>`
        : `Se generará una deuda automática para <b>${pendientesPeriodo.length}</b> socio(s) que aún no tienen la cuota de este periodo.<br><br>`);

    const confirm = await dialog.fire({
      title: esIndividual
        ? (esCargoExtra ? `¿Generar cargo individual de ${rubroNombre}?` : '¿Generar cuota administrativa individual?')
        : (esCargoExtra ? `¿Generar cargo masivo de ${rubroNombre}?` : '¿Generar cuota administrativa mensual?'),
      html: `
        <div style="text-align:left; font-size:13px; line-height:1.6;">
          ${detalleDestino}
          <b>Rubro:</b> ${rubroNombre}<br>
          <b>Periodo:</b> ${mesObj?.label} ${anioGen}<br>
          <b>Valor:</b> $${valorCuotaFinal.toFixed(2)}<br>
        </div>
      `,
      icon: 'question',
      showCancelButton: true,
      confirmButtonColor: '#2563eb',
      cancelButtonColor: '#64748b',
      confirmButtonText: '<i class="fas fa-check-circle mr-1"></i> Sí, generar',
      cancelButtonText: 'Cancelar',
    });
    if (!confirm.isConfirmed) return;

    setGenerando(true);
    try {
      const payload = {
        mes: mesGen,
        anio: anioGen,
        valor: valorCuotaFinal.toFixed(2),
        concepto: esCargoExtra
          ? `${rubroNombre} ${mesObj?.label} ${anioGen}`
          : `Cuota administrativa ${mesObj?.label} ${anioGen}`,
        cargo_extra: esCargoExtra ? 1 : 0,
      };
      if (conceptoSel) {
        payload.id_concepto_cuota = Number(conceptoSel);
      }
      if (esIndividual) payload.id_socio = socioSeleccionado.id_socio;

      const res = await cobrosService.generarCuotaMensual(payload);
      if (res.success) {
        const d = res.data || {};
        dialog.fire({
          title: esIndividual
            ? (res.ya_existia ? 'La cuota ya existía' : (esCargoExtra ? 'Cargo generado' : 'Cuota Individual Generada'))
            : (d.fallidos
              ? 'Generado con Observaciones'
              : ((d.insertados || 0) === 0 ? (esCargoExtra ? 'Sin cargos nuevos' : 'Sin cuotas nuevas') : (esCargoExtra ? 'Cargos Generados con Éxito' : 'Cuotas Generadas con Éxito'))),
          html: esIndividual
            ? (res.message || (esCargoExtra ? 'Cargo generado correctamente.' : 'Cuota generada correctamente.'))
            : (esCargoExtra
              ? `Se registraron <b>${d.insertados || 0}</b> cargo(s) de <b>${rubroNombre}</b> de un total de <b>${d.total_socios || 0}</b> socios activos.`
              : ((d.insertados || 0) === 0 && (d.omitidos || 0) > 0
                ? `Los <b>${d.total_socios || 0}</b> socios activos ya tenían la cuota del periodo. No se generó ninguna deuda nueva.`
                : `Se registraron <b>${d.insertados || 0}</b> cuotas administrativas de un total de <b>${d.total_socios || 0}</b> socios activos.`))
              + (!esCargoExtra && d.omitidos ? `<br><span style="color:#64748b;">Omitidas (ya existían): <b>${d.omitidos}</b></span>` : '')
              + (d.fallidos ? `<br><span style="color:#dc2626;">Con error: <b>${d.fallidos}</b></span>` : ''),
          icon: res.ya_existia || (d.insertados === 0 && !d.fallidos) ? 'info' : (d.fallidos ? 'warning' : 'success'),
          confirmButtonColor: '#2563eb',
        });
        setShowGenerarModal(false);
        loadData();
        cargarEstadoPeriodo(mesGen, anioGen);
      } else {
        dialog.fire({ title: 'Error', text: res.message || 'No se pudo generar', icon: 'error' });
      }
    } catch (err) {
      dialog.fire({ title: 'Error', text: err.message || 'Error de conexión', icon: 'error' });
    } finally {
      setGenerando(false);
    }
  };

  // ── Anular Cuota ─────────────────────────────────────────────
  const handleAnular = async (item) => {
    const { value: motivo } = await dialog.fire({
      title: '¿Anular cuota administrativa?',
      html: `¿Está seguro de anular la cuota de <b>${item.socio_nombre}</b> (Bus ${item.disco_buses}) por <b>${formatCurrency(item.saldo_pendiente)}</b>?`,
      input: 'text',
      inputPlaceholder: 'Ingrese el motivo de anulación...',
      icon: 'warning',
      showCancelButton: true,
      confirmButtonColor: '#dc2626',
      cancelButtonColor: '#64748b',
      confirmButtonText: 'Sí, anular',
      cancelButtonText: 'Cancelar',
      inputValidator: (value) => {
        if (!value || !value.trim()) return 'Debe ingresar un motivo para la anulación';
      },
    });

    if (!motivo) return;

    try {
      const res = await cobrosService.anularDeuda({ id_deuda: item.id_deuda, motivo: motivo.trim() });
      if (res.success) {
        toast.success('Cuota administrativa anulada');
        loadData();
      } else {
        toast.error(res.message || 'Error al anular cuota');
      }
    } catch {
      toast.error('Error al anular la cuota');
    }
  };

  // ── Eliminar definitivamente (solo Super Administrador) ──────
  const handleEliminar = async (item) => {
    const { value: motivo } = await dialog.fire({
      title: '¿Eliminar el cargo definitivamente?',
      html: `<div style="text-align:left;font-size:13px">
        <p>Se eliminará <b>${item.concepto}</b> de <b>${item.socio_nombre || 'el socio'}</b> (Bus ${item.disco_buses || '-'}) por <b>${formatCurrency(item.valor_original)}</b>.</p>
        <ul style="margin:8px 0 0 16px;padding:0">
          <li>Se quitarán sus retenciones de <b>todos los despachos</b> y se recalculará lo retenido.</li>
          <li>Se anularán las promesas de pago ligadas.</li>
          <li>No volverá a generarse en el despacho del periodo.</li>
        </ul>
      </div>`,
      input: 'textarea',
      inputPlaceholder: 'Motivo de la eliminación (obligatorio)...',
      icon: 'warning',
      showCancelButton: true,
      confirmButtonColor: '#dc2626',
      cancelButtonColor: '#64748b',
      confirmButtonText: 'Sí, eliminar',
      cancelButtonText: 'Cancelar',
      inputValidator: (value) => {
        if (!value || value.trim().length < 5) return 'Ingrese un motivo de al menos 5 caracteres';
      },
    });

    if (!motivo) return;

    try {
      const res = await cobrosService.eliminarCargo({
        id_deuda: item.id_deuda,
        fuente: item.fuente || 'deuda',
        motivo: motivo.trim(),
      });
      if (res.success) {
        toast.success(res.message || 'Cargo eliminado correctamente');
        loadData();
      } else {
        toast.error(res.message || 'Error al eliminar el cargo');
      }
    } catch {
      toast.error('Error al eliminar el cargo');
    }
  };

  // ── Registrar Pago Manual ────────────────────────────────────
  const handleAbrirPago = (item) => {
    setCuotaSeleccionada(item);
  };

  const handleCrearPromesa = (item) => {
    navigate('/promesas-pago', { state: { crearPara: item } });
  };

  const getEstadoBadge = (estado) => {
    switch (estado?.toLowerCase()) {
      case 'pagado':
        return (
          <span className="bg-emerald-50 text-emerald-700 text-[10px] font-bold px-2.5 py-0.5 rounded-full border border-emerald-200 inline-flex items-center gap-1">
            <i className="fas fa-check-circle text-[9px]" /> Pagado
          </span>
        );
      case 'parcial':
        return (
          <span className="bg-amber-50 text-amber-700 text-[10px] font-bold px-2.5 py-0.5 rounded-full border border-amber-200 inline-flex items-center gap-1">
            <i className="fas fa-clock text-[9px]" /> Parcial
          </span>
        );
      case 'anulado':
        return (
          <span className="bg-slate-100 text-slate-500 text-[10px] font-bold px-2.5 py-0.5 rounded-full border border-slate-200 inline-flex items-center gap-1">
            <i className="fas fa-ban text-[9px]" /> Anulado
          </span>
        );
      default:
        return (
          <span className="bg-rose-50 text-rose-700 text-[10px] font-bold px-2.5 py-0.5 rounded-full border border-rose-200 inline-flex items-center gap-1">
            <i className="fas fa-exclamation-circle text-[9px]" /> Pendiente
          </span>
        );
    }
  };

  const bloquearGeneracion = generando
    || !(parseFloat(valorGen) > 0)
    || (esCargoExtra
      ? (modoGen === 'individual'
        ? !socioGen
        : (loadingSocios || socios.length === 0))
      : (estadoPeriodo.loading
        || !estadoPeriodo.resumen
        || (modoGen === 'individual'
          ? (!socioGen || !!socioEstado?.ya_generada)
          : pendientesPeriodo.length === 0)));

  return (
    <div className="flex flex-col h-full bg-slate-50/50 overflow-hidden font-sans">
      {/* ═══════════════════════════════════════════════════════════
          HEADER SUPERIOR
      ═══════════════════════════════════════════════════════════ */}
      <header className="shrink-0 bg-white border-b border-slate-200 shadow-sm z-20">
        {/* ── Fila 1: título + acciones ── */}
        <div className="flex flex-wrap items-center justify-between gap-3 px-6 py-3">
          <div className="flex items-center gap-3">
            <div className="w-9 h-9 rounded-xl bg-blue-50 text-blue-600 border border-blue-200 flex items-center justify-center shadow-sm">
              <i className="fas fa-calendar-check text-base" />
            </div>
            <div>
              <div className="flex items-center gap-2">
                <h1 className="text-base font-extrabold text-slate-800 tracking-tight">
                  Cuotas Administrativas
                </h1>
                <span className="bg-blue-50 text-blue-700 text-[11px] font-bold px-2 py-0.5 rounded-full border border-blue-200">
                  {total} registros
                </span>
              </div>
              <p className="text-[11px] text-slate-500 font-medium">
                Emisión, consulta y recaudación de cuotas administrativas de socios
              </p>
            </div>
          </div>

          <div className="flex items-center gap-2">
            {/* Acciones secundarias agrupadas (solo iconos) */}
            <div className="flex items-center gap-0.5 p-0.5 bg-slate-50 border border-slate-200 rounded-xl">
              <button
                type="button"
                onClick={loadData}
                disabled={loading}
                className="w-8 h-8 rounded-lg text-slate-500 hover:text-slate-800 hover:bg-white transition-all flex items-center justify-center active:scale-95 disabled:opacity-50"
                title="Actualizar tabla"
              >
                <i className={`fas fa-sync-alt text-xs ${loading ? 'fa-spin' : ''}`} />
              </button>

              <button
                type="button"
                onClick={() => navigate('/promesas-pago')}
                className="w-8 h-8 rounded-lg text-blue-600 hover:text-blue-800 hover:bg-white transition-all flex items-center justify-center active:scale-95"
                title="Promesas de pago"
              >
                <i className="fas fa-calendar-check text-xs" />
              </button>

              <button
                type="button"
                onClick={() => setShowConceptosModal(true)}
                className="w-8 h-8 rounded-lg text-emerald-600 hover:text-emerald-800 hover:bg-white transition-all flex items-center justify-center active:scale-95"
                title="Conceptos de la cuota (crear y editar)"
              >
                <i className="fas fa-list-check text-xs" />
              </button>

              <button
                type="button"
                onClick={imprimirReporte}
                className="w-8 h-8 rounded-lg text-slate-600 hover:text-slate-900 hover:bg-white transition-all flex items-center justify-center active:scale-95"
                title="Imprimir reporte por oficina"
              >
                <i className="fas fa-print text-xs" />
              </button>
            </div>

            <button
              type="button"
              onClick={abrirGenerarModal}
              className="h-9 px-4 bg-blue-600 hover:bg-blue-700 text-white rounded-xl text-xs font-bold flex items-center gap-2 transition-all shadow-sm active:scale-95"
            >
              <i className="fas fa-plus-circle" />
              <span>Generar Cuota</span>
            </button>
          </div>
        </div>

        {/* ── Fila 2: filtros ── */}
        <div className="bg-slate-50/80 px-6 py-2.5 border-t border-slate-200 grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-3 xl:grid-cols-6 gap-3 items-end">
          {/* 0. Oficina / Agencia / Sucursal */}
          <div className="w-full">
            <label className="block text-[10px] font-bold text-slate-500 uppercase tracking-wider mb-1">
              Oficina / Agencia
            </label>
            {esAdministrador ? (
              <SearchableSelect
                options={sucursales.map((s) => ({ value: String(s.id_sucursal), label: s.nombre_sucursal }))}
                value={idSucursal}
                onChange={(valor) => { setIdSucursal(valor || ''); setPage(1); }}
                placeholder="Todas las oficinas"
              />
            ) : (
              <div className="h-9 flex items-center px-3 text-xs font-semibold text-slate-600 bg-slate-100 border border-slate-200 rounded-xl">
                <i className="fas fa-building mr-2 text-slate-400" />
                Mi oficina
              </div>
            )}
          </div>

          {/* 1. Rango de Fechas Unificado */}
          <div className="w-full">
            <label className="block text-[10px] font-bold text-slate-500 uppercase tracking-wider mb-1">
              Rango de Fechas
            </label>
            <DateRangePicker
              startDate={fechaDesde}
              endDate={fechaHasta}
              onChange={({ startDateStr, endDateStr }) => {
                setFechaDesde(startDateStr || '');
                setFechaHasta(endDateStr || startDateStr || '');
              }}
              placeholder="Filtrar por fecha..."
            />
          </div>

          {/* 2. Filtro por Estado */}
          <div className="w-full">
            <label className="block text-[10px] font-bold text-slate-500 uppercase tracking-wider mb-1">
              Estado de Cuota
            </label>
            <select
              value={filtroEstado}
              onChange={(e) => {
                setFiltroEstado(e.target.value);
                setPage(1);
              }}
              className="w-full h-9 px-3 text-xs bg-white border border-slate-200 rounded-xl focus:ring-2 focus:ring-blue-500/20 focus:border-blue-500 text-slate-700 font-semibold"
            >
              <option value="todos">Todos los estados</option>
              <option value="pendiente">Pendientes</option>
              <option value="parcial">Parciales</option>
              <option value="pagado">Pagados</option>
              <option value="anulado">Anulados</option>
            </select>
          </div>

          {/* 2b. Concepto (categoría de la cuota) */}
          <div className="w-full">
            <label className="block text-[10px] font-bold text-slate-500 uppercase tracking-wider mb-1">
              Concepto
            </label>
            <select
              value={filtroConcepto}
              onChange={(e) => { setFiltroConcepto(e.target.value); setPage(1); }}
              className="w-full h-9 px-3 text-xs bg-white border border-slate-200 rounded-xl focus:ring-2 focus:ring-blue-500/20 focus:border-blue-500 text-slate-700 font-semibold"
            >
              <option value="">Todos los conceptos</option>
              {conceptosActivos.map((c) => (
                <option key={c.id_concepto_cuota} value={c.id_concepto_cuota}>{c.nombre_concepto}</option>
              ))}
            </select>
          </div>

          {/* 3. Buscador por Texto */}
          <div className="w-full">
            <label className="block text-[10px] font-bold text-slate-500 uppercase tracking-wider mb-1">
              Búsqueda Rápida
            </label>
            <div className="relative">
              <i className="fas fa-search absolute left-3 top-1/2 -translate-y-1/2 text-slate-400 text-xs" />
              <input
                type="text"
                value={searchTerm}
                onChange={(e) => setSearchTerm(e.target.value)}
                placeholder="Buscar socio, bus, concepto..."
                className="w-full h-9 pl-9 pr-3 text-xs bg-white border border-slate-200 rounded-xl focus:ring-2 focus:ring-blue-500/20 focus:border-blue-500 transition-all font-medium"
              />
            </div>
          </div>

          {/* 4. Botón Limpiar Filtros */}
          <div className="w-full flex items-center gap-2">
            <button
              type="button"
              onClick={() => {
                setFechaDesde('');
                setFechaHasta('');
                setFiltroEstado('todos');
                setSearchTerm('');
                setIdSucursal('');
                setFiltroConcepto('');
                setPage(1);
              }}
              className="h-9 w-full text-xs font-bold text-slate-600 bg-white hover:bg-slate-100 rounded-xl border border-slate-200 transition-all flex items-center justify-center gap-1.5 shadow-xs"
            >
              <i className="fas fa-undo text-[10px] text-slate-400" />
              <span>Limpiar Filtros</span>
            </button>
          </div>
        </div>
      </header>

      {/* ═══════════════════════════════════════════════════════════
          CUERPO PRINCIPAL: MÉTRICAS Y TABLA DE CUOTAS
      ═══════════════════════════════════════════════════════════ */}
      <main className="flex-1 overflow-y-auto p-6 space-y-4">
        {/* Tarjetas KPI de Resumen */}
        <div className="grid grid-cols-1 sm:grid-cols-3 gap-4">
          <div className="bg-white rounded-2xl p-4 border border-slate-200 shadow-sm flex items-center justify-between">
            <div>
              <p className="text-[10px] uppercase font-bold tracking-wider text-slate-500">Total Emitido</p>
              <p className="text-xl font-black font-mono text-blue-700 mt-1">{formatCurrency(metrics.emitido)}</p>
            </div>
            <div className="w-10 h-10 rounded-xl bg-blue-50 text-blue-600 flex items-center justify-center text-base">
              <i className="fas fa-file-invoice-dollar" />
            </div>
          </div>

          <div className="bg-white rounded-2xl p-4 border border-slate-200 shadow-sm flex items-center justify-between">
            <div>
              <p className="text-[10px] uppercase font-bold tracking-wider text-slate-500">Total Recaudado / Pagado</p>
              <p className="text-xl font-black font-mono text-emerald-600 mt-1">{formatCurrency(metrics.pagado)}</p>
            </div>
            <div className="w-10 h-10 rounded-xl bg-emerald-50 text-emerald-600 flex items-center justify-center text-base">
              <i className="fas fa-check-double" />
            </div>
          </div>

          <div className="bg-white rounded-2xl p-4 border border-slate-200 shadow-sm flex items-center justify-between">
            <div>
              <p className="text-[10px] uppercase font-bold tracking-wider text-slate-500">Saldo Pendiente</p>
              <p className="text-xl font-black font-mono text-rose-600 mt-1">{formatCurrency(metrics.pendiente)}</p>
            </div>
            <div className="w-10 h-10 rounded-xl bg-rose-50 text-rose-600 flex items-center justify-center text-base">
              <i className="fas fa-hand-holding-usd" />
            </div>
          </div>
        </div>

        {/* Tabla de Cuotas Administrativas */}
        <div className="bg-white rounded-2xl border border-slate-200 shadow-sm overflow-hidden flex flex-col">
          <div className="overflow-x-auto">
            <table className="w-full text-xs">
              <thead>
                <tr className="bg-slate-50 border-b border-slate-200 text-slate-500 text-[10px] font-black uppercase tracking-wider">
                  <th className="px-4 py-3 text-center w-12">#</th>
                  <th className="px-4 py-3 text-center w-28">Fecha Emisión</th>
                  <th className="px-4 py-3 text-left">Socio Asignado</th>
                  <th className="px-4 py-3 text-center w-24">Bus / Disco</th>
                  <th className="px-4 py-3 text-left">Concepto</th>
                  <th className="px-4 py-3 text-right w-24">Valor Cuota</th>
                  <th className="px-4 py-3 text-right w-24">Valor Pagado</th>
                  <th className="px-4 py-3 text-right w-28">Saldo Pendiente</th>
                  <th className="px-4 py-3 text-center w-28">Estado</th>
                  <th className="px-4 py-3 text-center w-56">Acciones</th>
                </tr>
              </thead>
              <tbody className="divide-y divide-slate-100">
                {loading ? (
                  <tr>
                    <td colSpan={10} className="px-4 py-16 text-center text-slate-400">
                      <i className="fas fa-circle-notch fa-spin text-2xl text-blue-600 mb-2" />
                      <p className="text-xs font-semibold">Cargando cuotas administrativas...</p>
                    </td>
                  </tr>
                ) : filteredData.length === 0 ? (
                  <tr>
                    <td colSpan={10} className="px-4 py-16 text-center text-slate-400">
                      <div className="w-14 h-14 rounded-2xl bg-slate-50 border border-slate-200 flex items-center justify-center text-slate-300 mx-auto mb-3">
                        <i className="fas fa-calendar-times text-2xl" />
                      </div>
                      <p className="text-sm font-bold text-slate-600">No se encontraron cuotas administrativas</p>
                      <p className="text-xs text-slate-400 mt-1 max-w-sm mx-auto">
                        No hay registros para los filtros seleccionados. Puede generar una nueva cuota con el botón superior.
                      </p>
                    </td>
                  </tr>
                ) : (
                  filteredData.map((item, idx) => (
                    <tr key={`${item.fuente || 'item'}-${item.id_deuda}-${idx}`} className="hover:bg-slate-50/80 transition-colors">
                      <td className="px-4 py-3 text-center text-slate-400 font-mono text-[11px]">
                        {(page - 1) * pageSize + idx + 1}
                      </td>
                      <td className="px-4 py-3 text-center text-slate-600 font-mono text-[11px]">
                        {formatFecha(item.fecha_creacion)}
                      </td>
                      <td className="px-4 py-3 font-bold text-slate-800">
                        <div className="truncate max-w-[220px]" title={item.socio_nombre}>
                          {item.socio_nombre || 'Sin socio asignado'}
                        </div>
                      </td>
                      <td className="px-4 py-3 text-center">
                        <span className="bg-blue-50 text-blue-700 font-black font-mono text-[11px] px-2.5 py-0.5 rounded-md border border-blue-200 shadow-xs">
                          {item.disco_buses ? `Bus ${item.disco_buses}` : '-'}
                        </span>
                        {item.oficina_nombre && (
                          <span className="block text-[9px] text-slate-400 font-semibold mt-0.5 truncate max-w-[130px] mx-auto" title={item.oficina_nombre}>
                            <i className="fas fa-building mr-1" />{item.oficina_nombre}
                          </span>
                        )}
                      </td>
                      <td className="px-4 py-3 text-slate-600 font-medium">
                        <div className="truncate max-w-[240px]" title={item.concepto}>
                          {item.concepto || 'Cuota administrativa'}
                        </div>
                        {item.concepto_categoria && (
                          <span className="inline-flex items-center gap-1 text-[9px] font-bold px-1.5 py-0.5 mt-1 rounded bg-emerald-50 text-emerald-700 border border-emerald-200">
                            <i className="fas fa-tag text-[8px]" />
                            {item.concepto_categoria}
                          </span>
                        )}
                        {item.observacion && (
                          <span className="text-[10px] text-slate-400 block truncate max-w-[240px]" title={item.observacion}>
                            {item.observacion}
                          </span>
                        )}
                      </td>
                      <td className="px-4 py-3 text-right font-black font-mono text-slate-800 text-[12px]">
                        {formatCurrency(item.valor_original)}
                      </td>
                      <td className="px-4 py-3 text-right font-black font-mono text-emerald-600 text-[12px]">
                        {formatCurrency(item.valor_pagado)}
                      </td>
                      <td className="px-4 py-3 text-right font-black font-mono text-rose-600 text-[12px]">
                        {formatCurrency(item.saldo_pendiente)}
                      </td>
                      <td className="px-4 py-3 text-center">
                        {getEstadoBadge(item.estado)}
                      </td>
                      <td className="px-4 py-3 text-center">
                        <div className="flex items-center justify-center gap-1.5">
                          {item.estado !== 'pagado' && item.estado !== 'anulado' && (
                            <>
                              <button
                                type="button"
                                onClick={() => handleCrearPromesa(item)}
                                className="h-7 px-2.5 text-[11px] font-bold text-blue-700 bg-blue-50 hover:bg-blue-100 border border-blue-200 rounded-lg flex items-center justify-center gap-1 transition-all shadow-xs"
                                title="Crear promesa de pago con fechas"
                              >
                                <i className="fas fa-calendar-check text-[10px]" />
                                <span>Promesa</span>
                              </button>

                              <button
                                type="button"
                                onClick={() => handleAbrirPago(item)}
                                className="h-7 px-2.5 text-[11px] font-bold text-emerald-700 bg-emerald-50 hover:bg-emerald-100 border border-emerald-200 rounded-lg flex items-center justify-center gap-1 transition-all shadow-xs"
                                title="Registrar pago en caja"
                              >
                                <i className="fas fa-hand-holding-usd text-[10px]" />
                                <span>Pagar</span>
                              </button>

                              <button
                                type="button"
                                onClick={() => handleAnular(item)}
                                className="w-7 h-7 text-xs font-bold text-rose-700 bg-rose-50 hover:bg-rose-100 border border-rose-200 rounded-lg flex items-center justify-center transition-all shadow-xs"
                                title="Anular Cuota"
                              >
                                <i className="fas fa-trash-alt text-[10px]" />
                              </button>
                            </>
                          )}

                          {/* Eliminar definitivamente: exclusivo del Super Administrador */}
                          {esSuperAdmin && item.estado !== 'anulado' && (
                            <button
                              type="button"
                              onClick={() => handleEliminar(item)}
                              className="w-7 h-7 text-xs font-bold text-white bg-rose-600 hover:bg-rose-700 border border-rose-700 rounded-lg flex items-center justify-center transition-all shadow-xs active:scale-95"
                              title="Eliminar definitivamente el cargo y sus retenciones en despachos (Super Administrador)"
                            >
                              <i className="fas fa-eraser text-[10px]" />
                            </button>
                          )}

                          {item.estado === 'anulado' && (
                            <span className="text-slate-300 text-xs">—</span>
                          )}
                          {item.estado === 'pagado' && !esSuperAdmin && (
                            <span className="text-slate-300 text-xs">—</span>
                          )}
                        </div>
                      </td>
                    </tr>
                  ))
                )}
              </tbody>
            </table>
          </div>

          {/* ── BARRA DE PAGINACIÓN ── */}
          <div className="bg-slate-50/80 px-6 py-3 border-t border-slate-200 flex flex-wrap items-center justify-between gap-3">
            <div className="text-xs text-slate-500 font-medium">
              Mostrando <b className="text-slate-700">{filteredData.length}</b> de <b className="text-slate-700">{total}</b> cuotas registradas
            </div>

            <div className="flex items-center gap-2">
              <select
                value={pageSize}
                onChange={(e) => {
                  setPageSize(Number(e.target.value));
                  setPage(1);
                }}
                className="h-8 px-2 text-xs bg-white border border-slate-200 rounded-lg text-slate-700 font-semibold"
              >
                <option value={10}>10 por pág.</option>
                <option value={25}>25 por pág.</option>
                <option value={50}>50 por pág.</option>
                <option value={100}>100 por pág.</option>
              </select>

              <button
                type="button"
                onClick={() => setPage((p) => Math.max(1, p - 1))}
                disabled={page <= 1 || loading}
                className="h-8 px-3 text-xs font-bold text-slate-700 bg-white hover:bg-slate-100 border border-slate-200 rounded-lg transition-all disabled:opacity-40"
              >
                <i className="fas fa-chevron-left mr-1 text-[10px]" /> Anterior
              </button>

              <span className="px-2 text-xs font-bold text-slate-700 font-mono">
                Pág. {page} de {Math.max(1, Math.ceil(total / pageSize))}
              </span>

              <button
                type="button"
                onClick={() => setPage((p) => p + 1)}
                disabled={page * pageSize >= total || loading}
                className="h-8 px-3 text-xs font-bold text-slate-700 bg-white hover:bg-slate-100 border border-slate-200 rounded-lg transition-all disabled:opacity-40"
              >
                Siguiente <i className="fas fa-chevron-right ml-1 text-[10px]" />
              </button>
            </div>
          </div>
        </div>
      </main>

      {/* ═══════════════════════════════════════════════════════════
          MODAL: GENERAR CUOTA MENSUAL
      ═══════════════════════════════════════════════════════════ */}
      {showGenerarModal && (
        <div
          className="fixed inset-0 z-50 flex items-center justify-center bg-slate-900/40 backdrop-blur-sm p-4 animate-in fade-in duration-150"
          onClick={() => setShowGenerarModal(false)}
        >
          <div
            className="bg-white rounded-2xl shadow-2xl w-full max-w-lg max-h-[92vh] overflow-y-auto border border-slate-200 animate-in zoom-in-95 duration-150"
            onClick={(e) => e.stopPropagation()}
          >
            <div className="bg-slate-50 px-6 py-4 flex items-center justify-between border-b border-slate-200">
              <div className="flex items-center gap-2.5">
                <div className="w-9 h-9 rounded-xl bg-blue-50 text-blue-600 border border-blue-200 flex items-center justify-center shadow-xs">
                  <i className="fas fa-calendar-plus text-sm" />
                </div>
                <div>
                  <h3 className="text-sm font-extrabold text-slate-800">
                    {esCargoExtra ? `Generar Cargo: ${conceptoSelObj?.nombre_concepto || ''}` : 'Generar Cuota Administrativa'}
                  </h3>
                  <p className="text-[11px] text-slate-500 font-medium">
                    {esCargoExtra
                      ? (modoGen === 'individual'
                        ? 'Cargo adicional para un socio/bus específico'
                        : 'Cargo adicional masivo para los socios activos')
                      : (modoGen === 'individual'
                        ? 'Emisión de cuota para un socio específico'
                        : 'Emisión masiva para los socios activos sin cuota del periodo')}
                  </p>
                </div>
              </div>
              <button
                type="button"
                onClick={() => setShowGenerarModal(false)}
                className="w-7 h-7 rounded-lg text-slate-400 hover:text-slate-600 hover:bg-slate-200/60 flex items-center justify-center transition-colors"
              >
                <i className="fas fa-times text-xs" />
              </button>
            </div>

            <form onSubmit={handleGenerarCuota} className="p-6 space-y-4">
              {/* Selector de modo: masivo / individual */}
              <div className="grid grid-cols-2 gap-1 p-1 bg-slate-100 rounded-xl">
                <button
                  type="button"
                  onClick={() => setModoGen('masivo')}
                  className={`h-9 rounded-lg text-xs font-bold flex items-center justify-center gap-1.5 transition-all ${
                    modoGen === 'masivo' ? 'bg-white text-blue-700 shadow-sm' : 'text-slate-500 hover:text-slate-700'
                  }`}
                >
                  <i className="fas fa-users text-[11px]" />
                  Masiva (todos)
                </button>
                <button
                  type="button"
                  onClick={() => setModoGen('individual')}
                  className={`h-9 rounded-lg text-xs font-bold flex items-center justify-center gap-1.5 transition-all ${
                    modoGen === 'individual' ? 'bg-white text-blue-700 shadow-sm' : 'text-slate-500 hover:text-slate-700'
                  }`}
                >
                  <i className="fas fa-user text-[11px]" />
                  Individual (por bus)
                </button>
              </div>

              {/* Estado del periodo seleccionado (solo aplica a la cuota mensual) */}
              {esCargoExtra ? (
                <div className="bg-blue-50 border border-blue-200 rounded-xl px-3.5 py-2.5 text-xs text-blue-800 font-medium leading-relaxed">
                  <i className="fas fa-info-circle text-blue-600 mr-1.5" />
                  Rubro adicional <b>{conceptoSelObj?.nombre_concepto}</b>: se carga a todos los socios o a un bus/socio puntual, aunque ya tenga la cuota del periodo. Referencia: {mesGenLabel} {anioGen}.
                </div>
              ) : (
              <div className="bg-slate-50 border border-slate-200 rounded-xl px-3.5 py-2.5">
                {estadoPeriodo.loading ? (
                  <div className="flex items-center gap-2 text-xs text-slate-500 font-medium">
                    <i className="fas fa-spinner fa-spin text-blue-600" />
                    Consultando cuotas de {mesGenLabel} {anioGen}...
                  </div>
                ) : estadoPeriodo.error ? (
                  <p className="text-xs text-rose-600 font-medium">
                    <i className="fas fa-exclamation-triangle mr-1.5" />{estadoPeriodo.error}
                  </p>
                ) : (
                  <div className="flex flex-wrap items-center justify-between gap-2 text-xs">
                    <span className="font-bold text-slate-700">
                      <i className="fas fa-calendar-day text-slate-400 mr-1.5" />
                      {mesGenLabel} {anioGen}
                    </span>
                    <span className="flex items-center gap-3 font-bold">
                      <span className="text-emerald-700">
                        <i className="fas fa-check-circle mr-1" />{estadoPeriodo.resumen?.generadas ?? 0} con cuota
                      </span>
                      <span className="text-amber-700">
                        <i className="fas fa-hourglass-half mr-1" />{estadoPeriodo.resumen?.pendientes ?? 0} pendientes
                      </span>
                    </span>
                  </div>
                )}
              </div>
              )}

              {modoGen === 'individual' ? (
                <div className="space-y-3">
                  <div>
                    <label className="block text-xs font-bold text-slate-700 mb-1">
                      Socio <span className="text-rose-500">*</span>
                    </label>
                    <div className="relative mb-2">
                      <i className="fas fa-search absolute left-3 top-1/2 -translate-y-1/2 text-slate-400 text-xs" />
                      <input
                        type="text"
                        value={busquedaSocio}
                        onChange={(e) => setBusquedaSocio(e.target.value)}
                        placeholder="Buscar por nombre, cédula o disco..."
                        className="w-full h-9 pl-9 pr-3 text-xs bg-white border border-slate-200 rounded-xl focus:ring-2 focus:ring-blue-500/20 focus:border-blue-500 font-medium"
                      />
                    </div>
                    {loadingSocios ? (
                      <div className="h-10 flex items-center justify-center gap-2 text-xs text-slate-500 bg-slate-50 border border-slate-200 rounded-xl">
                        <i className="fas fa-spinner fa-spin text-blue-600" /> Cargando socios...
                      </div>
                    ) : (
                      <select
                        value={socioGen}
                        onChange={(e) => setSocioGen(e.target.value)}
                        className="w-full h-10 px-3 text-xs bg-white border border-slate-200 rounded-xl focus:ring-2 focus:ring-blue-500/20 focus:border-blue-500 text-slate-700 font-semibold"
                      >
                        <option value="">
                          {sociosFiltrados.length === 0 ? '— Sin coincidencias —' : '— Seleccione un socio —'}
                        </option>
                        {sociosFiltrados.map((s) => (
                          <option key={s.id_socio} value={s.id_socio}>
                            {s.socio_nombre || `Socio ${s.id_socio}`}
                            {s.socio_cedula ? ` · ${s.socio_cedula}` : ''}
                            {s.discos ? ` · Bus ${s.discos}` : ''}
                            {estadoPorSocio.get(String(s.id_socio))?.ya_generada ? ' · Ya tiene cuota' : ''}
                          </option>
                        ))}
                      </select>
                    )}
                  </div>

                  {socioSeleccionado && (
                    <div className="bg-blue-50/60 border border-blue-100 rounded-xl p-3.5 text-xs text-blue-900 space-y-0.5">
                      <p className="font-bold">{socioSeleccionado.socio_nombre || 'Socio'}</p>
                      <p className="text-blue-700">
                        Cédula: {socioSeleccionado.socio_cedula || '-'} · Bus: {socioSeleccionado.discos || '-'}
                      </p>
                    </div>
                  )}

                  {socioSeleccionado && socioEstado?.ya_generada ? (
                    <div className="bg-amber-50 border border-amber-200 rounded-xl p-3.5 space-y-2">
                      <p className="text-xs font-bold text-amber-900">
                        <i className="fas fa-info-circle text-amber-600 mr-1.5" />
                        Ya tiene la cuota de {mesGenLabel} {anioGen}
                      </p>
                      <p className="text-xs text-amber-800">
                        Estado: <b className="uppercase">{socioEstado.cuota?.estado || '-'}</b>
                        {' · '}Valor: <b>{formatCurrency(socioEstado.cuota?.valor_original)}</b>
                        {' · '}Saldo: <b>{formatCurrency(socioEstado.cuota?.saldo_pendiente)}</b>
                      </p>
                      {parseFloat(socioEstado.cuota?.saldo_pendiente || 0) > 0 && (
                        <button
                          type="button"
                          onClick={() => {
                            setShowGenerarModal(false);
                            setCuotaSeleccionada({
                              id_deuda: socioEstado.cuota.id_deuda,
                              socio_nombre: socioSeleccionado.socio_nombre,
                              disco_buses: socioEstado.cuota.disco_buses || socioSeleccionado.discos,
                              concepto: socioEstado.cuota.concepto,
                              valor_original: socioEstado.cuota.valor_original,
                              valor_pagado: socioEstado.cuota.valor_pagado,
                              saldo_pendiente: socioEstado.cuota.saldo_pendiente,
                              estado: socioEstado.cuota.estado,
                            });
                          }}
                          className="w-full h-8 text-xs font-bold text-emerald-700 bg-emerald-50 hover:bg-emerald-100 border border-emerald-200 rounded-lg flex items-center justify-center gap-1.5 transition-all"
                        >
                          <i className="fas fa-hand-holding-usd text-[11px]" />
                          Registrar pago de esta cuota
                        </button>
                      )}
                    </div>
                  ) : (
                    <div className="bg-amber-50 border border-amber-100 rounded-xl p-3">
                      <p className="text-xs text-amber-800 font-medium leading-relaxed">
                        <i className="fas fa-info-circle text-amber-600 mr-1.5" />
                        {esCargoExtra
                          ? <>Se generará el cargo <b>{conceptoSelObj?.nombre_concepto}</b> para el socio seleccionado.</>
                          : <>Se generará <b>una sola cuota</b> para el socio en el periodo seleccionado.</>}
                      </p>
                    </div>
                  )}
                  {esCargoExtra && socioSeleccionado && socioEstado?.ya_generada && (
                    <div className="bg-blue-50 border border-blue-100 rounded-xl p-3">
                      <p className="text-xs text-blue-800 font-medium leading-relaxed">
                        <i className="fas fa-plus-circle text-blue-600 mr-1.5" />
                        Se generará además el cargo <b>{conceptoSelObj?.nombre_concepto}</b> por <b>{formatCurrency(valorCuotaFinal)}</b>.
                      </p>
                    </div>
                  )}
                </div>
              ) : esCargoExtra ? (
                <div className="space-y-2.5">
                  <div className="border rounded-xl p-3.5 bg-blue-50/60 border-blue-100">
                    <p className="text-xs text-blue-800 font-medium leading-relaxed">
                      <i className="fas fa-info-circle text-blue-600 mr-1.5" />
                      Se generará el cargo <b>{conceptoSelObj?.nombre_concepto}</b> a <b>{socios.length}</b> socio(s) activo(s).
                    </p>
                  </div>
                  {socios.length > 0 && (
                    <div className="border border-slate-200 rounded-xl overflow-hidden">
                      <div className="bg-slate-50 px-3 py-1.5 text-[10px] font-black uppercase tracking-wider text-slate-500">
                        Socios activos ({socios.length})
                      </div>
                      <ul className="max-h-28 overflow-y-auto divide-y divide-slate-100">
                        {socios.slice(0, 20).map((s) => (
                          <li key={s.id_socio} className="px-3 py-1.5 text-xs text-slate-700 flex items-center justify-between gap-2">
                            <span className="truncate font-semibold">{s.socio_nombre || `Socio ${s.id_socio}`}</span>
                            <span className="text-[10px] text-slate-400 font-mono shrink-0">
                              {s.discos ? `Bus ${s.discos}` : '-'}
                            </span>
                          </li>
                        ))}
                      </ul>
                      {socios.length > 20 && (
                        <p className="px-3 py-1.5 text-[10px] text-slate-500 bg-slate-50 border-t border-slate-100">
                          y {socios.length - 20} socio(s) más...
                        </p>
                      )}
                    </div>
                  )}
                </div>
              ) : (
                <div className="space-y-2.5">
                  <div className={`border rounded-xl p-3.5 ${pendientesPeriodo.length === 0 && !estadoPeriodo.loading
                    ? 'bg-emerald-50/60 border-emerald-200'
                    : 'bg-blue-50/60 border-blue-100'}`}>
                    {estadoPeriodo.loading ? (
                      <p className="text-xs text-slate-500 font-medium flex items-center gap-2">
                        <i className="fas fa-spinner fa-spin text-blue-600" />
                        Verificando socios pendientes...
                      </p>
                    ) : pendientesPeriodo.length === 0 ? (
                      <p className="text-xs text-emerald-800 font-medium leading-relaxed">
                        <i className="fas fa-check-circle text-emerald-600 mr-1.5" />
                        Todos los socios activos ya tienen la cuota de <b>{mesGenLabel} {anioGen}</b>. No hay nada por generar.
                      </p>
                    ) : (
                      <p className="text-xs text-blue-800 font-medium leading-relaxed">
                        <i className="fas fa-info-circle text-blue-600 mr-1.5" />
                        Se generará la cuota a <b>{pendientesPeriodo.length}</b> socio(s) que aún no la tienen.
                        {estadoPeriodo.resumen?.generadas
                          ? ` Los otros ${estadoPeriodo.resumen.generadas} ya la tienen y se omitirán.`
                          : ''}
                      </p>
                    )}
                  </div>

                  {!estadoPeriodo.loading && pendientesPeriodo.length > 0 && (
                    <div className="border border-slate-200 rounded-xl overflow-hidden">
                      <div className="bg-slate-50 px-3 py-1.5 text-[10px] font-black uppercase tracking-wider text-slate-500">
                        Pendientes de {mesGenLabel} {anioGen}
                      </div>
                      <ul className="max-h-28 overflow-y-auto divide-y divide-slate-100">
                        {pendientesPeriodo.slice(0, 20).map((s) => (
                          <li key={s.id_socio} className="px-3 py-1.5 text-xs text-slate-700 flex items-center justify-between gap-2">
                            <span className="truncate font-semibold">{s.socio_nombre || `Socio ${s.id_socio}`}</span>
                            <span className="text-[10px] text-slate-400 font-mono shrink-0">
                              {s.discos ? `Bus ${s.discos}` : '-'}
                            </span>
                          </li>
                        ))}
                      </ul>
                      {pendientesPeriodo.length > 20 && (
                        <p className="px-3 py-1.5 text-[10px] text-slate-500 bg-slate-50 border-t border-slate-100">
                          y {pendientesPeriodo.length - 20} socio(s) más...
                        </p>
                      )}
                    </div>
                  )}
                </div>
              )}

              <div className="grid grid-cols-2 gap-3">
                <div>
                  <label className="block text-xs font-bold text-slate-700 mb-1">
                    Mes <span className="text-rose-500">*</span>
                  </label>
                  <select
                    value={mesGen}
                    onChange={(e) => setMesGen(e.target.value)}
                    className="w-full h-10 px-3 text-xs bg-white border border-slate-200 rounded-xl focus:ring-2 focus:ring-blue-500/20 focus:border-blue-500 text-slate-700 font-semibold"
                  >
                    {MESES.map((m) => (
                      <option key={m.value} value={m.value}>{m.label}</option>
                    ))}
                  </select>
                </div>

                <div>
                  <label className="block text-xs font-bold text-slate-700 mb-1">
                    Año <span className="text-rose-500">*</span>
                  </label>
                  <select
                    value={anioGen}
                    onChange={(e) => setAnioGen(e.target.value)}
                    className="w-full h-10 px-3 text-xs bg-white border border-slate-200 rounded-xl focus:ring-2 focus:ring-blue-500/20 focus:border-blue-500 text-slate-700 font-semibold"
                  >
                    {years.map((y) => (
                      <option key={y} value={y}>{y}</option>
                    ))}
                  </select>
                </div>
              </div>

              {/* ── Concepto (categoría) de la cuota ── */}
              <div className="border border-slate-200 rounded-xl p-3 bg-slate-50/60">
                <div className="flex items-center justify-between mb-1">
                  <label className="text-xs font-bold text-slate-700">
                    <i className="fas fa-tag mr-1.5 text-emerald-600" />
                    Rubro / Concepto
                  </label>
                  <button
                    type="button"
                    onClick={() => setShowConceptosModal(true)}
                    className="text-[10px] font-bold text-emerald-700 hover:text-emerald-800"
                  >
                    <i className="fas fa-plus mr-1" />Nuevo concepto
                  </button>
                </div>
                <select
                  value={conceptoSel}
                  onChange={(e) => setConceptoSel(e.target.value)}
                  className="w-full h-9 px-3 text-xs font-semibold bg-white border border-slate-200 rounded-xl focus:ring-2 focus:ring-emerald-500/20 focus:border-emerald-500 text-slate-700"
                >
                  <option value="">Sin categoría (Cuota administrativa)</option>
                  {conceptosActivos.map((c) => (
                    <option key={c.id_concepto_cuota} value={c.id_concepto_cuota}>{c.nombre_concepto}</option>
                  ))}
                </select>
                <p className="mt-1 text-[10px] text-slate-500">
                  <b>Cuota administrativa</b> = cuota mensual del periodo (una por socio).
                  <b> Llantas / Ayudas / Cuotas</b> = cargos adicionales que se pueden cargar masivamente o por bus.
                </p>
              </div>

              <div>
                <label className="block text-xs font-bold text-slate-700 mb-1">
                  {esCargoExtra ? 'Valor del Cargo ($)' : (modoGen === 'individual' ? 'Valor de la Cuota ($)' : 'Valor por Socio ($)')} <span className="text-rose-500">*</span>
                </label>
                <div className="relative">
                  <span className="absolute left-3 top-1/2 -translate-y-1/2 text-slate-400 font-bold text-xs">$</span>
                  <input
                    type="number"
                    step="0.01"
                    min="0.01"
                    value={valorGen}
                    onChange={(e) => setValorGen(e.target.value)}
                    required
                    className="w-full h-10 pl-7 pr-3 text-sm bg-white border border-slate-200 rounded-xl focus:ring-2 focus:ring-blue-500/20 focus:border-blue-500 font-black font-mono text-slate-800"
                  />
                </div>
              </div>

              <div className="flex justify-end gap-2.5 pt-3 border-t border-slate-100">
                <button
                  type="button"
                  onClick={() => setShowGenerarModal(false)}
                  className="px-4 py-2 text-xs font-bold text-slate-600 bg-slate-100 hover:bg-slate-200 rounded-xl transition-all"
                >
                  Cancelar
                </button>
                <button
                  type="submit"
                  disabled={bloquearGeneracion}
                  className="px-5 py-2 text-xs font-bold text-white bg-blue-600 hover:bg-blue-700 rounded-xl disabled:opacity-50 transition-all shadow-sm flex items-center gap-1.5"
                >
                  {generando ? <i className="fas fa-spinner fa-spin" /> : <i className="fas fa-play" />}
                  <span>{generando ? 'Generando...' : (esCargoExtra
                    ? (modoGen === 'individual' ? 'Generar Cargo' : 'Generar Cargos')
                    : (modoGen === 'individual' ? 'Generar Cuota' : 'Generar Cuotas'))}</span>
                </button>
              </div>
            </form>
          </div>
        </div>
      )}

      {/* ═══════════════════════════════════════════════════════════
          MODAL: REGISTRAR PAGO DE CUOTA
      ═══════════════════════════════════════════════════════════ */}
      {showConceptosModal && (
        <ConceptosCuotaAdminModal
          conceptos={conceptos}
          onClose={() => setShowConceptosModal(false)}
          onSaved={async () => {
            const res = await cargarConceptos();
            // Si la categoría elegida se eliminó o desactivó, se limpia
            const vigentes = new Set((res.data || [])
              .filter((c) => c.activo !== false)
              .map((c) => String(c.id_concepto_cuota)));
            setConceptoSel((prev) => (prev && !vigentes.has(String(prev)) ? '' : prev));
            setFiltroConcepto((prev) => (prev && !vigentes.has(String(prev)) ? '' : prev));
          }}
        />
      )}

      {cuotaSeleccionada && (
        <PagoDeudaModal
          item={cuotaSeleccionada}
          titulo="Registrar pago de cuota"
          onClose={() => setCuotaSeleccionada(null)}
          onSuccess={() => {
            setCuotaSeleccionada(null);
            loadData();
          }}
        />
      )}
    </div>
  );
};

export default CuotaAdminPage;