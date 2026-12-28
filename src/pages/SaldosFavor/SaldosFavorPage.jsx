import { useCallback, useEffect, useMemo, useState } from 'react';
import toast from 'react-hot-toast';
import Modal from '../../components/common/Modal';
import AperturaCajaCobrosModal from '../../components/common/AperturaCajaCobrosModal';
import { api } from '../../config/axios';
import { cajaCobrosService } from '../../services/cajaCobros.service';
import { OperacionesService } from '../../services/operaciones.service';
import { fmtMoney } from '../../components/operaciones/MediosPagoEditor';

const inputCls = 'h-9 px-3 text-xs font-semibold bg-white border border-slate-200 rounded-lg focus:ring-2 focus:ring-indigo-500/20 focus:border-indigo-500 outline-none w-full';
const labelCls = 'block text-[10px] font-black text-slate-500 uppercase tracking-wider mb-1';

const AplicarSaldoModal = ({ saldo, onClose, onSuccess }) => {
  const [deudas, setDeudas] = useState([]);
  const [loading, setLoading] = useState(true);
  const [idDeuda, setIdDeuda] = useState('');
  const [monto, setMonto] = useState(String(Number(saldo.saldo || 0).toFixed(2)));
  const [guardando, setGuardando] = useState(false);

  useEffect(() => {
    let activo = true;
    (async () => {
      if (!saldo.id_socio) { setLoading(false); return; }
      try {
        const res = await api.get('/deuda/carteraSocio', { params: { id_socio: saldo.id_socio } });
        if (!activo) return;
        const lista = (res.data?.data || []).filter((d) => d.fuente !== 'cobro' && Number(d.saldo_pendiente) > 0 && !['pagado', 'anulado'].includes(String(d.estado || '').toLowerCase()));
        setDeudas(lista);
        if (lista[0]) {
          setIdDeuda(String(lista[0].id_deuda));
          setMonto(String(Math.min(Number(saldo.saldo || 0), Number(lista[0].saldo_pendiente || 0)).toFixed(2)));
        }
      } catch { if (activo) toast.error('No se pudo cargar las deudas del socio'); }
      finally { if (activo) setLoading(false); }
    })();
    return () => { activo = false; };
  }, [saldo]);

  const deudaSel = useMemo(() => deudas.find((d) => String(d.id_deuda) === String(idDeuda)), [deudas, idDeuda]);

  const guardar = async () => {
    const m = Number(monto);
    if (!deudaSel) { toast.error('Seleccione la deuda a pagar'); return; }
    if (!(m > 0)) { toast.error('Ingrese un monto mayor a cero'); return; }
    if (m > Number(saldo.saldo) + 0.009) { toast.error('El monto supera el saldo a favor disponible'); return; }
    if (m > Number(deudaSel.saldo_pendiente) + 0.009) { toast.error('El monto supera el saldo de la deuda'); return; }
    setGuardando(true);
    try {
      const res = await OperacionesService.aplicarSaldoFavor({ id_saldo_favor: saldo.id_saldo_favor, id_deuda: Number(idDeuda), monto: m });
      if (!res.success) { toast.error(res.message || 'No se pudo aplicar el saldo a favor'); return; }
      toast.success(`Saldo aplicado. Nuevo saldo a favor: ${fmtMoney(res.data?.saldo_restante)}`);
      onSuccess?.(); onClose?.();
    } finally { setGuardando(false); }
  };

  return (
    <Modal isOpen={true} onClose={onClose} title="Aplicar saldo a favor a una deuda" width="max-w-lg">
      <div className="space-y-4">
        <div className="rounded-xl bg-slate-50 border border-slate-200 p-3 text-xs">
          <p className="text-slate-500">Socio: <b className="text-slate-800">{saldo.socio_nombre || '-'}</b>{saldo.disco_buses ? ` · Bus ${saldo.disco_buses}` : ''}</p>
          <p className="text-slate-500">Saldo a favor disponible: <b className="font-mono text-emerald-700">{fmtMoney(saldo.saldo)}</b></p>
        </div>
        {loading ? <p className="py-6 text-center text-xs text-slate-400"><i className="fas fa-spinner fa-spin mr-2" />Cargando deudas del socio...</p>
        : deudas.length === 0 ? <p className="py-4 text-center text-xs text-amber-700 bg-amber-50 rounded-xl border border-amber-200">El socio no tiene deudas pendientes para aplicar el saldo a favor.</p>
        : (
          <>
            <div>
              <label className={labelCls}>Deuda a pagar *</label>
              <select value={idDeuda} onChange={(e) => { setIdDeuda(e.target.value); const d = deudas.find((x) => String(x.id_deuda) === e.target.value); if (d) setMonto(String(Math.min(Number(saldo.saldo || 0), Number(d.saldo_pendiente || 0)).toFixed(2))); }} className={inputCls}>
                {deudas.map((d) => <option key={d.id_deuda} value={d.id_deuda}>{d.concepto} · saldo {fmtMoney(d.saldo_pendiente)} {d.disco_buses ? `· Bus ${d.disco_buses}` : ''}</option>)}
              </select>
            </div>
            <div><label className={labelCls}>Monto a aplicar ($) *</label><input type="number" min="0.01" max={Math.min(Number(saldo.saldo || 0), Number(deudaSel?.saldo_pendiente || 0))} step="0.01" value={monto} onChange={(e) => setMonto(e.target.value)} className={`${inputCls} font-mono font-black text-emerald-700`} /></div>
            <div className="flex justify-end gap-2 pt-2 border-t border-slate-100">
              <button onClick={onClose} disabled={guardando} className="px-4 py-2 text-xs font-bold bg-slate-100 text-slate-600 rounded-xl hover:bg-slate-200">Cancelar</button>
              <button onClick={guardar} disabled={guardando} className="px-5 py-2 text-xs font-bold bg-emerald-600 text-white rounded-xl hover:bg-emerald-700 disabled:opacity-50">{guardando ? <i className="fas fa-spinner fa-spin mr-1.5" /> : <i className="fas fa-check mr-1.5" />}Aplicar saldo</button>
            </div>
          </>
        )}
      </div>
    </Modal>
  );
};

