import { useState, useEffect, useCallback, useMemo } from 'react';
import { Navigate, NavLink, useParams } from 'react-router-dom';
import { api } from '../../config/axios';
import toast from 'react-hot-toast';
import { reportesService } from '../../services/reportes.service';
import { useAuth } from '../../hooks/useAuth';

const MESES = [
  { value: 1, label: 'Enero' }, { value: 2, label: 'Febrero' },
  { value: 3, label: 'Marzo' }, { value: 4, label: 'Abril' },
  { value: 5, label: 'Mayo' }, { value: 6, label: 'Junio' },
  { value: 7, label: 'Julio' }, { value: 8, label: 'Agosto' },
  { value: 9, label: 'Septiembre' }, { value: 10, label: 'Octubre' },
  { value: 11, label: 'Noviembre' }, { value: 12, label: 'Diciembre' },
];

const ANIO_ACTUAL = new Date().getFullYear();
const ANIOS = Array.from({ length: 5 }, (_, i) => ANIO_ACTUAL - i);

const SECCIONES = [
  {
    id: 'boleteria',
    label: 'Boletería',
    icon: 'fas fa-ticket-alt',
    to: '/ranking-ventas/boleteria',
    permission: 'reportes.ranking_boleteria',
    titulo: 'Ranking de Boletería',
    descripcion: 'Ventas de boletos por oficinista y destino',
  },
  {
    id: 'encomiendas',
    label: 'Encomiendas',
    icon: 'fas fa-box',
    to: '/ranking-ventas/encomiendas',
    permission: 'reportes.ranking_encomiendas',
    titulo: 'Ranking de Encomiendas',
    descripcion: 'Ventas, egresos y neto por oficinista',
  },
  {
    id: 'buses',
    label: 'Ventas Buses',
    icon: 'fas fa-bus',
    to: '/ranking-ventas/buses',
    permission: 'reportes.ranking_buses',
    titulo: 'Ventas por Bus',
    descripcion: 'Ranking de ventas de boletería por bus',
  },
];

const formatMoney = (val) => {
  const numero = parseFloat(val || 0);
  const monto = Math.abs(numero).toLocaleString('en-US', { minimumFractionDigits: 2, maximumFractionDigits: 2 });
  return `${numero < 0 ? '-' : ''}$${monto}`;
};

