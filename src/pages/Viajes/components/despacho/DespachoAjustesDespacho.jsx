import React from 'react';

const inputCls = 'w-full h-9 px-3 text-xs font-semibold border border-slate-200 rounded-lg focus:ring-2 focus:ring-indigo-500/20 focus:border-indigo-500 outline-none bg-white transition-all';
const labelCls = 'block text-[9px] font-black text-slate-400 uppercase tracking-widest mb-1';
const round2 = (v) => Math.round((Number(v) + Number.EPSILON) * 100) / 100;

/**
 * Ajustes del despacho:
 *  - Devolución de retención autorizada por gerencia (motivo + quién autoriza).
 *  - Egresos pagados por la oficina por cuenta del bus (taxi, etc.).
 *
 * El neto que recibe el conductor se recalcula en el padre y se refleja en el
 * bloque de pago. Este componente solo edita los ajustes y muestra los avisos.
 */
export const DespachoAjustesDespacho = ({
  devolucion = { monto: '', motivo: '', autoriza: '' },
  onDevolucionChange,
  egresos = [],
  onEgresosChange,
  usuarios = [],
  idOperador = '',
  retencion = 0,
  entregaBase = 0,
  netoAjustado = 0,
  disabled = false,
}) => {
  const montoDevolucion = parseFloat(devolucion?.monto) || 0;
  const totalEgresos = round2(
    (egresos || []).reduce((s, e) => s + (parseFloat(e?.monto) || 0), 0)
  );
  const retencionDisponible = round2(Math.max(0, Number(retencion) || 0));

  const errorDevolucionMonto = montoDevolucion > retencionDisponible + 0.009
    ? `No puede devolver más de lo retenido ($${retencionDisponible.toFixed(2)}).`
    : null;
  const errorDevolucionMotivo = montoDevolucion > 0 && String(devolucion?.motivo || '').trim().length < 3
    ? 'Describa el motivo de la devolución.'
    : null;
  const errorDevolucionAutoriza = montoDevolucion > 0 && !Number(devolucion?.autoriza || 0)
    ? 'Seleccione quién autorizó la devolución.'
    : null;

  const egresoInvalido = (egreso) => {
    const monto = parseFloat(egreso?.monto) || 0;
    const motivo = String(egreso?.motivo || '').trim();
    if (monto <= 0 && !motivo) return null;
    if (monto <= 0) return 'Ingrese el monto del egreso.';
    if (motivo.length < 3) return 'Describa el motivo del egreso.';
    return null;
  };

  const actualizarEgreso = (index, campo, valor) => {
    const siguientes = (egresos || []).map((e, i) => (
      i === index ? { ...e, [campo]: valor } : e
    ));
    onEgresosChange?.(siguientes);
  };

  const agregarEgreso = () => {
    onEgresosChange?.([...(egresos || []), { monto: '', motivo: '' }]);
  };

  const quitarEgreso = (index) => {
    onEgresosChange?.((egresos || []).filter((_, i) => i !== index));
  };

  return (
    <div className="rounded-xl border border-slate-200 bg-slate-50/70 p-3 space-y-3">
      <div className="flex flex-wrap items-center justify-between gap-2">
        <div className="flex items-center gap-2">
          <i className="fas fa-sliders-h text-indigo-600 text-xs" />
          <span className="text-[10px] font-black uppercase tracking-wider text-slate-600">
            Ajustes del despacho
          </span>
        </div>
        <span className="text-[10px] font-bold text-slate-500">
          Retención disponible: <b className="font-mono text-rose-600">${retencionDisponible.toFixed(2)}</b>
        </span>
      </div>

      {/* Devolución de retención */}
      <div className="rounded-lg border border-amber-200 bg-amber-50/60 p-3 space-y-2.5">
        <div className="flex items-center gap-2">
          <i className="fas fa-rotate-left text-amber-600 text-[11px]" />
          <span className="text-[10px] font-black uppercase tracking-wider text-amber-800">
            Devolución de retención
          </span>
          <span className="text-[9px] font-semibold text-amber-700">
            (autorizada por gerencia)
          </span>
        </div>

        <div className="grid grid-cols-1 md:grid-cols-3 gap-2.5">
          <div>
            <label className={labelCls}>Monto a devolver</label>
            <div className="relative">
              <span className="absolute left-3 top-1/2 -translate-y-1/2 text-slate-400 text-xs font-black pointer-events-none">$</span>
              <input
                type="number"
                inputMode="decimal"
                min="0"
                step="0.01"
                value={devolucion?.monto ?? ''}
                disabled={disabled}
                onChange={(e) => onDevolucionChange?.({ monto: e.target.value })}
                className={`${inputCls} pl-6 ${errorDevolucionMonto ? 'border-rose-300' : ''}`}
                placeholder="0.00"
              />
            </div>
            {errorDevolucionMonto && (
              <p className="mt-1 text-[10px] font-bold text-rose-600">{errorDevolucionMonto}</p>
            )}
          </div>

          <div className="md:col-span-2">
            <label className={labelCls}>Motivo *</label>
            <input
              type="text"
              value={devolucion?.motivo ?? ''}
              disabled={disabled || montoDevolucion <= 0}
              onChange={(e) => onDevolucionChange?.({ motivo: e.target.value })}
              className={`${inputCls} ${errorDevolucionMotivo ? 'border-rose-300' : ''}`}
              placeholder="Ej: el bus necesita efectivo para peajes / combustible"
              maxLength={500}
            />
            {errorDevolucionMotivo && (
              <p className="mt-1 text-[10px] font-bold text-rose-600">{errorDevolucionMotivo}</p>
            )}
          </div>
        </div>

        <div>
          <label className={labelCls}>Autorizado por *</label>
          <select
            value={devolucion?.autoriza ?? ''}
            disabled={disabled || montoDevolucion <= 0}
            onChange={(e) => onDevolucionChange?.({ autoriza: e.target.value })}
            className={`${inputCls} ${errorDevolucionAutoriza ? 'border-rose-300' : ''}`}
          >
            <option value="">Seleccione quién autorizó...</option>
            {(usuarios || []).map((u) => {
              const esOperador = String(u.id_usuario) === String(idOperador);
              return (
                <option key={u.id_usuario} value={u.id_usuario} disabled={esOperador}>
                  {u.nombre_usuario}{esOperador ? ' (usted)' : ''}
                </option>
              );
            })}
          </select>
          {errorDevolucionAutoriza && (
            <p className="mt-1 text-[10px] font-bold text-rose-600">{errorDevolucionAutoriza}</p>
          )}
        </div>
      </div>

      {/* Egresos */}
      <div className="rounded-lg border border-slate-200 bg-white p-3 space-y-2">
        <div className="flex items-center justify-between gap-2">
          <div className="flex items-center gap-2">
            <i className="fas fa-receipt text-slate-500 text-[11px]" />
            <span className="text-[10px] font-black uppercase tracking-wider text-slate-600">
              Egresos del despacho
            </span>
            <span className="text-[9px] font-semibold text-slate-400">
              (gastos pagados por la oficina)
            </span>
          </div>
          <button
            type="button"
            disabled={disabled}
            onClick={agregarEgreso}
            className="h-7 px-2.5 text-[9px] font-black uppercase tracking-wider text-indigo-700 bg-indigo-50 hover:bg-indigo-100 border border-indigo-200 rounded-lg transition-all disabled:opacity-50"
          >
            <i className="fas fa-plus mr-1" />Agregar egreso
          </button>
        </div>

        {(egresos || []).length === 0 ? (
          <p className="text-[10px] font-semibold text-slate-400">
            Sin egresos. Use “Agregar egreso” si la oficina pagó algo por cuenta del bus (taxi, etc.).
          </p>
        ) : (
          <div className="space-y-2">
            {(egresos || []).map((egreso, index) => {
              const error = egresoInvalido(egreso);
              return (
                <div key={index} className="grid grid-cols-1 md:grid-cols-[1fr_120px_36px] gap-2 items-start">
                  <div>
                    <input
                      type="text"
                      value={egreso?.motivo ?? ''}
                      disabled={disabled}
                      onChange={(e) => actualizarEgreso(index, 'motivo', e.target.value)}
                      className={`${inputCls} ${error ? 'border-rose-300' : ''}`}
                      placeholder="Descripción del egreso (ej: taxi para subir pasajeros)"
                      maxLength={500}
                    />
                    {error && <p className="mt-1 text-[10px] font-bold text-rose-600">{error}</p>}
                  </div>
                  <div className="relative">
                    <span className="absolute left-3 top-1/2 -translate-y-1/2 text-slate-400 text-xs font-black pointer-events-none">$</span>
                    <input
                      type="number"
                      inputMode="decimal"
                      min="0"
                      step="0.01"
                      value={egreso?.monto ?? ''}
                      disabled={disabled}
                      onChange={(e) => actualizarEgreso(index, 'monto', e.target.value)}
                      className={`${inputCls} pl-6 ${error ? 'border-rose-300' : ''}`}
                      placeholder="0.00"
                    />
                  </div>
                  <button
                    type="button"
                    disabled={disabled}
                    onClick={() => quitarEgreso(index)}
                    title="Quitar egreso"
                    className="h-9 w-9 rounded-lg text-rose-600 bg-rose-50 hover:bg-rose-100 border border-rose-200 flex items-center justify-center transition-all disabled:opacity-50"
                  >
                    <i className="fas fa-trash-alt text-[11px]" />
                  </button>
                </div>
              );
            })}
          </div>
        )}
      </div>

      {/* Resumen del neto */}
      <div className="flex flex-wrap items-center justify-between gap-2 rounded-lg bg-emerald-50 border border-emerald-200 px-3 py-2">
        <span className="text-[10px] font-black uppercase tracking-wider text-emerald-800">
          Neto a entregar con ajustes
        </span>
        <div className="flex items-center gap-2 text-[10px] font-bold text-slate-500">
          <span>Base ${round2(entregaBase).toFixed(2)}</span>
          {montoDevolucion > 0 && <span className="text-emerald-700">+ ${montoDevolucion.toFixed(2)}</span>}
          {totalEgresos > 0 && <span className="text-rose-600">- ${totalEgresos.toFixed(2)}</span>}
          <span className="text-sm font-black font-mono text-emerald-800">${round2(netoAjustado).toFixed(2)}</span>
        </div>
      </div>
    </div>
  );
};

export default DespachoAjustesDespacho;