const DevolverSaldoModal = ({ saldo, onClose, onSuccess }) => {
  const [monto, setMonto] = useState(String(Number(saldo.saldo || 0).toFixed(2)));
  const [motivo, setMotivo] = useState('');
  const [caja, setCaja] = useState(null);
  const [cargandoCaja, setCargandoCaja] = useState(true);
  const [showApertura, setShowApertura] = useState(false);
  const [guardando, setGuardando] = useState(false);

  const cargarCaja = useCallback(async () => {
    setCargandoCaja(true);
    try { const res = await cajaCobrosService.validarCaja(); setCaja(res.success && res.data?.id_caja ? res.data : null); }
    finally { setCargandoCaja(false); }
  }, []);
  useEffect(() => { cargarCaja(); }, [cargarCaja]);

  const guardar = async () => {
    const m = Number(monto);
    if (!(m > 0) || m > Number(saldo.saldo) + 0.009) { toast.error(`Ingrese un monto mayor a cero y hasta ${fmtMoney(saldo.saldo)}`); return; }
    if (motivo.trim().length < 3) { toast.error('Ingrese el motivo de la devolución'); return; }
    setGuardando(true);
    try {
      const res = await OperacionesService.devolverSaldoFavor({ id_saldo_favor: saldo.id_saldo_favor, monto: m, motivo: motivo.trim(), id_caja: caja?.id_caja || undefined, caja_modulo: 'CAJA_RETENCIONES' });
      if (!res.success) { toast.error(res.message || 'No se pudo registrar la devolución'); if (/caja/i.test(res.message || '')) cargarCaja(); return; }
      toast.success(`Devolución registrada. Saldo restante: ${fmtMoney(res.data?.saldo_restante)}`);
      onSuccess?.(); onClose?.();
    } finally { setGuardando(false); }
  };

  return (
    <>
      <Modal isOpen={true} onClose={onClose} title="Devolver saldo a favor al socio" width="max-w-lg">
        <div className="space-y-4">
          <div className="rounded-xl bg-slate-50 border border-slate-200 p-3 text-xs">
            <p className="text-slate-500">Socio: <b className="text-slate-800">{saldo.socio_nombre || '-'}</b>{saldo.disco_buses ? ` · Bus ${saldo.disco_buses}` : ''}</p>
            <p className="text-slate-500">Saldo a favor disponible: <b className="font-mono text-emerald-700">{fmtMoney(saldo.saldo)}</b></p>
          </div>
          <div className={`rounded-xl border p-3 text-xs flex items-center justify-between gap-2 ${caja?.id_caja ? 'bg-emerald-50 border-emerald-200 text-emerald-800' : 'bg-rose-50 border-rose-200 text-rose-800'}`}>
            <span className="font-semibold">{cargandoCaja ? 'Verificando caja...' : caja?.id_caja ? `Caja de cobros abierta #${caja.id_caja}` : 'No hay caja de cobros abierta en su oficina'}</span>
            {!cargandoCaja && !caja?.id_caja && <button type="button" onClick={() => setShowApertura(true)} className="px-3 py-1.5 rounded-lg bg-rose-600 text-white font-bold whitespace-nowrap">Aperturar caja</button>}
          </div>
          <div><label className={labelCls}>Monto a devolver ($) *</label><input type="number" min="0.01" max={saldo.saldo} step="0.01" value={monto} onChange={(e) => setMonto(e.target.value)} className={`${inputCls} font-mono font-black text-rose-700`} /><p className="mt-1 text-[10px] text-slate-400">La devolución genera un egreso en la Caja de Cobros. Montos de $50 o más requieren usuario administrador.</p></div>
          <div><label className={labelCls}>Motivo *</label><textarea rows={2} value={motivo} onChange={(e) => setMotivo(e.target.value)} placeholder="Ej: devolución de retención total al socio..." className={`${inputCls} h-16 py-2 resize-none`} /></div>
          <div className="flex justify-end gap-2 pt-2 border-t border-slate-100">
            <button onClick={onClose} disabled={guardando} className="px-4 py-2 text-xs font-bold bg-slate-100 text-slate-600 rounded-xl hover:bg-slate-200">Cancelar</button>
            <button onClick={guardar} disabled={guardando || !caja?.id_caja} className="px-5 py-2 text-xs font-bold bg-rose-600 text-white rounded-xl hover:bg-rose-700 disabled:opacity-50">{guardando ? <i className="fas fa-spinner fa-spin mr-1.5" /> : <i className="fas fa-money-bill-transfer mr-1.5" />}Registrar devolución</button>
          </div>
        </div>
      </Modal>
      <AperturaCajaCobrosModal isOpen={showApertura} onClose={() => setShowApertura(false)} onSuccess={() => { setShowApertura(false); cargarCaja(); }} />
    </>
  );
};