const RankingTable = ({
  titulo,
  tipoRanking,
  datos,
  total,
  colorHeader,
  colName = 'Oficinista',
  mostrarGastos = false,
  icono = 'fas fa-trophy',
  onRowClick,
}) => {
    const totalGastos = mostrarGastos
      ? (datos || []).reduce((s, r) => s + (parseFloat(r.total_gastos) || 0), 0)
      : 0;
    const totalNeto = mostrarGastos
      ? (datos || []).reduce((s, r) => s + (parseFloat(r.total_neto) || 0), 0)
      : 0;
    const etiquetaConteo = colName === 'Bus' ? 'buses' : colName === 'Destino' ? 'destinos' : 'oficinistas';

    if (!datos || datos.length === 0) {
      return (
        <div className="bg-white rounded-2xl border border-slate-200 shadow-sm overflow-hidden">
          <div className={`px-6 py-5 flex items-center gap-3 ${colorHeader}`}>
            <span className="w-10 h-10 rounded-xl bg-white/15 flex items-center justify-center text-white">
              <i className={icono}></i>
            </span>
            <h3 className="text-lg font-black text-white uppercase tracking-tight">{titulo}</h3>
          </div>
          <div className="p-12 text-center text-slate-400">
            <i className="fas fa-inbox text-4xl mb-3 opacity-30"></i>
            <p className="font-medium">Sin datos para este período</p>
          </div>
        </div>
      );
    }

    return (
      <div className="bg-white rounded-2xl border border-slate-200 shadow-sm overflow-hidden">
        <div className={`px-6 py-5 flex flex-wrap items-center justify-between gap-4 ${colorHeader}`}>
          <div className="flex items-center gap-3">
            <span className="w-11 h-11 rounded-xl bg-white/15 flex items-center justify-center text-white text-lg">
              <i className={icono}></i>
            </span>
            <div>
              <h3 className="text-lg md:text-xl font-black text-white uppercase tracking-tight">{titulo}</h3>
              <p className="text-[11px] text-white/80 font-medium">
                {datos.length} {etiquetaConteo} &bull;{' '}
                <span className="underline decoration-dotted cursor-default">
                  Clic en una fila para ver {mostrarGastos ? 'ventas y egresos' : 'el detalle'}
                </span>
              </p>
            </div>
          </div>
          <div className="flex items-center gap-5 text-right">
            <div>
              <p className="text-xl md:text-2xl font-black text-white">{formatMoney(total)}</p>
              <p className="text-[9px] text-white/70 uppercase tracking-wider font-bold">Total vendido</p>
            </div>
            {mostrarGastos && (
              <>
                <div className="border-l border-white/20 pl-5">
                  <p className="text-xl md:text-2xl font-black text-rose-100">- {formatMoney(totalGastos)}</p>
                  <p className="text-[9px] text-white/70 uppercase tracking-wider font-bold">Egresos</p>
                </div>
                <div className="border-l border-white/20 pl-5">
                  <p className="text-xl md:text-2xl font-black text-white">{formatMoney(totalNeto)}</p>
                  <p className="text-[9px] text-white/70 uppercase tracking-wider font-bold">Neto</p>
                </div>
              </>
            )}
          </div>
        </div>

        <div className="overflow-x-auto">
          <table className="w-full">
            <thead>
              <tr className="bg-slate-50 border-b border-slate-200">
                <th className="px-5 py-3.5 text-center text-[11px] font-bold text-slate-500 uppercase tracking-wider w-16">#</th>
                <th className="px-5 py-3.5 text-left text-[11px] font-bold text-slate-500 uppercase tracking-wider">{colName}</th>
                <th className="px-5 py-3.5 text-center text-[11px] font-bold text-slate-500 uppercase tracking-wider w-28">Cantidad</th>
                <th className="px-5 py-3.5 text-right text-[11px] font-bold text-slate-500 uppercase tracking-wider">Total Vendido</th>
                {mostrarGastos && (
                  <>
                    <th className="px-5 py-3.5 text-right text-[11px] font-bold text-rose-500 uppercase tracking-wider">Egresos</th>
                    <th className="px-5 py-3.5 text-right text-[11px] font-bold text-emerald-600 uppercase tracking-wider">Neto</th>
                  </>
                )}
                <th className="px-5 py-3.5 text-center text-[11px] font-bold text-slate-500 uppercase tracking-wider w-32">%</th>
                <th className="px-4 py-3.5 text-center text-[11px] font-bold text-slate-500 uppercase tracking-wider w-14">Ver</th>
              </tr>
            </thead>
            <tbody className="divide-y divide-slate-100">
              {datos.map((row, i) => {
                const valorVendido = parseFloat(row.total_vendido || 0);
                const porcentaje = total > 0 ? ((valorVendido / total) * 100) : 0;
                const gastoFila = parseFloat(row.total_gastos || 0);
                const netoFila = parseFloat(row.total_neto || 0);
                return (
                  <tr
                    key={row.id_usuario || row.nombre_destino || row.id_bus || i}
                    onClick={() => onRowClick(tipoRanking, row, titulo, colorHeader)}
                    className={`group hover:bg-indigo-50/70 cursor-pointer transition-all duration-150 ${i === 0 ? 'bg-amber-50/40' : ''}`}
                    title={mostrarGastos ? 'Haga clic para ver el desglose de ventas y egresos' : 'Haga clic para ver el detalle de ventas'}
                  >
                    <td className="px-5 py-4 text-center">
                      <span className={`inline-flex items-center justify-center w-8 h-8 rounded-full text-sm font-black ${
                        i === 0 ? 'bg-amber-100 text-amber-700' :
                        i === 1 ? 'bg-slate-100 text-slate-600' :
                        i === 2 ? 'bg-orange-100 text-orange-700' :
                        'text-slate-400'
                      }`}>
                        {i === 0 ? '1°' : i === 1 ? '2°' : i === 2 ? '3°' : i + 1}
                      </span>
                    </td>
                    <td className="px-5 py-4">
                      <div className="flex items-center gap-3">
                        <div className={`w-10 h-10 rounded-full flex items-center justify-center text-base font-bold shrink-0 transition-transform group-hover:scale-105 ${
                          i === 0 ? 'bg-amber-200 text-amber-800' : 'bg-blue-100 text-blue-600'
                        }`}>
                          {colName === 'Bus'
                            ? <i className="fas fa-bus text-sm"></i>
                            : (row.nombre_usuario || row.nombre_destino || row.nombre_bus || '?')[0]?.toUpperCase()}
                        </div>
                        <div>
                          <p className={`text-base group-hover:text-indigo-600 transition-colors ${i === 0 ? 'font-black text-amber-900' : 'font-semibold text-slate-700'}`}>
                            {row.nombre_usuario || row.nombre_destino || row.nombre_bus || 'Sin nombre'}
                            {i === 0 && <span className="ml-2 text-[10px] bg-amber-200 text-amber-800 px-2 py-0.5 rounded-full font-bold">LÍDER</span>}
                          </p>
                          {row.placa_bus && (
                            <p className="text-xs text-slate-400 font-medium">Placa: {row.placa_bus}</p>
                          )}
                        </div>
                      </div>
                    </td>
                    <td className="px-5 py-4 text-center">
                      <span className="text-base font-bold text-slate-600">{row.cantidad}</span>
                    </td>
                    <td className="px-5 py-4 text-right">
                      <span className={`text-base font-black ${i === 0 ? 'text-amber-700' : 'text-slate-800'}`}>
                        {formatMoney(row.total_vendido)}
                      </span>
                    </td>
                    {mostrarGastos && (
                      <>
                        <td className="px-5 py-4 text-right">
                          <span className="text-base font-bold text-rose-600">- {formatMoney(gastoFila)}</span>
                        </td>
                        <td className="px-5 py-4 text-right">
                          <span className={`text-base font-black ${netoFila < 0 ? 'text-rose-600' : 'text-emerald-600'}`}>
                            {formatMoney(netoFila)}
                          </span>
                        </td>
                      </>
                    )}
                    <td className="px-5 py-4 text-center">
                      <div className="flex items-center gap-2 justify-end">
                        <div className="w-20 h-2 bg-slate-100 rounded-full overflow-hidden">
                          <div
                            className={`h-full rounded-full transition-all duration-500 ${
                              i === 0 ? 'bg-amber-500' : i <= 3 ? 'bg-blue-500' : 'bg-slate-300'
                            }`}
                            style={{ width: `${Math.min(porcentaje, 100)}%` }}
                          ></div>
                        </div>
                        <span className="text-xs font-bold text-slate-400 w-12 text-right">
                          {porcentaje.toFixed(1)}%
                        </span>
                      </div>
                    </td>
                    <td className="px-4 py-4 text-center">
                      <span className="w-8 h-8 inline-flex items-center justify-center rounded-lg bg-slate-100 text-slate-400 group-hover:bg-indigo-600 group-hover:text-white transition-all shadow-sm">
                        <i className="fas fa-search-plus text-sm"></i>
                      </span>
                    </td>
                  </tr>
                );
              })}
            </tbody>
            <tfoot>
              <tr className="bg-slate-50 border-t-2 border-slate-200">
                <td colSpan="2" className="px-5 py-4 text-right text-sm font-bold text-slate-600 uppercase">Total</td>
                <td className="px-5 py-4 text-center text-base font-bold text-slate-700">
                  {datos.reduce((s, r) => s + parseInt(r.cantidad || 0), 0)}
                </td>
                <td className="px-5 py-4 text-right text-base font-black text-emerald-600">{formatMoney(total)}</td>
                {mostrarGastos && (
                  <>
                    <td className="px-5 py-4 text-right text-base font-black text-rose-600">- {formatMoney(totalGastos)}</td>
                    <td className="px-5 py-4 text-right text-base font-black text-emerald-700">{formatMoney(totalNeto)}</td>
                  </>
                )}
                <td className="px-5 py-4 text-center text-sm font-bold text-slate-400">100%</td>
                <td></td>
              </tr>
            </tfoot>
          </table>
        </div>
      </div>
    );
  };

