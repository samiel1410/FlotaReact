import { useCallback, useEffect, useState } from 'react';
import toast from 'react-hot-toast';
import Modal from '../../components/common/Modal';
import { dialog } from '../../components/common/dialog/dialog';
import { api } from '../../config/axios';
import { OperacionesService } from '../../services/operaciones.service';
import { fmtMoney } from '../../components/operaciones/MediosPagoEditor';

const ESTADOS = [
  { value: 'EN_CARTERA', label: 'En cartera (por cobrar)' },
  { value: 'COBRADO', label: 'Cobrados' },
  { value: 'RECHAZADO', label: 'Rechazados' },
  { value: 'ANULADO', label: 'Anulados' },
  { value: 'TODOS', label: 'Todos' },
];

const badgeEstado = (estado) => ({
  EN_CARTERA: 'bg-amber-100 text-amber-800 border-amber-200',
  COBRADO: 'bg-emerald-100 text-emerald-800 border-emerald-200',
  RECHAZADO: 'bg-rose-100 text-rose-800 border-rose-200',
  ANULADO: 'bg-slate-100 text-slate-600 border-slate-200',
}[estado] || 'bg-slate-100 text-slate-600 border-slate-200');

export const CarteraChequesPage = () => {
  const [rows, setRows] = useState([]);
  const [totales, setTotales] = useState({});
  const [loading, setLoading] = useState(false);
  const [filtros, setFiltros] = useState({ estado: 'EN_CARTERA', desde: '', hasta: '', buscar: '' });
  const [rechazo, setRechazo] = useState(null);
  const [motivoRechazo, setMotivoRechazo] = useState('');
  const [procesando, setProcesando] = useState(false);

  const cargar = useCallback(async (f = filtros) => {
    setLoading(true);
    try {
      const params = {};
      if (f.estado) params.estado = f.estado;
      if (f.desde) params.desde = f.desde;
      if (f.hasta) params.hasta = f.hasta;
      if (f.buscar.trim()) params.buscar = f.buscar.trim();
      const res = await OperacionesService.getCarteraCheques(params);
      if (!res.success) {
        toast.error(res.message || 'No se pudo cargar la cartera de cheques');
        setRows([]);
        return;
      }
      setRows(res.data || []);
      setTotales(res.totales || {});
    } finally {
      setLoading(false);
    }
  }, [filtros]);

  useEffect(() => { cargar(); }, []); // eslint-disable-line react-hooks/exhaustive-deps

  const verComprobante = async (idMedio) => {
    try {
      const res = await api.get(`/operaciones/pagos/archivo/${idMedio}`, { responseType: 'blob' });
      const url = URL.createObjectURL(res.data);
      window.open(url, '_blank', 'noopener');
      setTimeout(() => URL.revokeObjectURL(url), 30000);
    } catch {
      toast.error('Este cheque no tiene comprobante adjunto o no se pudo descargar.');
    }
  };

  const marcarCobrado = async (row) => {
    const r = await dialog.fire({
      title: '¿Marcar cheque como cobrado?',
      html: `Cheque <b>N° ${row.numero_comprobante}</b> · <b>${row.banco_nombre || 'Sin banco'}</b> · <b>${fmtMoney(row.monto)}</b><br/>Fecha de cobro: ${row.fecha_cobro ? String(row.fecha_cobro).slice(0, 10) : '-'}`,
      icon: 'question',
      showCancelButton: true,
      confirmButtonText: 'Sí, cobrado',
      cancelButtonText: 'Cancelar',
      confirmButtonColor: '#059669',
    });
    if (!r.isConfirmed) return;
    setProcesando(true);
    try {
      const res = await OperacionesService.marcarChequeCobrado({ id_pago_medio: row.id_pago_medio });
      if (!res.success) { toast.error(res.message || 'No se pudo actualizar el cheque'); return; }
      toast.success('Cheque marcado como cobrado');
      cargar();
    } finally { setProcesando(false); }
  };

  const confirmarRechazo = async () => {
    if (!rechazo || motivoRechazo.trim().length < 3) {
      toast.error('Ingrese el motivo del rechazo (mínimo 3 caracteres)');
      return;
    }
    const r = await dialog.fire({
      title: '¿Rechazar cheque?',
      html: 'Se revertirá el pago y se reabrirán las deudas u obligaciones asociadas.',
      icon: 'warning',
      showCancelButton: true,
      confirmButtonText: 'Sí, rechazar',
      cancelButtonText: 'Cancelar',
      confirmButtonColor: '#dc2626',
    });
    if (!r.isConfirmed) return;
    setProcesando(true);
    try {
      const res = await OperacionesService.rechazarCheque({ id_pago_medio: rechazo.id_pago_medio, motivo: motivoRechazo.trim() });
      if (!res.success) { toast.error(res.message || 'No se pudo rechazar el cheque'); return; }
      toast.success('Cheque rechazado; obligaciones reabiertas');
      setRechazo(null);
      setMotivoRechazo('');
      cargar();
    } finally { setProcesando(false); }
  };

  const inputCls = 'h-9 px-3 text-xs font-semibold bg-white border border-slate-200 rounded-lg focus:ring-2 focus:ring-indigo-500/20 focus:border-indigo-500 outline-none';

  return (
    <div className="p-4 md:p-6 max-w-7xl mx-auto space-y-4">
      <div className="flex flex-wrap items-start justify-between gap-3">
        <div>
          <h1 className="text-lg md:text-xl font-black text-slate-800 flex items-center gap-2">
            <i className="fas fa-money-check-dollar text-violet-600" /> Cartera de cheques
          </h1>
          <p className="text-xs text-slate-500 mt-1">Cheques recibidos en caja matriz, boletería, encomiendas y despachos. Controle su fecha de cobro, cobro efectivo o rechazo.</p>
        </div>
        <button onClick={() => cargar()} disabled={loading} className="h-9 px-3 rounded-lg border border-slate-200 bg-white text-xs font-bold text-slate-600 hover:bg-slate-50">
          <i className={`fas fa-rotate-right mr-1.5 ${loading ? 'fa-spin' : ''}`} />Actualizar
        </button>
      </div>

      <div className="grid grid-cols-2 md:grid-cols-4 gap-3">
        {[
          { key: 'en_cartera', label: 'En cartera', cls: 'text-amber-700 bg-amber-50 border-amber-200' },
          { key: 'cobrado', label: 'Cobrado', cls: 'text-emerald-700 bg-emerald-50 border-emerald-200' },
          { key: 'rechazado', label: 'Rechazado', cls: 'text-rose-700 bg-rose-50 border-rose-200' },
          { key: 'anulado', label: 'Anulado', cls: 'text-slate-600 bg-slate-50 border-slate-200' },
        ].map((c) => (
          <div key={c.key} className={`rounded-xl border p-3 ${c.cls}`}>
            <p className="text-[10px] font-black uppercase tracking-wider opacity-80">{c.label}</p>
            <p className="text-lg font-mono font-black">{fmtMoney(totales?.[c.key] || 0)}</p>
          </div>
        ))}
      </div>

      <div className="bg-white rounded-2xl border border-slate-200 shadow-sm overflow-hidden">
        <div className="p-3 border-b border-slate-100 flex flex-wrap items-end gap-2.5">
          <div>
            <label className="block text-[10px] font-black text-slate-400 uppercase mb-1">Estado</label>
            <select value={filtros.estado} onChange={(e) => setFiltros((f) => ({ ...f, estado: e.target.value }))} className={inputCls}>
              {ESTADOS.map((e) => <option key={e.value} value={e.value}>{e.label}</option>)}
            </select>
          </div>
          <div>
            <label className="block text-[10px] font-black text-slate-400 uppercase mb-1">Fecha cobro desde</label>
            <input type="date" value={filtros.desde} onChange={(e) => setFiltros((f) => ({ ...f, desde: e.target.value }))} className={inputCls} />
          </div>
          <div>
            <label className="block text-[10px] font-black text-slate-400 uppercase mb-1">Hasta</label>
            <input type="date" value={filtros.hasta} onChange={(e) => setFiltros((f) => ({ ...f, hasta: e.target.value }))} className={inputCls} />
          </div>
          <div className="flex-1 min-w-[180px]">
            <label className="block text-[10px] font-black text-slate-400 uppercase mb-1">Buscar</label>
            <input type="text" value={filtros.buscar} onChange={(e) => setFiltros((f) => ({ ...f, buscar: e.target.value }))} onKeyDown={(e) => { if (e.key === 'Enter') cargar(); }} placeholder="N° cheque, banco, pagador, pago..." className={`${inputCls} w-full`} />
          </div>
          <button onClick={() => cargar()} disabled={loading} className="h-9 px-4 rounded-lg bg-indigo-600 hover:bg-indigo-700 text-white text-xs font-bold">
            <i className="fas fa-magnifying-glass mr-1.5" />Consultar
          </button>
        </div>

        <div className="overflow-x-auto">
          <table className="min-w-full text-xs">
            <thead className="bg-slate-50 text-[10px] uppercase tracking-wider text-slate-500">
              <tr>
                <th className="px-3 py-2.5 text-left">Fecha cobro</th>
                <th className="px-3 py-2.5 text-left">Banco</th>
                <th className="px-3 py-2.5 text-left">N° cheque</th>
                <th className="px-3 py-2.5 text-left">Pagador / Socio</th>
                <th className="px-3 py-2.5 text-right">Valor</th>
                <th className="px-3 py-2.5 text-left">Estado</th>
                <th className="px-3 py-2.5 text-left">Registrado</th>
                <th className="px-3 py-2.5 text-center">Acciones</th>
              </tr>
            </thead>
            <tbody className="divide-y divide-slate-100">
              {loading ? (
                <tr><td colSpan={8} className="py-10 text-center text-slate-400"><i className="fas fa-spinner fa-spin mr-2" />Cargando cartera...</td></tr>
              ) : rows.length === 0 ? (
                <tr><td colSpan={8} className="py-10 text-center text-slate-400 font-semibold">No hay cheques para los filtros seleccionados.</td></tr>
              ) : rows.map((r) => (
                <tr key={r.id_pago_medio} className="hover:bg-slate-50/70">
                  <td className="px-3 py-2.5 font-mono font-bold text-slate-700 whitespace-nowrap">{r.fecha_cobro ? String(r.fecha_cobro).slice(0, 10) : '-'}</td>
                  <td className="px-3 py-2.5 font-semibold text-slate-700">{r.banco_nombre || '-'}</td>
                  <td className="px-3 py-2.5 font-mono font-bold text-slate-800">{r.numero_comprobante}</td>
                  <td className="px-3 py-2.5 text-slate-600">
                    <div>{r.pagador || r.socio_nombre || '-'}</div>
                    {r.numero_convenio && <div className="text-[10px] text-indigo-600 font-bold">Convenio {r.numero_convenio}</div>}
                  </td>
                  <td className="px-3 py-2.5 text-right font-mono font-black text-slate-800">{fmtMoney(r.monto)}</td>
                  <td className="px-3 py-2.5">
                    <span className={`inline-block px-2 py-0.5 rounded-full border text-[10px] font-black ${badgeEstado(r.estado)}`}>{String(r.estado || '').replace('_', ' ')}</span>
                    {r.motivo_rechazo && <p className="text-[10px] text-rose-600 mt-1 max-w-[160px] truncate" title={r.motivo_rechazo}>{r.motivo_rechazo}</p>}
                  </td>
                  <td className="px-3 py-2.5 text-slate-500 whitespace-nowrap">{String(r.fecha_pago || '').slice(0, 16)}<div className="text-[10px] text-slate-400">Pago #{r.id_pago}{r.nombre_sucursal ? ` · ${r.nombre_sucursal}` : ''}</div></td>
                  <td className="px-3 py-2.5">
                    <div className="flex items-center justify-center gap-1.5">
                      {r.estado === 'EN_CARTERA' && (
                        <>
                          <button onClick={() => marcarCobrado(r)} disabled={procesando} className="px-2 py-1 rounded-lg bg-emerald-50 text-emerald-700 border border-emerald-200 font-bold hover:bg-emerald-100 disabled:opacity-50" title="Marcar cobrado">
                            <i className="fas fa-check mr-1" />Cobrado
                          </button>
                          <button onClick={() => { setRechazo(r); setMotivoRechazo(''); }} disabled={procesando} className="px-2 py-1 rounded-lg bg-rose-50 text-rose-700 border border-rose-200 font-bold hover:bg-rose-100 disabled:opacity-50" title="Rechazar cheque">
                            <i className="fas fa-xmark mr-1" />Rechazar
                          </button>
                        </>
                      )}
                      <button onClick={() => verComprobante(r.id_pago_medio)} className="w-7 h-7 rounded-lg bg-slate-100 text-slate-600 hover:bg-slate-200" title="Ver comprobante adjunto">
                        <i className="fas fa-paperclip" />
                      </button>
                    </div>
                  </td>
                </tr>
              ))}
            </tbody>
          </table>
        </div>
      </div>

      {rechazo && (
        <Modal isOpen={true} onClose={() => { if (!procesando) setRechazo(null); }} title="Rechazar cheque" width="max-w-md">
          <div className="space-y-4">
            <div className="rounded-xl bg-rose-50 border border-rose-200 p-3 text-xs text-rose-800">
              Cheque <b>N° {rechazo.numero_comprobante}</b> · {rechazo.banco_nombre} · <b>{fmtMoney(rechazo.monto)}</b>. Al rechazarlo se revierte el pago y las obligaciones asociadas vuelven a quedar pendientes.
            </div>
            <div>
              <label className="block text-xs font-bold text-slate-700 mb-1">Motivo del rechazo *</label>
              <textarea rows={3} value={motivoRechazo} onChange={(e) => setMotivoRechazo(e.target.value)} placeholder="Ej: fondos insuficientes, cuenta cerrada, firma no conforme..." className="w-full p-2.5 text-xs border border-slate-200 rounded-xl focus:ring-2 focus:ring-rose-500/20 focus:border-rose-500 outline-none" />
            </div>
            <div className="flex justify-end gap-2">
              <button onClick={() => setRechazo(null)} disabled={procesando} className="px-4 py-2 text-xs font-bold bg-slate-100 text-slate-600 rounded-xl hover:bg-slate-200">Cancelar</button>
              <button onClick={confirmarRechazo} disabled={procesando} className="px-4 py-2 text-xs font-bold bg-rose-600 text-white rounded-xl hover:bg-rose-700 disabled:opacity-50">
                {procesando ? <i className="fas fa-spinner fa-spin mr-1" /> : <i className="fas fa-ban mr-1" />}Rechazar y revertir pago
              </button>
            </div>
          </div>
        </Modal>
      )}
    </div>
  );
};

export default CarteraChequesPage;
