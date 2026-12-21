import React from 'react';

export const SucursalPorcentajePanel = ({
  porcentaje,
  porcentajeGuardado,
  onCambiarPorcentaje,
  onCancelar,
  onGuardar,
  dirty,
  invalido,
  saving,
  disabled,
}) => (
  <div className="rounded-xl border border-slate-200 bg-white p-4 sm:p-5">
    <div className="flex flex-wrap items-end justify-between gap-4">
      <div className="min-w-[220px] flex-1">
        <h2 className="text-sm font-black text-slate-800">Porcentaje de retención de la agencia</h2>
        <p className="mt-0.5 max-w-lg text-[11px] font-semibold text-slate-500">
          Se aplica en los viajes en modo Normal cuando el busero no tiene un porcentaje propio.
        </p>
        <p className="mt-1 text-[11px] font-bold text-indigo-700">
          Valor guardado: {Number(porcentajeGuardado || 0).toFixed(2)}%
        </p>
      </div>

      <form onSubmit={onGuardar} className="w-full sm:w-auto">
        <label className="mb-1 block text-[10px] font-black uppercase tracking-widest text-slate-400">
          Retención de la agencia (%)
        </label>
        <div className="flex items-center gap-2">
          <div className="relative w-32">
            <input
              type="number"
              step="0.01"
              min="0"
              max="100"
              value={porcentaje}
              disabled={saving || disabled}
              onChange={(e) => onCambiarPorcentaje(e.target.value)}
              className={`h-11 w-full rounded-xl border bg-white pl-3 pr-7 text-right font-mono text-sm font-black outline-none focus:ring-2 focus:ring-indigo-500/10 disabled:bg-slate-50 ${
                invalido
                  ? 'border-rose-300 text-rose-700'
                  : 'border-slate-200 text-indigo-800 focus:border-indigo-400'
              }`}
            />
            <span className="pointer-events-none absolute right-3 top-1/2 -translate-y-1/2 text-xs font-black text-slate-400">%</span>
          </div>
          {dirty && (
            <button
              type="button"
              onClick={onCancelar}
              disabled={saving}
              className="h-11 rounded-xl border border-slate-200 bg-white px-3 text-[11px] font-bold text-slate-600 hover:bg-slate-50 disabled:opacity-50"
            >
              Cancelar
            </button>
          )}
          <button
            type="submit"
            disabled={disabled || saving || invalido || !dirty}
            className="flex h-11 items-center gap-1.5 rounded-xl bg-indigo-600 px-4 text-xs font-bold text-white shadow-sm transition-all hover:bg-indigo-700 disabled:cursor-not-allowed disabled:opacity-50"
          >
            {saving ? (
              <><i className="fas fa-circle-notch fa-spin" /> Guardando...</>
            ) : (
              <><i className="fas fa-save" /> Guardar %</>
            )}
          </button>
        </div>
        {invalido && (
          <p className="mt-1 text-[10px] font-bold text-rose-600">Escribe un porcentaje entre 0 y 100.</p>
        )}
      </form>
    </div>
  </div>
);

export default SucursalPorcentajePanel;