export const SaldosFavorPage = () => {
  const [tab, setTab] = useState('saldos');
  const [rows, setRows] = useState([]);
  const [total, setTotal] = useState(0);
  const [movimientos, setMovimientos] = useState([]);
  const [loading, setLoading] = useState(false);
  const [buscar, setBuscar] = useState('');
  const [aplicar, setAplicar] = useState(null);
  const [devolver, setDevolver] = useState(null);

  const cargar = useCallback(async (texto = buscar) => {
    setLoading(true);
    try {
      const params = {};
      if (texto.trim()) params.buscar = texto.trim();
      const res = await OperacionesService.listarSaldosFavor(params);
      if (!res.success) { toast.error(res.message || 'No se pudieron cargar los saldos a favor'); setRows([]); return; }
      setRows(Array.isArray(res.data) ? res.data : []);
      setTotal(Number(res.total_vigente || 0));
    } finally { setLoading(false); }
  }, [buscar]);

  const cargarMovimientos = useCallback(async () => {
    setLoading(true);
    try {
      const res = await OperacionesService.listarMovimientosSaldoFavor({});
      if (res.success) setMovimientos(Array.isArray(res.data) ? res.data : []);
      else toast.error(res.message || 'No se pudieron cargar los movimientos');
    } finally { setLoading(false); }
  }, []);

  useEffect(() => { if (tab === 'saldos') cargar(); else cargarMovimientos(); }, [tab]); // eslint-disable-line react-hooks/exhaustive-deps

  return (
    <div className="p-4 md:p-6 max-w-7xl mx-auto space-y-4">
      <div className="flex flex-wrap items-start justify-between gap-3">
        <div>
          <h1 className="text-lg md:text-xl font-black text-slate-800 flex items-center gap-2"><i className="fas fa-piggy-bank text-emerald-600" /> Saldo a favor de socios</h1>
          <p className="text-xs text-slate-500 mt-1">Excedentes generados por retención total (manual o regla permanente) o sobrantes de retención. Puede aplicarlos a deudas del socio o devolverlos con egreso de caja.</p>
        </div>
        <div className="flex rounded-xl bg-slate-100 p-1">
          <button onClick={() => setTab('saldos')} className={`h-8 px-4 rounded-lg text-xs font-bold ${tab === 'saldos' ? 'bg-white text-indigo-700 shadow-sm' : 'text-slate-500'}`}>Saldos vigentes</button>
          <button onClick={() => setTab('movimientos')} className={`h-8 px-4 rounded-lg text-xs font-bold ${tab === 'movimientos' ? 'bg-white text-indigo-700 shadow-sm' : 'text-slate-500'}`}>Movimientos</button>
        </div>
      </div>

      {tab === 'saldos' && (
        <>
          <div className="flex flex-wrap items-center justify-between gap-3">
            <div className="rounded-xl border border-emerald-200 bg-emerald-50 px-4 py-2.5"><span className="text-[10px] font-black uppercase text-emerald-600">Total saldo a favor vigente</span><p className="text-xl font-mono font-black text-emerald-800">{fmtMoney(total)}</p></div>
            <div className="flex items-center gap-2">
              <input type="text" value={buscar} onChange={(e) => setBuscar(e.target.value)} onKeyDown={(e) => { if (e.key === 'Enter') cargar(); }} placeholder="Buscar socio, cédula o bus..." className={`${inputCls} w-64`} />
              <button onClick={() => cargar()} disabled={loading} className="h-9 px-4 rounded-lg bg-indigo-600 text-white text-xs font-bold hover:bg-indigo-700"><i className="fas fa-magnifying-glass mr-1.5" />Buscar</button>
            </div>
          </div>
          <div className="bg-white rounded-2xl border border-slate-200 shadow-sm overflow-hidden">
            <div className="overflow-x-auto">
              <table className="min-w-full text-xs">
                <thead className="bg-slate-50 text-[10px] uppercase tracking-wider text-slate-500"><tr><th className="px-3 py-2.5 text-left">Socio</th><th className="px-3 py-2.5 text-left">Bus</th><th className="px-3 py-2.5 text-left">Origen / concepto</th><th className="px-3 py-2.5 text-left">Fecha</th><th className="px-3 py-2.5 text-right">Monto original</th><th className="px-3 py-2.5 text-right">Saldo disponible</th><th className="px-3 py-2.5 text-center">Acciones</th></tr></thead>
                <tbody className="divide-y divide-slate-100">
                  {loading ? <tr><td colSpan={7} className="py-10 text-center text-slate-400"><i className="fas fa-spinner fa-spin mr-2" />Cargando saldos...</td></tr>
                  : rows.length === 0 ? <tr><td colSpan={7} className="py-10 text-center text-slate-400 font-semibold">No hay saldos a favor vigentes.</td></tr>
                  : rows.map((s) => (
                    <tr key={s.id_saldo_favor} className="hover:bg-slate-50/70">
                      <td className="px-3 py-2.5"><p className="font-bold text-slate-800">{s.socio_nombre || 'Sin socio'}</p><p className="text-[10px] text-slate-400">{s.socio_cedula || ''}</p></td>
                      <td className="px-3 py-2.5 font-semibold text-slate-700">{s.disco_buses ? `Bus ${s.disco_buses}` : '-'}</td>
                      <td className="px-3 py-2.5 text-slate-600">{s.concepto || s.origen || 'Retención'}{s.observacion && <p className="text-[10px] text-slate-400">{s.observacion}</p>}</td>
                      <td className="px-3 py-2.5 whitespace-nowrap text-slate-500">{String(s.fecha_creacion || '').slice(0, 16)}</td>
                      <td className="px-3 py-2.5 text-right font-mono text-slate-600">{fmtMoney(s.monto)}</td>
                      <td className="px-3 py-2.5 text-right font-mono font-black text-emerald-700">{fmtMoney(s.saldo)}</td>
                      <td className="px-3 py-2.5"><div className="flex items-center justify-center gap-1.5">
                        <button onClick={() => setAplicar(s)} className="px-2.5 py-1 rounded-lg bg-blue-50 text-blue-700 border border-blue-200 font-bold hover:bg-blue-100"><i className="fas fa-file-invoice-dollar mr-1" />Aplicar a deuda</button>
                        <button onClick={() => setDevolver(s)} className="px-2.5 py-1 rounded-lg bg-rose-50 text-rose-700 border border-rose-200 font-bold hover:bg-rose-100"><i className="fas fa-money-bill-transfer mr-1" />Devolver</button>
                      </div></td>
                    </tr>
                  ))}
                </tbody>
              </table>
            </div>
          </div>
        </>
      )}

      {tab === 'movimientos' && (
        <div className="bg-white rounded-2xl border border-slate-200 shadow-sm overflow-hidden">
          <div className="overflow-x-auto">
            <table className="min-w-full text-xs">
              <thead className="bg-slate-50 text-[10px] uppercase tracking-wider text-slate-500"><tr><th className="px-3 py-2.5 text-left">Fecha</th><th className="px-3 py-2.5 text-left">Socio</th><th className="px-3 py-2.5 text-left">Bus</th><th className="px-3 py-2.5 text-left">Tipo</th><th className="px-3 py-2.5 text-right">Monto</th><th className="px-3 py-2.5 text-left">Pago / deuda</th><th className="px-3 py-2.5 text-left">Usuario</th><th className="px-3 py-2.5 text-left">Observación</th></tr></thead>
              <tbody className="divide-y divide-slate-100">
                {loading ? <tr><td colSpan={8} className="py-10 text-center text-slate-400"><i className="fas fa-spinner fa-spin mr-2" />Cargando movimientos...</td></tr>
                : movimientos.length === 0 ? <tr><td colSpan={8} className="py-10 text-center text-slate-400 font-semibold">No hay movimientos de saldo a favor.</td></tr>
                : movimientos.map((m) => (
                  <tr key={m.id_saldo_favor_movimiento} className="hover:bg-slate-50/70">
                    <td className="px-3 py-2.5 whitespace-nowrap text-slate-500">{String(m.fecha_creacion || '').slice(0, 16)}</td>
                    <td className="px-3 py-2.5 font-semibold text-slate-700">{m.socio_nombre || '-'}</td>
                    <td className="px-3 py-2.5">{m.id_bus || '-'}</td>
                    <td className="px-3 py-2.5"><span className={`px-1.5 py-0.5 rounded text-[9px] font-black ${m.tipo === 'APLICACION' ? 'bg-blue-100 text-blue-700' : m.tipo === 'DEVOLUCION' ? 'bg-rose-100 text-rose-700' : 'bg-emerald-100 text-emerald-700'}`}>{m.tipo}</span></td>
                    <td className="px-3 py-2.5 text-right font-mono font-bold">{fmtMoney(m.monto)}</td>
                    <td className="px-3 py-2.5 text-slate-500">{m.id_pago ? `Pago #${m.id_pago}` : ''}{m.id_deuda ? ` · Deuda #${m.id_deuda}` : ''}</td>
                    <td className="px-3 py-2.5 text-slate-600">{m.usuario_nombre || '-'}</td>
                    <td className="px-3 py-2.5 text-slate-500 max-w-xs">{m.observacion || '-'}</td>
                  </tr>
                ))}
              </tbody>
            </table>
          </div>
        </div>
      )}

      {aplicar && <AplicarSaldoModal saldo={aplicar} onClose={() => setAplicar(null)} onSuccess={() => cargar()} />}
      {devolver && <DevolverSaldoModal saldo={devolver} onClose={() => setDevolver(null)} onSuccess={() => cargar()} />}
    </div>
  );
};

export default SaldosFavorPage;
