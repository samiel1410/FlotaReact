import React, { useCallback, useEffect, useState } from 'react';
import toast from 'react-hot-toast';
import { OperacionesService } from '../../../services/operaciones.service';
import { dialog } from '../../../components/common/dialog/dialog';

const formatPct = (s) => {
  if (Number(s.usar_porcentaje_sucursal) === 1 || s.usar_porcentaje_sucursal === true) return 'Usa % de agencia';
  if (s.porcentaje_individual === null || s.porcentaje_individual === undefined) return 'Usa % de agencia';
  return `${Number(s.porcentaje_individual).toFixed(2)}%`;
};

/**
 * Regla permanente «Retener todo (100%)» por socio/unidad.
 * El motor de retenciones la aplica en cada despacho aunque el socio no tenga
 * deuda; el excedente queda como saldo a favor. Las frecuencias configuradas
 * como SIN_RETENCION_TOTAL (p. ej. Tena – El Coca) tienen prioridad y no retienen nada.
 */
export const RetencionTotalPanel = () => {
  const [rows, setRows] = useState([]);
  const [habilitado, setHabilitado] = useState(false);
  const [loading, setLoading] = useState(true);
  const [buscar, setBuscar] = useState('');
  const [savingId, setSavingId] = useState(null);

  const cargar = useCallback(async (texto = buscar) => {
    setLoading(true);
    try {
      const params = {};
      if (texto.trim()) params.buscar = texto.trim();
      const res = await OperacionesService.listarReglasRetencion(params);
      if (!res.success) { toast.error(res.message || 'No se pudieron cargar las reglas de retención'); setRows([]); return; }
      setRows(Array.isArray(res.data) ? res.data : []);
      setHabilitado(Boolean(res.habilitado));
    } finally { setLoading(false); }
  }, [buscar]);

  useEffect(() => { cargar(''); }, []); // eslint-disable-line react-hooks/exhaustive-deps

  const toggle = async (socio) => {
    const activar = !(Number(socio.retener_todo_siempre) === 1);
    if (activar && !habilitado) {
      await dialog.fire({
        title: 'Retención total deshabilitada',
        html: 'Primero active <b>Retención total (100%)</b> en <b>Configuración operativa de la empresa</b>.',
        icon: 'warning', confirmButtonText: 'Entendido', confirmButtonColor: '#d97706',
      });
      return;
    }
    let motivo = socio.motivo || '';
    if (activar) {
      const r = await dialog.fire({
        title: `Activar retención total — ${socio.nombre}`,
        html: `Se retendrá el <b>100%</b> de la venta de los despachos de esta unidad/socio, aunque no tenga deudas. El excedente quedará como <b>saldo a favor</b>.<br/><br/><span class="text-xs text-slate-500">Frecuencias sin retención total (ej. rutas configuradas como «Entrega completa») no retienen nada.</span>`,
        input: 'text', inputLabel: 'Motivo (opcional)', inputValue: socio.motivo || '', inputPlaceholder: 'Ej: convenio de pago, acuerdo con gerencia...',
        showCancelButton: true, confirmButtonText: 'Activar regla permanente', cancelButtonText: 'Cancelar', confirmButtonColor: '#d97706',
      });
      if (!r.isConfirmed) return;
      motivo = String(r.value || '').trim();
    } else {
      const r = await dialog.fire({
        title: `Desactivar retención total — ${socio.nombre}`,
        html: 'La unidad/socio dejará de retener automáticamente el 100% en sus despachos. Podrá seguir usándose la opción manual «Retener todo» en cada despacho.',
        icon: 'question', showCancelButton: true, confirmButtonText: 'Desactivar', cancelButtonText: 'Cancelar', confirmButtonColor: '#dc2626',
      });
      if (!r.isConfirmed) return;
    }
    setSavingId(socio.id_socio);
    try {
      const res = await OperacionesService.guardarReglaRetencionTotal({
        id_socio: Number(socio.id_socio),
        retener_todo_siempre: activar ? 1 : 0,
        motivo: motivo || undefined,
      });
      if (!res.success) { toast.error(res.message || 'No se pudo guardar la regla'); return; }
      toast.success(activar ? 'Regla permanente de retención total activada' : 'Regla permanente desactivada');
      await cargar();
    } finally { setSavingId(null); }
  };

  return (
    <div className="space-y-3">
      <div className={`rounded-2xl border p-4 ${habilitado ? 'border-amber-200 bg-amber-50/70' : 'border-rose-200 bg-rose-50'}`}>
        <div className="flex flex-wrap items-start justify-between gap-3">
          <div>
            <p className="text-[10px] font-black uppercase tracking-widest text-amber-600">Retención total por unidad / socio</p>
            <h3 className="text-sm font-black text-slate-800">Regla permanente: retener el 100% en cada despacho</h3>
            <p className="mt-1 max-w-2xl text-[11px] font-semibold leading-relaxed text-slate-600">
              Al activar la regla para un socio/unidad, todos sus despachos retienen toda la venta del turno aunque no tenga deuda o ya la haya cubierto. Las deudas y cuotas se descuentan normalmente y el excedente queda como <b>saldo a favor</b> del socio.
              Las frecuencias configuradas como <b>Sin retención total / Entrega completa</b> siempre tienen prioridad y no retienen nada.
            </p>
          </div>
          <span className={`inline-flex items-center gap-1.5 rounded-full border px-2.5 py-1 text-[10px] font-black ${habilitado ? 'border-emerald-200 bg-emerald-50 text-emerald-700' : 'border-rose-200 bg-white text-rose-700'}`}>
            <i className={`fas ${habilitado ? 'fa-circle-check' : 'fa-circle-xmark'}`} />
            {habilitado ? 'Función habilitada' : 'Función deshabilitada'}
          </span>
        </div>
        {!habilitado && (
          <p className="mt-2 rounded-lg bg-white/80 border border-rose-200 px-3 py-2 text-[11px] font-semibold text-rose-700">
            <i className="fas fa-lock mr-1.5" />Para activar reglas, primero habilite «Retención total (100%)» en Configuración operativa de la empresa.
          </p>
        )}
      </div>

      <div className="rounded-2xl border border-slate-200 bg-white p-4 shadow-sm">
        <div className="flex flex-wrap items-end justify-between gap-2">
          <div className="min-w-[220px] flex-1">
            <label className="mb-1 block text-[10px] font-black uppercase tracking-widest text-slate-400">Buscar socio / unidad</label>
            <input
              type="text" value={buscar} onChange={(e) => setBuscar(e.target.value)}
              onKeyDown={(e) => { if (e.key === 'Enter') cargar(); }}
              placeholder="Nombre, cédula..."
              className="h-10 w-full rounded-xl border border-slate-200 bg-slate-50 px-3 text-xs font-bold text-slate-700 outline-none focus:border-indigo-400 focus:ring-4 focus:ring-indigo-500/10"
            />
          </div>
          <button onClick={() => cargar()} disabled={loading} className="h-10 px-4 rounded-xl bg-indigo-600 text-white text-xs font-bold hover:bg-indigo-700 disabled:opacity-50">
            <i className={`fas ${loading ? 'fa-spinner fa-spin' : 'fa-magnifying-glass'} mr-1.5`} />Buscar
          </button>
        </div>

        <div className="mt-3 overflow-x-auto rounded-xl border border-slate-200">
          <table className="min-w-full text-xs">
            <thead className="bg-slate-50 text-[10px] uppercase tracking-wider text-slate-500">
              <tr>
                <th className="px-3 py-2.5 text-left">Socio / unidad</th>
                <th className="px-3 py-2.5 text-left">Cédula</th>
                <th className="px-3 py-2.5 text-left">Buses</th>
                <th className="px-3 py-2.5 text-left">Porcentaje individual</th>
                <th className="px-3 py-2.5 text-left">Regla permanente</th>
                <th className="px-3 py-2.5 text-center">Acción</th>
              </tr>
            </thead>
            <tbody className="divide-y divide-slate-100">
              {loading ? (
                <tr><td colSpan={6} className="py-10 text-center text-slate-400"><i className="fas fa-spinner fa-spin mr-2" />Cargando socios...</td></tr>
              ) : rows.length === 0 ? (
                <tr><td colSpan={6} className="py-10 text-center text-slate-400 font-semibold">No se encontraron socios.</td></tr>
              ) : rows.map((s) => {
                const activa = Number(s.retener_todo_siempre) === 1;
                return (
                  <tr key={s.id_socio} className={activa ? 'bg-amber-50/60' : 'hover:bg-slate-50/70'}>
                    <td className="px-3 py-2.5"><p className="font-bold text-slate-800">{s.nombre || 'Socio'}</p>{s.motivo && <p className="text-[10px] text-slate-400">Motivo: {s.motivo}</p>}</td>
                    <td className="px-3 py-2.5 font-mono text-slate-500">{s.cedula || '-'}</td>
                    <td className="px-3 py-2.5 text-slate-600">{s.buses || '-'}</td>
                    <td className="px-3 py-2.5 text-slate-600">{formatPct(s)}</td>
                    <td className="px-3 py-2.5">
                      {activa ? (
                        <span className="inline-flex items-center gap-1.5 rounded-full border border-amber-300 bg-amber-100 px-2 py-0.5 text-[10px] font-black text-amber-800">
                          <i className="fas fa-lock" />Retiene 100% siempre
                        </span>
                      ) : (
                        <span className="text-[11px] font-semibold text-slate-400">No configurada</span>
                      )}
                    </td>
                    <td className="px-3 py-2.5 text-center">
                      <button
                        type="button" onClick={() => toggle(s)} disabled={savingId === s.id_socio || (activa ? false : !habilitado)}
                        title={!activa && !habilitado ? 'Habilite primero la retención total en Configuración operativa' : ''}
                        className={`h-8 px-3 rounded-lg text-[10px] font-black uppercase tracking-wider border transition-all disabled:opacity-40 disabled:cursor-not-allowed ${
                          activa ? 'bg-white text-rose-700 border-rose-200 hover:bg-rose-50' : 'bg-amber-600 text-white border-amber-700 hover:bg-amber-700'
                        }`}
                      >
                        {savingId === s.id_socio ? <i className="fas fa-spinner fa-spin" /> : activa ? <><i className="fas fa-toggle-on mr-1" />Desactivar</> : <><i className="fas fa-toggle-off mr-1" />Activar retención total</>}
                      </button>
                    </td>
                  </tr>
                );
              })}
            </tbody>
          </table>
        </div>
        <p className="mt-2 text-[10px] font-semibold text-slate-400"><i className="fas fa-circle-info mr-1" />Para configurar excepciones por ruta y horario (por ejemplo, no retener nada en Tena – El Coca), use la pestaña «Por frecuencia».</p>
      </div>
    </div>
  );
};

export default RetencionTotalPanel;
