import { useCallback, useEffect, useMemo, useState } from 'react';
import toast from 'react-hot-toast';
import { api } from '../../config/axios';
import { OperacionesService } from '../../services/operaciones.service';
import { hoyLocalISO } from '../../components/operaciones/MediosPagoEditor';

const inputCls = 'h-9 px-3 text-xs font-semibold bg-white border border-slate-200 rounded-lg focus:ring-2 focus:ring-indigo-500/20 focus:border-indigo-500 outline-none';
const ESTADOS = [
  { value: 'TODOS', label: 'Todos los estados', cls: 'bg-slate-100 text-slate-700', dot: 'bg-slate-400' },
  { value: 'CUMPLIDO', label: 'Cumplió turno', cls: 'bg-emerald-100 text-emerald-800 border-emerald-200', dot: 'bg-emerald-500' },
  { value: 'EN_RUTA', label: 'En ruta', cls: 'bg-blue-100 text-blue-800 border-blue-200', dot: 'bg-blue-500' },
  { value: 'PROGRAMADO', label: 'Programado', cls: 'bg-sky-50 text-sky-700 border-sky-200', dot: 'bg-sky-400' },
  { value: 'NO_GENERADO', label: 'No generado', cls: 'bg-slate-100 text-slate-600 border-slate-200', dot: 'bg-slate-400' },
  { value: 'NO_CUMPLIO', label: 'No cumplió', cls: 'bg-rose-100 text-rose-800 border-rose-200', dot: 'bg-rose-500' },
  { value: 'PENDIENTE_CIERRE', label: 'Pendiente de cierre', cls: 'bg-amber-100 text-amber-800 border-amber-200', dot: 'bg-amber-500' },
  { value: 'CANCELADO', label: 'Cancelado', cls: 'bg-slate-200 text-slate-600 border-slate-300', dot: 'bg-slate-500' },
];
const estadoMeta = (codigo) => ESTADOS.find((e) => e.value === codigo) || ESTADOS[0];