const KpiCard = ({ icon, label, value, tone = 'indigo', detalle }) => {
  const tonos = {
    indigo: { bg: 'bg-indigo-50', text: 'text-indigo-600', border: 'border-slate-200', valor: 'text-slate-800' },
    blue: { bg: 'bg-blue-50', text: 'text-blue-600', border: 'border-slate-200', valor: 'text-slate-800' },
    emerald: { bg: 'bg-emerald-50', text: 'text-emerald-600', border: 'border-emerald-200', valor: 'text-emerald-700' },
    rose: { bg: 'bg-rose-50', text: 'text-rose-600', border: 'border-rose-200', valor: 'text-rose-600' },
    violet: { bg: 'bg-violet-50', text: 'text-violet-600', border: 'border-slate-200', valor: 'text-slate-800' },
    amber: { bg: 'bg-amber-50', text: 'text-amber-600', border: 'border-slate-200', valor: 'text-slate-800' },
  };
  const c = tonos[tone] || tonos.indigo;

  return (
    <div className={`bg-white border ${c.border} rounded-xl px-5 py-4 shadow-sm flex items-center gap-4`}>
      <span className={`w-11 h-11 rounded-xl ${c.bg} ${c.text} flex items-center justify-center text-lg shrink-0`}>
        <i className={icon}></i>
      </span>
      <div className="min-w-0">
        <p className="text-[10px] font-bold text-slate-500 uppercase tracking-wider">{label}</p>
        <p className={`text-xl font-black ${c.valor} truncate`}>{value}</p>
        {detalle && <p className="text-[10px] text-slate-400 font-medium">{detalle}</p>}
      </div>
    </div>
  );
};

