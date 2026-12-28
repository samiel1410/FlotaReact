import { useCallback, useEffect, useState } from 'react';
import toast from 'react-hot-toast';
import { OperacionesService } from '../../services/operaciones.service';
import { fmtMoney, hoyLocalISO } from '../../components/operaciones/MediosPagoEditor';

const inputCls = 'h-9 px-3 text-xs font-semibold bg-white border border-slate-200 rounded-lg focus:ring-2 focus:ring-indigo-500/20 focus:border-indigo-500 outline-none';
const MODULOS = [
  { value: '', label: 'Todas las cajas' },
  { value: 'CAJA_RETENCIONES', label: 'Caja de Cobros / Retenciones' },
  { value: 'CAJA_BOLETERIA', label: 'Caja Boletería' },
  { value: 'CAJA_ENCOMIENDAS', label: 'Caja Encomiendas' },
  { value: 'CAJA_NOTA_VENTA', label: 'Caja Notas de Venta' },
];

export const ResumenCajaPage = () => {
  const [filtros, setFiltros] = useState({ fecha_desde: hoyLocalISO(), fecha_hasta: hoyLocalISO(), caja_modulo: '', id_caja: '' });
  const [data, setData] = useState([]);
  const [totales, setTotales] = useState({});
  const [cheques, setCheques] = useState([]);
  const [loading, setLoading] = useState(false);

  const cargar = useCallback(async (f = filtros) => {
    setLoading(true);
    try {
      const params = {};
      if (f.fecha_desde) params.fecha_desde = f.fecha_desde;
      if (f.fecha_hasta) params.fecha_hasta = f.fecha_hasta;
      if (f.caja_modulo) params.caja_modulo = f.caja_modulo;
      if (f.id_caja) params.id_caja = f.id_caja;
      const res = await OperacionesService.getResumenCaja(params);
      if (!res.success) { toast.error(res.message || 'No se pudo obtener el resumen de caja'); setData([]); return; }
      setData(Array.isArray(res.data) ? res.data : []);
      setTotales(res.totales || {});
      setCheques(Array.isArray(res.cheques_detalle) ? res.cheques_detalle : []);
    } finally { setLoading(false); }
  }, [filtros]);

  useEffect(() => { cargar(); }, []); // eslint-disable-line react-hooks/exhaustive-deps

  return (
    <div className="p-4 md:p-6 max-w-7xl mx-auto space-y-4">
      <div>
        <h1 className="text-lg md:text-xl font-black text-slate-800 flex items-center gap-2"><i className="fas fa-cash-register text-emerald-600" /> Resumen de cajas por medios de pago</h1>
        <p className="text-xs text-slate-500 mt-1">Totales cobrados en efectivo, transferencias/depósitos y cheques por caja. Detalle de cheques con banco, número, valor y fecha de cobro.</p>
      </div>

      <div className="bg-white rounded-2xl border border-slate-200 shadow-sm p-3.5 flex flex-wrap items-end gap-2.5">
        <div><label className="block text-[10px] font-black text-slate-400 uppercase mb-1">Desde</label><input type="date" value={filtros.fecha_desde} onChange={(e) => setFiltros((f) => ({ ...f, fecha_desde: e.target.value }))} className={inputCls} /></div>
        <div><label className="block text-[10px] font-black text-slate-400 uppercase mb-1">Hasta</label><input type="date" value={filtros.fecha_hasta} onChange={(e) => setFiltros((f) => ({ ...f, fecha_hasta: e.target.value }))} className={inputCls} /></div>
        <div><label className="block text-[10px] font-black text-slate-400 uppercase mb-1">Módulo de caja</label><select value={filtros.caja_modulo} onChange={(e) => setFiltros((f) => ({ ...f, caja_modulo: e.target.value }))} className={inputCls}>{MODULOS.map((m) => <option key={m.value} value={m.value}>{m.label}</option>)}</select></div>
        <div><label className="block text-[10px] font-black text-slate-400 uppercase mb-1">ID de caja (opcional)</label><input type="number" min="1" value={filtros.id_caja} onChange={(e) => setFiltros((f) => ({ ...f, id_caja: e.target.value }))} placeholder="Ej: 15" className={`${inputCls} w-32`} /></div>
        <button onClick={() => cargar()} disabled={loading} className="h-9 px-4 rounded-lg bg-indigo-600 hover:bg-indigo-700 text-white text-xs font-bold disabled:opacity-50"><i className={`fas ${loading ? 'fa-spinner fa-spin' : 'fa-magnifying-glass'} mr-1.5`} />Consultar</button>
      </div>

      <div className="grid grid-cols-2 lg:grid-cols-5 gap-3">
        <div className="rounded-xl border border-emerald-200 bg-emerald-50 p-3"><p className="text-[10px] font-black text-emerald-600 uppercase">Efectivo</p><p className="text-xl font-black font-mono text-emerald-800">{fmtMoney(totales.efectivo)}</p></div>
        <div className="rounded-xl border border-blue-200 bg-blue-50 p-3"><p className="text-[10px] font-black text-blue-600 uppercase">Transferencias / depósitos</p><p className="text-xl font-black font-mono text-blue-800">{fmtMoney(totales.transferencias)}</p></div>
        <div className="rounded-xl border border-violet-200 bg-violet-50 p-3"><p className="text-[10px] font-black text-violet-600 uppercase">Cheques (total vigente)</p><p className="text-xl font-black font-mono text-violet-800">{fmtMoney(totales.cheques)}</p></div>
        <div className="rounded-xl border border-amber-200 bg-amber-50 p-3"><p className="text-[10px] font-black text-amber-600 uppercase">Cheques en cartera</p><p className="text-xl font-black font-mono text-amber-800">{fmtMoney(totales.cheques_en_cartera)}</p></div>
        <div className="rounded-xl border border-slate-200 bg-slate-50 p-3"><p className="text-[10px] font-black text-slate-500 uppercase">Pagos registrados</p><p className="text-xl font-black font-mono text-slate-800">{totales.cantidad_pagos || 0}</p></div>
      </div>

      <div className="bg-white rounded-2xl border border-slate-200 shadow-sm overflow-hidden">
        <div className="px-4 py-3 border-b border-slate-100"><h2 className="text-xs font-black text-slate-700 uppercase tracking-wider">Detalle por caja</h2></div>
        <div className="overflow-x-auto">
          <table className="min-w-full text-xs">
            <thead className="bg-slate-50 text-[10px] uppercase tracking-wider text-slate-500"><tr><th className="px-3 py-2.5 text-left">Módulo</th><th className="px-3 py-2.5 text-left">Caja</th><th className="px-3 py-2.5 text-left">Oficina</th><th className="px-3 py-2.5 text-center">Pagos</th><th className="px-3 py-2.5 text-right">Efectivo</th><th className="px-3 py-2.5 text-right">Transferencias</th><th className="px-3 py-2.5 text-right">Cheques</th><th className="px-3 py-2.5 text-right">En cartera</th><th className="px-3 py-2.5 text-right">Cobrados</th><th className="px-3 py-2.5 text-center">Ver cheques</th></tr></thead>
            <tbody className="divide-y divide-slate-100">
              {loading ? <tr><td colSpan={10} className="py-10 text-center text-slate-400"><i className="fas fa-spinner fa-spin mr-2" />Cargando resumen...</td></tr>
              : data.length === 0 ? <tr><td colSpan={10} className="py-10 text-center text-slate-400 font-semibold">No hay cobros con medios de pago registrados en el rango seleccionado.</td></tr>
              : data.map((r, idx) => (
                <tr key={`${r.caja_modulo}-${r.id_caja}-${idx}`} className="hover:bg-slate-50/70">
                  <td className="px-3 py-2.5 font-bold text-slate-700">{MODULOS.find((m) => m.value === r.caja_modulo)?.label || r.caja_modulo}</td>
                  <td className="px-3 py-2.5 font-mono font-bold text-indigo-700">#{r.id_caja || '-'}</td>
                  <td className="px-3 py-2.5 text-slate-600">{r.nombre_sucursal || '-'}</td>
                  <td className="px-3 py-2.5 text-center font-bold">{r.cantidad_pagos}</td>
                  <td className="px-3 py-2.5 text-right font-mono font-bold text-emerald-700">{fmtMoney(r.efectivo)}</td>
                  <td className="px-3 py-2.5 text-right font-mono font-bold text-blue-700">{fmtMoney(r.transferencias)}</td>
                  <td className="px-3 py-2.5 text-right font-mono text-violet-700">{fmtMoney(r.cheques)}</td>
                  <td className="px-3 py-2.5 text-right font-mono text-amber-700">{fmtMoney(r.cheques_en_cartera)}</td>
                  <td className="px-3 py-2.5 text-right font-mono text-slate-600">{fmtMoney(r.cheques_cobrados)}</td>
                  <td className="px-3 py-2.5 text-center"><button onClick={() => setFiltros((f) => ({ ...f, caja_modulo: r.caja_modulo, id_caja: String(r.id_caja || '') }))} className="px-2 py-1 rounded-lg bg-violet-50 text-violet-700 border border-violet-200 font-bold hover:bg-violet-100">Ver cheques</button></td>
                </tr>
              ))}
            </tbody>
          </table>
        </div>
        <p className="px-4 py-2.5 text-[10px] text-slate-400 font-semibold">Para ver el detalle de cheques de una caja, pulse «Ver cheques» y luego «Consultar» con el rango de fechas deseado.</p>
      </div>

      {filtros.caja_modulo && filtros.id_caja && (
        <div className="bg-white rounded-2xl border border-slate-200 shadow-sm overflow-hidden">
          <div className="px-4 py-3 border-b border-slate-100 flex items-center justify-between"><h2 className="text-xs font-black text-slate-700 uppercase tracking-wider">Cheques de la caja #{filtros.id_caja}</h2><span className="text-[10px] font-bold text-slate-400">{cheques.length} cheque(s)</span></div>
          <div className="overflow-x-auto">
            <table className="min-w-full text-xs">
              <thead className="bg-slate-50 text-[10px] uppercase tracking-wider text-slate-500"><tr><th className="px-3 py-2.5 text-left">Fecha cobro</th><th className="px-3 py-2.5 text-left">Banco</th><th className="px-3 py-2.5 text-left">N° cheque</th><th className="px-3 py-2.5 text-left">Pagador / Socio</th><th className="px-3 py-2.5 text-right">Valor</th><th className="px-3 py-2.5 text-left">Estado</th></tr></thead>
              <tbody className="divide-y divide-slate-100">
                {cheques.length === 0 ? <tr><td colSpan={6} className="py-8 text-center text-slate-400 font-semibold">Esta caja no registra cheques en el rango consultado.</td></tr>
                : cheques.map((c) => (
                  <tr key={c.id_pago_medio}>
                    <td className="px-3 py-2.5 font-mono font-bold text-slate-700">{c.fecha_cobro ? String(c.fecha_cobro).slice(0, 10) : '-'}</td>
                    <td className="px-3 py-2.5 font-semibold">{c.banco_nombre || '-'}</td>
                    <td className="px-3 py-2.5 font-mono font-bold text-slate-800">{c.numero_comprobante}</td>
                    <td className="px-3 py-2.5 text-slate-600">{c.socio_nombre || '-'}</td>
                    <td className="px-3 py-2.5 text-right font-mono font-black text-slate-800">{fmtMoney(c.monto)}</td>
                    <td className="px-3 py-2.5"><span className={`px-2 py-0.5 rounded-full text-[10px] font-black ${c.estado === 'EN_CARTERA' ? 'bg-amber-100 text-amber-800' : c.estado === 'COBRADO' ? 'bg-emerald-100 text-emerald-800' : 'bg-rose-100 text-rose-800'}`}>{String(c.estado || '').replace('_', ' ')}</span></td>
                  </tr>
                ))}
              </tbody>
            </table>
          </div>
        </div>
      )}
    </div>
  );
};

export default ResumenCajaPage;