export const TableroTurnosPage = () => {
  const [fecha, setFecha] = useState(hoyLocalISO());
  const [filtros, setFiltros] = useState({ id_sucursal: '', id_ruta: '', id_bus: '', estado: 'TODOS', buscar: '' });
  const [sucursales, setSucursales] = useState([]);
  const [rutas, setRutas] = useState([]);
  const [buses, setBuses] = useState([]);
  const [rows, setRows] = useState([]);
  const [resumen, setResumen] = useState({});
  const [loading, setLoading] = useState(false);

  useEffect(() => {
    Promise.allSettled([
      api.get('/sucursal/sucursalListar', { params: { limit: 200 } }),
      api.get('/rutas/rutasSeleccionCombo'),
      api.get('/buses/seleccionarBusesCombo'),
    ]).then(([s, r, b]) => {
      if (s.status === 'fulfilled') {
        const lista = Array.isArray(s.value.data?.data) ? s.value.data.data : (Array.isArray(s.value.data) ? s.value.data : []);
        setSucursales(lista);
      }
      if (r.status === 'fulfilled') {
        const lista = Array.isArray(r.value.data?.data) ? r.value.data.data : (Array.isArray(r.value.data) ? r.value.data : []);
        setRutas(lista);
      }
      if (b.status === 'fulfilled') {
        const lista = Array.isArray(b.value.data?.data) ? b.value.data.data : (Array.isArray(b.value.data) ? b.value.data : []);
        setBuses(lista);
      }
    });
  }, []);

  const cargar = useCallback(async (f = filtros, dia = fecha) => {
    setLoading(true);
    try {
      const params = { fecha: dia };
      if (f.id_sucursal) params.id_sucursal = f.id_sucursal;
      if (f.id_ruta) params.id_ruta = f.id_ruta;
      if (f.id_bus) params.id_bus = f.id_bus;
      if (f.estado && f.estado !== 'TODOS') params.estado = f.estado;
      if (f.buscar.trim()) params.buscar = f.buscar.trim();
      const res = await OperacionesService.getTableroTurnos(params);
      if (!res.success) { toast.error(res.message || 'No se pudo cargar el tablero de turnos'); setRows([]); setResumen({}); return; }
      setRows(Array.isArray(res.data) ? res.data : []);
      setResumen(res.resumen || {});
    } finally { setLoading(false); }
  }, [filtros, fecha]);

  useEffect(() => { cargar(filtros, fecha); }, [fecha]); // eslint-disable-line react-hooks/exhaustive-deps

  const totales = useMemo(() => {
    const counts = {};
    rows.forEach((r) => { counts[r.estado_calculado] = (counts[r.estado_calculado] || 0) + 1; });
    return counts;
  }, [rows]);

  const cambiarFiltro = (campo, valor) => {
    const next = { ...filtros, [campo]: valor };
    setFiltros(next);
    if (campo !== 'buscar') cargar(next, fecha);
  };

  return (
    <div className="p-4 md:p-6 max-w-7xl mx-auto space-y-4">
      <div className="flex flex-wrap items-start justify-between gap-3">
        <div>
          <h1 className="text-lg md:text-xl font-black text-slate-800 flex items-center gap-2"><i className="fas fa-table-list text-indigo-600" /> Tablero de turnos por día</h1>
          <p className="text-xs text-slate-500 mt-1">Consulte las frecuencias y qué unidades cumplieron el turno, están en ruta, no lo generaron o no cumplieron.</p>
        </div>
        <button onClick={() => cargar()} disabled={loading} className="h-9 px-3 rounded-lg border border-slate-200 bg-white text-xs font-bold text-slate-600 hover:bg-slate-50"><i className={`fas fa-rotate-right mr-1.5 ${loading ? 'fa-spin' : ''}`} />Actualizar</button>
      </div>

      <div className="grid grid-cols-2 sm:grid-cols-3 lg:grid-cols-7 gap-2.5">
        <div className="rounded-xl border border-slate-200 bg-white p-3">
          <p className="text-[10px] font-black text-slate-400 uppercase">Total turnos</p>
          <p className="text-xl font-black text-slate-800 font-mono">{rows.length}</p>
        </div>
        {ESTADOS.slice(1).map((e) => (
          <button key={e.value} type="button" onClick={() => cambiarFiltro('estado', e.value === filtros.estado ? 'TODOS' : e.value)} className={`rounded-xl border p-3 text-left transition-all hover:shadow-sm ${e.cls} ${filtros.estado === e.value ? 'ring-2 ring-indigo-400' : ''}`}>
            <p className="text-[10px] font-black uppercase opacity-80 flex items-center gap-1"><span className={`h-2 w-2 rounded-full ${e.dot}`} />{e.label}</p>
            <p className="text-xl font-black font-mono">{totales[e.value] || 0}</p>
          </button>
        ))}
      </div>

      <div className="bg-white rounded-2xl border border-slate-200 shadow-sm overflow-hidden">
        <div className="p-3 border-b border-slate-100 flex flex-wrap items-end gap-2.5">
          <div><label className="block text-[10px] font-black text-slate-400 uppercase mb-1">Día a consultar *</label><input type="date" value={fecha} onChange={(e) => setFecha(e.target.value)} className={inputCls} /></div>
          <div><label className="block text-[10px] font-black text-slate-400 uppercase mb-1">Oficina</label><select value={filtros.id_sucursal} onChange={(e) => cambiarFiltro('id_sucursal', e.target.value)} className={inputCls}><option value="">Todas</option>{sucursales.map((s) => <option key={s.id_sucursal} value={s.id_sucursal}>{s.nombre_sucursal}</option>)}</select></div>
          <div><label className="block text-[10px] font-black text-slate-400 uppercase mb-1">Ruta / frecuencia</label><select value={filtros.id_ruta} onChange={(e) => cambiarFiltro('id_ruta', e.target.value)} className={`${inputCls} max-w-[220px]`}><option value="">Todas</option>{rutas.map((r) => <option key={r.id_rutas} value={r.id_rutas}>{r.nombre_rutas}</option>)}</select></div>
          <div><label className="block text-[10px] font-black text-slate-400 uppercase mb-1">Bus</label><select value={filtros.id_bus} onChange={(e) => cambiarFiltro('id_bus', e.target.value)} className={inputCls}><option value="">Todos</option>{buses.map((b) => <option key={b.id_buses} value={b.id_buses}>Bus {b.disco_buses}</option>)}</select></div>
          <div><label className="block text-[10px] font-black text-slate-400 uppercase mb-1">Estado</label><select value={filtros.estado} onChange={(e) => cambiarFiltro('estado', e.target.value)} className={inputCls}>{ESTADOS.map((e) => <option key={e.value} value={e.value}>{e.label}</option>)}</select></div>
          <div className="flex-1 min-w-[160px]"><label className="block text-[10px] font-black text-slate-400 uppercase mb-1">Buscar</label><input type="text" value={filtros.buscar} onChange={(e) => setFiltros((f) => ({ ...f, buscar: e.target.value }))} onKeyDown={(e) => { if (e.key === 'Enter') cargar(); }} placeholder="Ruta, hora, bus, conductor..." className={`${inputCls} w-full`} /></div>
          <button onClick={() => cargar()} disabled={loading} className="h-9 px-4 rounded-lg bg-indigo-600 hover:bg-indigo-700 text-white text-xs font-bold"><i className="fas fa-magnifying-glass mr-1.5" />Consultar</button>
        </div>

        <div className="overflow-x-auto">
          <table className="min-w-full text-xs">
            <thead className="bg-slate-50 text-[10px] uppercase tracking-wider text-slate-500">
              <tr><th className="px-3 py-2.5 text-left">Hora</th><th className="px-3 py-2.5 text-left">Ruta / frecuencia</th><th className="px-3 py-2.5 text-left">Oficina origen</th><th className="px-3 py-2.5 text-left">Unidad</th><th className="px-3 py-2.5 text-left">Conductor</th><th className="px-3 py-2.5 text-left">Estado</th><th className="px-3 py-2.5 text-center">Viaje</th><th className="px-3 py-2.5 text-center">Despachos</th><th className="px-3 py-2.5 text-left">Último despacho</th></tr>
            </thead>
            <tbody className="divide-y divide-slate-100">
              {loading ? <tr><td colSpan={9} className="py-10 text-center text-slate-400"><i className="fas fa-spinner fa-spin mr-2" />Cargando turnos...</td></tr>
              : rows.length === 0 ? <tr><td colSpan={9} className="py-10 text-center text-slate-400 font-semibold">No hay turnos para el día y filtros seleccionados.</td></tr>
              : rows.map((r, idx) => {
                const meta = estadoMeta(r.estado_calculado);
                return (
                  <tr key={`${r.id_viaje || 'freq'}-${r.id_rutas}-${r.hora_salida}-${idx}`} className="hover:bg-slate-50/70">
                    <td className="px-3 py-2.5 font-mono font-black text-slate-800 whitespace-nowrap">{String(r.hora_salida || '').slice(0, 5) || '--:--'}</td>
                    <td className="px-3 py-2.5 font-bold text-slate-700">{r.ruta || r.nombre_rutas || '-'}{r.es_viaje_extra ? <span className="ml-1.5 text-[9px] font-black px-1.5 py-0.5 rounded bg-purple-100 text-purple-700">EXTRA</span> : null}</td>
                    <td className="px-3 py-2.5 text-slate-600">{r.oficina_origen || '-'}</td>
                    <td className="px-3 py-2.5 font-bold text-slate-700">{r.disco_buses ? `Bus ${r.disco_buses}` : (r.unidad || <span className="text-slate-400 font-normal">Sin asignar</span>)}{r.placa_buses && <span className="block text-[10px] font-mono text-slate-400">{r.placa_buses}</span>}</td>
                    <td className="px-3 py-2.5 text-slate-600">{r.chofer_viajes || '-'}</td>
                    <td className="px-3 py-2.5"><span className={`inline-flex items-center gap-1.5 px-2 py-0.5 rounded-full border text-[10px] font-black ${meta.cls}`}><span className={`h-1.5 w-1.5 rounded-full ${meta.dot}`} />{r.estado_label || meta.label}</span></td>
                    <td className="px-3 py-2.5 text-center font-mono text-slate-600">{r.id_viaje ? `#${r.id_viaje}` : '-'}</td>
                    <td className="px-3 py-2.5 text-center font-bold text-slate-700">{Number(r.despachos_count || 0)}</td>
                    <td className="px-3 py-2.5 text-slate-500 whitespace-nowrap">{r.ultimo_despacho ? String(r.ultimo_despacho).slice(0, 16) : '-'}</td>
                  </tr>
                );
              })}
            </tbody>
          </table>
        </div>
        <div className="px-4 py-2.5 border-t border-slate-100 text-[10px] text-slate-400 font-semibold">
          Fecha de consulta: {fecha} · {rows.length} turno(s) listado(s) · Estado «Cumplió turno» = viaje despachado con todas las oficinas liquidadas (estado 2).
        </div>
      </div>
    </div>
  );
};

export default TableroTurnosPage;