const RankingVentasContenido = () => {
  const { hasPermission } = useAuth();
  const { seccion } = useParams();
  const seccionActiva = SECCIONES.some(s => s.id === seccion) ? seccion : 'boleteria';
  const infoSeccion = SECCIONES.find(s => s.id === seccionActiva) || SECCIONES[0];
  const [mes, setMes] = useState(new Date().getMonth() + 1);
  const [anio, setAnio] = useState(ANIO_ACTUAL);
  const [sucursales, setSucursales] = useState([]);
  const [idSucursal, setIdSucursal] = useState('');
  const [loading, setLoading] = useState(false);
  const [pdfGenerando, setPdfGenerando] = useState(false);
  const [data, setData] = useState(null);

  const resumen = useMemo(() => {
    const boleteria = data?.boleteria || [];
    const guias = data?.guias || [];
    const buses = data?.busesBoleteria || [];
    const sumarCantidad = (filas) => filas.reduce((s, r) => s + (parseInt(r.cantidad, 10) || 0), 0);

    return {
      boletosBoleteria: sumarCantidad(boleteria),
      guias: sumarCantidad(guias),
      boletosBuses: sumarCantidad(buses),
      gastosEncomiendas: guias.reduce((s, r) => s + (parseFloat(r.total_gastos) || 0), 0),
      netoEncomiendas: guias.reduce((s, r) => s + (parseFloat(r.total_neto) || 0), 0),
      oficinistasBoleteria: boleteria.length,
      oficinistasEncomiendas: guias.length,
      busesConVentas: buses.length,
    };
  }, [data]);

  // Estado del Modal de Detalles
  const [modalData, setModalData] = useState({
    isOpen: false,
    tipo: '',
    titulo: '',
    subtitulo: '',
    colorHeader: '',
    itemData: null,
    detalles: [],
    gastos: [],
    loading: false,
    busqueda: ''
  });

  // Cargar sucursales para el filtro
  useEffect(() => {
    api.get('/sucursal/comboSucursal').then(res => {
      if (res.data?.success && res.data?.data) {
        setSucursales(res.data.data);
      }
    }).catch(() => {});
  }, []);

  const cargarRanking = useCallback(async () => {
    setLoading(true);
    try {
      const params = { mes, anio };
      if (idSucursal) params.id_sucursal = idSucursal;

      const res = await api.get('/reportes/rankingVentas', { params });
      if (res.data?.success) {
        setData(res.data.data);
      } else {
        toast.error(res.data?.mensaje || 'Error al cargar ranking');
      }
    } catch (err) {
      console.error('Error cargando ranking:', err);
      toast.error('Error de conexión al cargar ranking');
    } finally {
      setLoading(false);
    }
  }, [mes, anio, idSucursal]);

  useEffect(() => {
    cargarRanking();
  }, [cargarRanking]);

  // Abrir modal y cargar los detalles (en encomiendas también se cargan los egresos)
  const abrirModalDetalle = async (tipo, row, titulo, colorHeader) => {
    const nombreItem = row.nombre_usuario || row.nombre_destino || row.nombre_bus || 'Seleccionado';
    const esEncomiendasPorUsuario = tipo === 'guias_usuario';
    setModalData({
      isOpen: true,
      tipo,
      titulo: `${titulo}: ${nombreItem}`,
      subtitulo: `Período: ${data?.nombre_mes || mes} ${anio} | ${data?.sucursal || 'Todas las oficinas'}`,
      colorHeader,
      itemData: row,
      detalles: [],
      gastos: [],
      loading: true,
      busqueda: ''
    });

    try {
      const params = {
        mes,
        anio,
        tipo,
        id_sucursal: idSucursal || undefined,
        id_usuario: row.id_usuario,
        id_bus: row.id_bus,
        nombre_destino: row.nombre_destino
      };

      const [resDetalle, resGastos] = await Promise.all([
        api.get('/reportes/rankingDetalle', { params }),
        esEncomiendasPorUsuario
          ? api.get('/reportes/rankingGastos', { params })
          : Promise.resolve({ data: { success: true, data: [] } })
      ]);

      if (resDetalle.data?.success) {
        setModalData(prev => ({
          ...prev,
          detalles: resDetalle.data.data || [],
          gastos: resGastos.data?.success ? (resGastos.data.data || []) : [],
          loading: false
        }));
      } else {
        toast.error(resDetalle.data?.mensaje || 'Error al obtener detalles');
        setModalData(prev => ({ ...prev, loading: false }));
      }
    } catch (err) {
      console.error('Error al cargar detalle del ranking:', err);
      toast.error('Error de conexión al obtener detalles');
      setModalData(prev => ({ ...prev, loading: false }));
    }
  };

  const cerrarModal = () => {
    setModalData(prev => ({ ...prev, isOpen: false }));
  };

  const descargarPDF = async () => {
    if (pdfGenerando) return;
    setPdfGenerando(true);
    const toastId = toast.loading('Generando PDF del ranking...');
    try {
      const params = { mes, anio };
      if (idSucursal) params.id_sucursal = idSucursal;

      const res = await api.get('/reportes/rankingVentasPdf', { params, responseType: 'text' });
      const html = typeof res.data === 'string' ? res.data : res.data?.data || '';

      if (!html) {
        toast.error('No se pudo obtener el reporte', { id: toastId });
        setPdfGenerando(false);
        return;
      }

      await reportesService.generatePdfFromHtml(html, `Ranking_Ventas_${mes}_${anio}`);
      toast.success('PDF descargado correctamente', { id: toastId });
    } catch (err) {
      console.error('Error generando PDF:', err);
      toast.error('Error al generar PDF', { id: toastId });
    }
    setPdfGenerando(false);
  };


  const formatFechaHora = (valor) => {
    if (!valor) return '-';
    const fecha = new Date(String(valor).replace(' ', 'T'));
    if (Number.isNaN(fecha.getTime())) return String(valor);
    return fecha.toLocaleString('es-EC', {
      day: '2-digit', month: '2-digit', year: 'numeric',
      hour: '2-digit', minute: '2-digit'
    });
  };

  // Filtrado de registros en el modal
  const coincideBusqueda = (item) => {
    const term = modalData.busqueda.toLowerCase().trim();
    return (
      String(item.id_viaje || '').toLowerCase().includes(term) ||
      String(item.id_boleto || '').toLowerCase().includes(term) ||
      String(item.numero_guia || item.id_guia || '').toLowerCase().includes(term) ||
      String(item.cliente || item.clientes || '').toLowerCase().includes(term) ||
      String(item.remitente_guia || '').toLowerCase().includes(term) ||
      String(item.destinatario_guia || '').toLowerCase().includes(term) ||
      String(item.identificacion || '').toLowerCase().includes(term) ||
      String(item.asiento || item.asientos || '').toLowerCase().includes(term) ||
      String(item.destino || '').toLowerCase().includes(term) ||
      String(item.nombre_usuario || '').toLowerCase().includes(term) ||
      String(item.nombre_sucursal || '').toLowerCase().includes(term)
    );
  };

  const detallesFiltrados = useMemo(() => {
    if (!modalData.detalles || modalData.detalles.length === 0) return [];
    if (!modalData.busqueda.trim()) return modalData.detalles;
    return modalData.detalles.filter(coincideBusqueda);
  }, [modalData.detalles, modalData.busqueda]);

  const gastosFiltrados = useMemo(() => {
    if (!modalData.gastos || modalData.gastos.length === 0) return [];
    if (!modalData.busqueda.trim()) return modalData.gastos;

    const term = modalData.busqueda.toLowerCase().trim();
    return modalData.gastos.filter(item => {
      return (
        String(item.observacion || '').toLowerCase().includes(term) ||
        String(item.numero_detalle || '').toLowerCase().includes(term) ||
        String(item.estado || '').toLowerCase().includes(term) ||
        String(item.fecha_gasto || '').toLowerCase().includes(term) ||
        String(item.nombre_usuario || '').toLowerCase().includes(term) ||
        String(item.nombre_sucursal || '').toLowerCase().includes(term)
      );
    });
  }, [modalData.gastos, modalData.busqueda]);

  const totalFiltradoModal = useMemo(() => {
    return detallesFiltrados.reduce((s, r) => s + parseFloat(r.total || r.total_boleto || r.total_guia || 0), 0);
  }, [detallesFiltrados]);

  const totalGastosFiltrado = useMemo(() => {
    return gastosFiltrados.reduce((s, g) => s + parseFloat(g.monto_gasto || 0), 0);
  }, [gastosFiltrados]);


  const modalMuestraGastos = modalData.tipo === 'guias_usuario';
  const notaSeccion = seccionActiva === 'encomiendas'
    ? 'Los egresos y el neto se calculan únicamente para encomiendas.'
    : seccionActiva === 'boleteria'
      ? 'La boletería solo muestra ventas: no maneja gastos ni egresos.'
      : 'Haz clic en un bus para ver el detalle de sus boletos vendidos.';

  return (
    <div className="flex flex-col min-h-[calc(100vh-64px)] bg-slate-100/50">
      {/* Header */}
      <div className="bg-white border-b border-slate-200 shadow-sm px-6 py-4">
        <div className="max-w-screen-2xl mx-auto flex items-center justify-between flex-wrap gap-4">
          <div className="flex items-center gap-4">
            <div className="h-11 w-11 rounded-xl bg-gradient-to-br from-indigo-600 to-purple-600 text-white flex items-center justify-center shadow-sm">
              <i className="fas fa-trophy text-lg"></i>
            </div>
            <div>
              <h1 className="text-2xl font-black text-slate-800 tracking-tight">{infoSeccion.titulo}</h1>
              <p className="text-sm font-medium text-slate-500">
                {infoSeccion.descripcion}
              </p>
            </div>
          </div>

          <div className="flex items-center gap-3">
            {/* Filtro Mes */}
            <div className="relative">
              <i className="fas fa-calendar-alt absolute left-3 top-1/2 -translate-y-1/2 text-slate-400 text-xs pointer-events-none"></i>
              <select
                value={mes}
                onChange={(e) => setMes(parseInt(e.target.value))}
                className="pl-8 pr-3 py-2 bg-slate-50 border border-slate-200 rounded-lg text-sm font-medium focus:ring-2 focus:ring-indigo-100 focus:border-indigo-400 outline-none transition-all appearance-none cursor-pointer"
              >
                {MESES.map(m => (
                  <option key={m.value} value={m.value}>{m.label}</option>
                ))}
              </select>
            </div>

            {/* Filtro Año */}
            <select
              value={anio}
              onChange={(e) => setAnio(parseInt(e.target.value))}
              className="px-3 py-2 bg-slate-50 border border-slate-200 rounded-lg text-sm font-medium focus:ring-2 focus:ring-indigo-100 focus:border-indigo-400 outline-none transition-all appearance-none cursor-pointer"
            >
              {ANIOS.map(a => (
                <option key={a} value={a}>{a}</option>
              ))}
            </select>

            {/* Filtro Sucursal */}
            <div className="relative">
              <i className="fas fa-building absolute left-3 top-1/2 -translate-y-1/2 text-slate-400 text-xs pointer-events-none"></i>
              <select
                value={idSucursal}
                onChange={(e) => setIdSucursal(e.target.value)}
                className="pl-8 pr-3 py-2 bg-slate-50 border border-slate-200 rounded-lg text-sm font-medium focus:ring-2 focus:ring-indigo-100 focus:border-indigo-400 outline-none transition-all appearance-none cursor-pointer min-w-[180px]"
              >
                <option value="">Todas las oficinas</option>
                {sucursales.map(s => (
                  <option key={s.suc_codigo_sucursal || s.id_sucursal} value={s.suc_codigo_sucursal || s.id_sucursal}>
                    {s.nombre_sucursal}
                  </option>
                ))}
              </select>
            </div>

            {/* Botón PDF */}
            <button
              onClick={descargarPDF}
              disabled={loading || pdfGenerando}
              className="px-4 py-2 bg-gradient-to-r from-rose-600 to-rose-500 text-white text-sm font-bold rounded-lg hover:from-rose-700 hover:to-rose-600 transition-all shadow-sm shadow-rose-200 flex items-center gap-2 disabled:opacity-50"
            >
              {pdfGenerando ? (
                <><i className="fas fa-spinner fa-spin"></i> Generando PDF...</>
              ) : (
                <><i className="fas fa-file-pdf"></i> PDF</>
              )}
            </button>
          </div>
        </div>
      </div>

      {/* Submenú de rankings */}
      <div className="bg-white border-b border-slate-200 px-6">
        <div className="max-w-screen-2xl mx-auto flex items-center gap-2 py-3 overflow-x-auto">
          {SECCIONES.filter((s) => hasPermission(s.permission)).map((s) => {
            const conteo = s.id === 'boleteria'
              ? (data?.boleteria?.length || 0)
              : s.id === 'encomiendas'
                ? (data?.guias?.length || 0)
                : (data?.busesBoleteria?.length || 0);
            return (
              <NavLink
                key={s.id}
                to={s.to}
                className={({ isActive }) =>
                  `flex items-center gap-2.5 px-5 py-3 rounded-xl text-sm md:text-base font-bold transition-all whitespace-nowrap border ${
                    isActive
                      ? 'bg-indigo-600 text-white border-indigo-600 shadow-md shadow-indigo-200'
                      : 'bg-slate-50 text-slate-600 border-slate-200 hover:bg-indigo-50 hover:text-indigo-700 hover:border-indigo-200'
                  }`
                }
              >
                <i className={`${s.icon} text-sm`}></i>
                <span>{s.label}</span>
                {!loading && (
                  <span className="text-[10px] font-black bg-black/10 px-1.5 py-0.5 rounded-full">
                    {conteo}
                  </span>
                )}
              </NavLink>
            );
          })}
        </div>
      </div>

      {/* Info del período */}
      {data && (
        <div className="px-6 py-3">
          <div className="max-w-screen-2xl mx-auto flex items-center justify-between flex-wrap gap-2 text-sm text-slate-500">
            <div className="flex items-center gap-2">
              <i className="fas fa-calendar-check text-indigo-500"></i>
              <span className="font-medium">
                Período: <strong className="text-slate-700">{data.nombre_mes} {data.anio}</strong>
              </span>
              <span className="text-slate-300 mx-1">|</span>
              <i className="fas fa-map-marker-alt text-indigo-500"></i>
              <span className="font-medium">
                Oficina: <strong className="text-slate-700">{data.sucursal}</strong>
              </span>
            </div>
            <div className="text-xs text-slate-400 font-medium italic">
              * {notaSeccion}
            </div>
          </div>
        </div>
      )}

      {/* Resumen de ventas (los egresos solo aplican a encomiendas) */}
      {data && (
        <div className="px-6 pt-3">
          <div className="max-w-screen-2xl mx-auto grid grid-cols-1 sm:grid-cols-3 gap-3">
            {seccionActiva === 'boleteria' && (
              <>
                <KpiCard
                  icon="fas fa-cash-register"
                  label="Total Vendido Boletería"
                  value={formatMoney(data.total_boleteria || 0)}
                  tone="indigo"
                />
                <KpiCard
                  icon="fas fa-ticket-alt"
                  label="Boletos Vendidos"
                  value={resumen.boletosBoleteria.toLocaleString('es-EC')}
                  tone="blue"
                />
                <KpiCard
                  icon="fas fa-user-tie"
                  label="Oficinistas con Ventas"
                  value={resumen.oficinistasBoleteria.toLocaleString('es-EC')}
                  tone="emerald"
                />
              </>
            )}

            {seccionActiva === 'encomiendas' && (
              <>
                <KpiCard
                  icon="fas fa-box"
                  label="Total Vendido Encomiendas"
                  value={formatMoney(data.total_guias || 0)}
                  tone="emerald"
                />
                <KpiCard
                  icon="fas fa-arrow-trend-down"
                  label="Egresos Encomiendas"
                  value={`- ${formatMoney(resumen.gastosEncomiendas)}`}
                  tone="rose"
                />
                <KpiCard
                  icon="fas fa-sack-dollar"
                  label="Neto Encomiendas"
                  value={formatMoney(resumen.netoEncomiendas)}
                  tone="indigo"
                  detalle={`${resumen.guias.toLocaleString('es-EC')} guías registradas`}
                />
              </>
            )}

            {seccionActiva === 'buses' && (
              <>
                <KpiCard
                  icon="fas fa-cash-register"
                  label="Total Vendido en Buses"
                  value={formatMoney(data.total_boleteria || 0)}
                  tone="violet"
                />
                <KpiCard
                  icon="fas fa-ticket-alt"
                  label="Boletos Vendidos"
                  value={resumen.boletosBuses.toLocaleString('es-EC')}
                  tone="blue"
                />
                <KpiCard
                  icon="fas fa-bus"
                  label="Buses con Ventas"
                  value={resumen.busesConVentas.toLocaleString('es-EC')}
                  tone="amber"
                />
              </>
            )}
          </div>
        </div>
      )}

      {/* Contenido de Rankings */}
      <div className="flex-1 overflow-y-auto p-6 lg:p-8">
        <div className="max-w-screen-2xl mx-auto">
          {loading ? (
            <div className="flex flex-col items-center justify-center py-20">
              <i className="fas fa-spinner fa-spin text-4xl text-indigo-500 mb-4"></i>
              <span className="text-slate-500 font-medium">Cargando ranking de ventas...</span>
            </div>
          ) : (
            <div className="flex flex-col gap-6">
              {seccionActiva === 'boleteria' && (
                <>
                  <RankingTable
                    titulo="Boletería por Oficinista"
                    tipoRanking="boleteria_usuario"
                    onRowClick={abrirModalDetalle}
                    datos={data?.boleteria}
                    total={data?.total_boleteria || 0}
                    colorHeader="bg-gradient-to-r from-blue-700 to-blue-500"
                    colName="Oficinista"
                    icono="fas fa-ticket-alt"
                  />
                  <RankingTable
                    titulo="Ranking Destinos Boletería"
                    tipoRanking="destinos_boleteria"
                    onRowClick={abrirModalDetalle}
                    datos={data?.destinosBoleteria}
                    total={data?.total_boleteria || 0}
                    colorHeader="bg-gradient-to-r from-indigo-700 to-indigo-500"
                    colName="Destino"
                    icono="fas fa-map-marker-alt"
                  />
                </>
              )}

              {seccionActiva === 'encomiendas' && (
                <>
                  <RankingTable
                    titulo="Encomiendas (Guías) por Oficinista"
                    tipoRanking="guias_usuario"
                    onRowClick={abrirModalDetalle}
                    datos={data?.guias}
                    total={data?.total_guias || 0}
                    colorHeader="bg-gradient-to-r from-emerald-700 to-emerald-500"
                    colName="Oficinista"
                    mostrarGastos
                    icono="fas fa-box"
                  />
                  <RankingTable
                    titulo="Ranking Destinos Guías"
                    tipoRanking="destinos_guias"
                    onRowClick={abrirModalDetalle}
                    datos={data?.destinosGuias}
                    total={data?.total_guias || 0}
                    colorHeader="bg-gradient-to-r from-cyan-700 to-cyan-500"
                    colName="Destino"
                    icono="fas fa-map-marker-alt"
                  />
                </>
              )}

              {seccionActiva === 'buses' && (
                <RankingTable
                  titulo="Ventas por Bus (Boletería)"
                  tipoRanking="buses_boleteria"
                  onRowClick={abrirModalDetalle}
                  datos={data?.busesBoleteria}
                  total={data?.total_boleteria || 0}
                  colorHeader="bg-gradient-to-r from-violet-700 to-violet-500"
                  colName="Bus"
                  icono="fas fa-bus"
                />
              )}
            </div>
          )}
        </div>
      </div>

      {/* MODAL DE DETALLES */}
      {modalData.isOpen && (
        <div className="fixed inset-0 z-50 flex items-center justify-center p-4 bg-slate-900/60 backdrop-blur-sm animate-fadeIn">
          <div className="bg-white rounded-2xl shadow-2xl border border-slate-200 w-full max-w-6xl max-h-[90vh] flex flex-col overflow-hidden animate-scaleUp">
            {/* Modal Header */}
            <div className={`px-6 py-4 flex items-center justify-between text-white ${modalData.colorHeader}`}>
              <div>
                <div className="flex items-center gap-2">
                  <span className="p-2 bg-white/20 rounded-lg text-sm">
                    <i className="fas fa-list-alt"></i>
                  </span>
                  <h3 className="text-lg font-black tracking-tight">{modalData.titulo}</h3>
                </div>
                <p className="text-xs text-white/80 mt-1">{modalData.subtitulo}</p>
              </div>
              <button
                onClick={cerrarModal}
                className="w-9 h-9 rounded-full bg-white/10 hover:bg-white/30 text-white flex items-center justify-center transition-colors text-lg"
              >
                <i className="fas fa-times"></i>
              </button>
            </div>

            {/* Modal Subheader / Search and KPIs */}
            <div className="px-6 py-3 bg-slate-50 border-b border-slate-200 flex flex-wrap items-center justify-between gap-3">
              <div className="relative flex-1 min-w-[240px]">
                <i className="fas fa-search absolute left-3 top-1/2 -translate-y-1/2 text-slate-400 text-xs"></i>
                <input
                  type="text"
                  placeholder="Buscar por N° Viaje, Boleto, Guía, Pasajero, Asiento, Cédula..."
                  value={modalData.busqueda}
                  onChange={(e) => setModalData(prev => ({ ...prev, busqueda: e.target.value }))}
                  className="w-full pl-8 pr-8 py-2 bg-white border border-slate-200 rounded-lg text-xs font-medium focus:ring-2 focus:ring-indigo-100 focus:border-indigo-400 outline-none transition-all"
                />
                {modalData.busqueda && (
                  <button
                    onClick={() => setModalData(prev => ({ ...prev, busqueda: '' }))}
                    className="absolute right-2.5 top-1/2 -translate-y-1/2 text-slate-400 hover:text-slate-600 text-xs"
                  >
                    <i className="fas fa-times-circle"></i>
                  </button>
                )}
              </div>

              <div className="flex items-center gap-3 flex-wrap">
                <div className="bg-white border border-slate-200 px-3 py-1.5 rounded-lg text-xs">
                  <span className="text-slate-500 font-medium">Registros: </span>
                  <strong className="text-slate-800 font-bold">{detallesFiltrados.length}</strong>
                </div>
                <div className="bg-emerald-50 border border-emerald-200 px-3 py-1.5 rounded-lg text-xs text-emerald-800">
                  <span className="font-medium">Ventas: </span>
                  <strong className="font-black">{formatMoney(totalFiltradoModal)}</strong>
                </div>
                {modalMuestraGastos && (
                  <>
                    <div className="bg-rose-50 border border-rose-200 px-3 py-1.5 rounded-lg text-xs text-rose-700">
                      <span className="font-medium">Gastos: </span>
                      <strong className="font-black">{formatMoney(totalGastosFiltrado)}</strong>
                    </div>
                    <div className="bg-indigo-50 border border-indigo-200 px-3 py-1.5 rounded-lg text-xs text-indigo-800">
                      <span className="font-medium">Neto: </span>
                      <strong className="font-black">{formatMoney(totalFiltradoModal - totalGastosFiltrado)}</strong>
                    </div>
                  </>
                )}
              </div>
            </div>

            {/* Modal Body */}
            <div className="flex-1 overflow-y-auto p-6">
              {modalData.loading ? (
                <div className="flex flex-col items-center justify-center py-16 text-slate-400">
                  <i className="fas fa-spinner fa-spin text-3xl text-indigo-500 mb-3"></i>
                  <p className="text-sm font-medium">Cargando registros detallados...</p>
                </div>
              ) : (
                <div className="flex flex-col gap-5">
                  {detallesFiltrados.length === 0 ? (
                    <div className="text-center py-10 text-slate-400 border border-dashed border-slate-200 rounded-xl">
                      <i className="fas fa-search text-2xl mb-2 opacity-30"></i>
                      <p className="font-medium text-sm">No se encontraron ventas para la búsqueda</p>
                    </div>
                  ) : (
                <div className="border border-slate-200 rounded-xl overflow-hidden shadow-sm">
                  <table className="w-full text-left text-xs">
                    <thead>
                      <tr className="bg-slate-100/80 border-b border-slate-200 text-slate-600 font-bold uppercase tracking-wider text-[10px]">
                        <th className="px-3 py-2.5 text-center w-10">#</th>
                        <th className="px-3 py-2.5">Fecha</th>
                        {modalData.tipo.includes('boleteria') && (
                          <>
                            <th className="px-3 py-2.5">N° Boleto</th>
                            <th className="px-3 py-2.5">N° VIAJE</th>
                            <th className="px-3 py-2.5">Asiento(s)</th>
                            <th className="px-3 py-2.5">Pasajero / Cliente</th>
                            <th className="px-3 py-2.5">Destino</th>
                          </>
                        )}
                        {modalData.tipo.includes('guias') && (
                          <>
                            <th className="px-3 py-2.5">N° Guía</th>
                            <th className="px-3 py-2.5">Remitente</th>
                            <th className="px-3 py-2.5">Destinatario</th>
                            <th className="px-3 py-2.5">Destino</th>
                          </>
                        )}
                        <th className="px-3 py-2.5">Oficinista / Sucursal</th>
                        <th className="px-3 py-2.5 text-right font-black">Valor</th>
                      </tr>
                    </thead>
                    <tbody className="divide-y divide-slate-100">
                      {detallesFiltrados.map((item, idx) => (
                        <tr key={item.id_boleto_detalle || item.id_boleto || item.id_guia || idx} className="hover:bg-slate-50 transition-colors">
                          <td className="px-3 py-2 text-center text-slate-400 font-medium">{idx + 1}</td>
                          <td className="px-3 py-2 text-slate-600 font-medium whitespace-nowrap">
                            {item.fecha_boleto || item.fecha_guia || '-'}
                          </td>

                          {/* Columnas de Boletería */}
                          {modalData.tipo.includes('boleteria') && (
                            <>
                              <td className="px-3 py-2 font-bold text-slate-800">
                                #{item.id_boleto}
                              </td>
                              <td className="px-3 py-2">
                                <span className="inline-flex items-center px-2 py-0.5 rounded bg-indigo-50 text-indigo-700 font-black text-[11px]">
                                  {item.id_viaje ? `Viaje #${item.id_viaje}` : '-'}
                                </span>
                              </td>
                              <td className="px-3 py-2 font-bold text-blue-600">
                                {item.asiento || item.asientos || '-'}
                              </td>
                              <td className="px-3 py-2 text-slate-700">
                                <span className="font-semibold block">{item.cliente || item.clientes || 'Cliente General'}</span>
                                {item.identificacion && <span className="text-[10px] text-slate-400 font-normal">C.I: {item.identificacion}</span>}
                              </td>
                              <td className="px-3 py-2 text-slate-700 font-medium">
                                {item.destino || item.nombre_origen || '-'}
                              </td>
                            </>
                          )}

                          {/* Columnas de Guías */}
                          {modalData.tipo.includes('guias') && (
                            <>
                              <td className="px-3 py-2 font-bold text-slate-800">
                                #{item.numero_guia || item.id_guia}
                              </td>
                              <td className="px-3 py-2 text-slate-700 font-medium">
                                {item.remitente_guia || '-'}
                              </td>
                              <td className="px-3 py-2 text-slate-700 font-medium">
                                {item.destinatario_guia || '-'}
                              </td>
                              <td className="px-3 py-2 text-slate-700 font-medium">
                                {item.destino || '-'}
                              </td>
                            </>
                          )}

                          <td className="px-3 py-2 text-slate-500 text-[11px]">
                            <span className="font-medium text-slate-700 block">{item.nombre_usuario || '-'}</span>
                            <span className="text-[10px] text-slate-400">{item.nombre_sucursal || ''}</span>
                          </td>
                          <td className="px-3 py-2 text-right font-black text-slate-800">
                            {formatMoney(item.total || item.total_boleto || item.total_guia || 0)}
                          </td>
                        </tr>
                      ))}
                    </tbody>
                    <tfoot>
                      <tr className="bg-slate-100 border-t-2 border-slate-200 font-bold">
                        <td colSpan={modalData.tipo.includes('boleteria') ? 8 : 7} className="px-4 py-2.5 text-right uppercase text-slate-600">
                          Total ventas ({detallesFiltrados.length} registros)
                        </td>
                        <td className="px-3 py-2.5 text-right font-black text-emerald-600 text-sm">
                          {formatMoney(totalFiltradoModal)}
                        </td>
                      </tr>
                    </tfoot>
                  </table>
                  </div>
                  )}

                  {/* Detalle de Gastos / Egresos */}
                  {modalMuestraGastos && (
                    <div>
                      <div className="flex items-center justify-between gap-3 mb-2 px-1">
                        <div className="flex items-center gap-2">
                          <span className="w-8 h-8 rounded-lg bg-rose-50 text-rose-600 flex items-center justify-center">
                            <i className="fas fa-arrow-trend-down text-xs"></i>
                          </span>
                          <div>
                            <h4 className="text-sm font-black text-slate-700 uppercase tracking-tight">Gastos / Egresos</h4>
                            <p className="text-[10px] text-slate-400 font-medium">{gastosFiltrados.length} movimiento(s) registrados en caja</p>
                          </div>
                        </div>
                        <div className="text-right">
                          <p className="text-sm font-black text-rose-600">- {formatMoney(totalGastosFiltrado)}</p>
                          <p className="text-[9px] text-slate-400 uppercase tracking-wider font-bold">Total gastos</p>
                        </div>
                      </div>

                      {gastosFiltrados.length === 0 ? (
                        <div className="text-center py-8 text-slate-400 border border-dashed border-slate-200 rounded-xl">
                          <i className="fas fa-receipt text-2xl mb-2 opacity-30"></i>
                          <p className="font-medium text-sm">Sin gastos registrados para este período</p>
                        </div>
                      ) : (
                        <div className="border border-rose-200 rounded-xl overflow-hidden shadow-sm">
                          <table className="w-full text-left text-xs">
                            <thead>
                              <tr className="bg-rose-50 border-b border-rose-200 text-rose-700 font-bold uppercase tracking-wider text-[10px]">
                                <th className="px-3 py-2.5 text-center w-10">#</th>
                                <th className="px-3 py-2.5">N° Detalle</th>
                                <th className="px-3 py-2.5">Fecha</th>
                                <th className="px-3 py-2.5">Concepto / Observación</th>
                                <th className="px-3 py-2.5">Oficinista / Sucursal</th>
                                <th className="px-3 py-2.5">Estado</th>
                                <th className="px-3 py-2.5 text-right font-black">Monto</th>
                              </tr>
                            </thead>
                            <tbody className="divide-y divide-slate-100">
                              {gastosFiltrados.map((gasto, idx) => (
                                <tr key={gasto.id_gasto || idx} className="hover:bg-rose-50/50 transition-colors">
                                  <td className="px-3 py-2 text-center text-slate-400 font-medium">{idx + 1}</td>
                                  <td className="px-3 py-2 font-bold text-slate-700">#{gasto.numero_detalle ?? gasto.id_gasto}</td>
                                  <td className="px-3 py-2 text-slate-600 font-medium whitespace-nowrap">{formatFechaHora(gasto.fecha_gasto)}</td>
                                  <td className="px-3 py-2 text-slate-700">{gasto.observacion || '-'}</td>
                                  <td className="px-3 py-2 text-slate-500 text-[11px]">
                                    <span className="font-medium text-slate-700 block">{gasto.nombre_usuario || '-'}</span>
                                    <span className="text-[10px] text-slate-400">{gasto.nombre_sucursal || ''}</span>
                                  </td>
                                  <td className="px-3 py-2">
                                    <span className="inline-flex items-center px-2 py-0.5 rounded-full bg-slate-100 text-slate-600 font-bold text-[10px] uppercase">
                                      {gasto.estado || '-'}
                                    </span>
                                  </td>
                                  <td className="px-3 py-2 text-right font-black text-rose-600">- {formatMoney(gasto.monto_gasto)}</td>
                                </tr>
                              ))}
                            </tbody>
                            <tfoot>
                              <tr className="bg-rose-50 border-t-2 border-rose-200 font-bold">
                                <td colSpan={6} className="px-4 py-2.5 text-right uppercase text-rose-700">
                                  Total gastos ({gastosFiltrados.length} registros)
                                </td>
                                <td className="px-3 py-2.5 text-right font-black text-rose-700 text-sm">
                                  - {formatMoney(totalGastosFiltrado)}
                                </td>
                              </tr>
                            </tfoot>
                          </table>
                        </div>
                      )}
                    </div>
                  )}
                </div>
              )}
            </div>

            {/* Modal Footer */}
            <div className="px-6 py-3 bg-slate-50 border-t border-slate-200 flex items-center justify-between gap-4 flex-wrap">
              <div className="flex items-center gap-3 flex-wrap">
                <span className="text-xs text-slate-400 font-medium">
                  Mostrando datos actualizados del sistema de transporte
                </span>
                {modalMuestraGastos && (
                  <div className="flex items-center gap-3 text-xs">
                    <span className="font-bold text-emerald-700">Ventas: {formatMoney(totalFiltradoModal)}</span>
                    <span className="font-bold text-rose-600">Gastos: - {formatMoney(totalGastosFiltrado)}</span>
                    <span className="font-black text-slate-800">Neto: {formatMoney(totalFiltradoModal - totalGastosFiltrado)}</span>
                  </div>
                )}
              </div>
              <button
                onClick={cerrarModal}
                className="px-5 py-2 bg-slate-800 hover:bg-slate-900 text-white text-xs font-bold rounded-lg transition-colors shadow-sm"
              >
                Cerrar
              </button>
            </div>
          </div>
        </div>
      )}
    </div>
  );
};

export const RankingVentasPage = () => {
  const { seccion } = useParams();
  const { hasPermission } = useAuth();
  const seccionActiva = SECCIONES.some((item) => item.id === seccion) ? seccion : 'boleteria';
  const seccionConfig = SECCIONES.find((item) => item.id === seccionActiva) || SECCIONES[0];

  if (!hasPermission(seccionConfig.permission)) {
    return <Navigate to="/inicio" replace />;
  }
  return <RankingVentasContenido />;
};

