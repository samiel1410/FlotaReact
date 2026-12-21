import React, { useEffect, useMemo, useState } from 'react';
import { ConceptoFrecuenciaCard } from './ConceptoFrecuenciaCard';

export const ConceptosFrecuenciaPanel = ({
  config,
  idSucursal,
  habilitado,
  onResumen,
}) => {
  const [conceptos, setConceptos] = useState(() => config?.conceptos || []);
  const [busqueda, setBusqueda] = useState('');
  const [filtro, setFiltro] = useState('todos');
  const [soloEspecificas, setSoloEspecificas] = useState(false);

  const conteos = useMemo(() => {
    const total = conceptos.length;
    const aplican = conceptos.filter((c) => c.aplica_sucursal).length;
    const conExcepciones = conceptos.filter((c) => c.todas === false).length;
    return { total, aplican, noAplican: total - aplican, conExcepciones };
  }, [conceptos]);

  useEffect(() => {
    onResumen?.(conteos);
  }, [conteos, onResumen]);

  const filtrados = useMemo(() => {
    const texto = busqueda.trim().toLowerCase();
    return conceptos.filter((c) => {
      if (filtro === 'aplican' && !c.aplica_sucursal) return false;
      if (filtro === 'no_aplican' && c.aplica_sucursal) return false;
      if (soloEspecificas && c.todas !== false) return false;
      if (!texto) return true;
      return String(c.nombre || '').toLowerCase().includes(texto);
    });
  }, [conceptos, busqueda, filtro, soloEspecificas]);

  const onGuardado = (key, cambios) => {
    setConceptos((prev) => prev.map((c) => (c.key === key ? { ...c, ...cambios } : c)));
  };

  return (
    <div className="space-y-4">
      <div className="rounded-2xl border border-indigo-200 bg-indigo-50/60 px-4 py-3">
        <div className="flex items-start gap-2.5">
          <i className="fas fa-circle-info mt-0.5 text-indigo-600" />
          <div className="space-y-1 text-[11px] font-semibold leading-snug text-slate-600">
            <p>
              Configura aquí <b>qué cuotas y conceptos se cobran en esta oficina</b>, en qué rutas u horas
              y el monto propio por frecuencia. Cada concepto se guarda por separado.
            </p>
            <p className="text-[10px] text-slate-500">
              El valor base de los cobros es del catálogo <b>Tipo Cobros</b> y el de los conceptos de deuda
              es el de su catálogo. Si no eliges horas específicas, el concepto aplica en <b>todas</b> las
              frecuencias de la oficina. El orden de cobro se configura en Agencias → Orden de Retenciones.
            </p>
          </div>
        </div>
      </div>

      <div className="flex flex-wrap items-center gap-2">
        <div className="relative min-w-[220px] flex-1">
          <i className="fas fa-search absolute left-3 top-1/2 -translate-y-1/2 text-xs text-slate-400" />
          <input
            type="text"
            value={busqueda}
            onChange={(e) => setBusqueda(e.target.value)}
            placeholder="Buscar cuota o concepto (Cuota Accidentes, Consorcio, Cuota administrativa...)"
            className="h-10 w-full rounded-xl border border-slate-200 bg-white pl-9 pr-3 text-xs font-bold text-slate-700 outline-none focus:border-indigo-400 focus:ring-4 focus:ring-indigo-500/10"
          />
        </div>
        <div className="flex items-center rounded-xl border border-slate-200 bg-white p-1">
          {[
            { id: 'todos', label: `Todas (${conteos.total})` },
            { id: 'aplican', label: `Aplican (${conteos.aplican})` },
            { id: 'no_aplican', label: `No aplican (${conteos.noAplican})` },
          ].map((op) => (
            <button
              key={op.id}
              type="button"
              onClick={() => setFiltro(op.id)}
              className={`rounded-lg px-2.5 py-1.5 text-[10px] font-bold transition-all ${
                filtro === op.id
                  ? 'bg-indigo-600 text-white shadow-sm'
                  : 'text-slate-600 hover:text-slate-900'
              }`}
            >
              {op.label}
            </button>
          ))}
        </div>
        <label className="flex h-10 cursor-pointer items-center gap-2 rounded-xl border border-slate-200 bg-white px-3 text-[10px] font-bold text-slate-600">
          <input
            type="checkbox"
            checked={soloEspecificas}
            onChange={(e) => setSoloEspecificas(e.target.checked)}
            className="h-3.5 w-3.5 accent-indigo-600"
          />
          Solo con horas específicas ({conteos.conExcepciones})
        </label>
      </div>

      {filtrados.length === 0 ? (
        <div className="rounded-2xl border border-dashed border-slate-200 bg-white py-12 text-center text-xs font-bold text-slate-400">
          No hay conceptos con ese criterio.
        </div>
      ) : (
        <div className="space-y-2">
          {filtrados.map((concepto) => (
            <ConceptoFrecuenciaCard
              key={`${concepto.key}:${idSucursal}`}
              concepto={concepto}
              rutas={config?.rutas || []}
              idSucursal={idSucursal}
              habilitado={habilitado}
              onGuardado={onGuardado}
            />
          ))}
        </div>
      )}
    </div>
  );
};

export default ConceptosFrecuenciaPanel;
