import React, { useMemo, useState } from 'react';
import { api } from '../../../config/axios';
import toast from 'react-hot-toast';
import { filtrarTiposCobro } from '../../../utils/retencionesConfigUtils';

const textoCuando = (concepto) => {
  if (concepto.todas) return 'En todas las rutas y horas';
  const cantidad = concepto.frecuencias?.length || 0;
  return `Solo en ${cantidad} ruta(s) u hora(s)`;
};

export const CobrosCuotasPanel = ({ config, idSucursal, onConceptosActualizados }) => {
  const [conceptos, setConceptos] = useState(() => filtrarTiposCobro(config?.conceptos));
  const [busqueda, setBusqueda] = useState('');
  const [filtro, setFiltro] = useState('todos');
  const [guardandoKey, setGuardandoKey] = useState(null);

  const conteos = useMemo(() => {
    const total = conceptos.length;
    const aplican = conceptos.filter((c) => c.aplica_sucursal).length;
    return { total, aplican, noAplican: total - aplican };
  }, [conceptos]);

  const filtrados = useMemo(() => {
    const texto = busqueda.trim().toLowerCase();
    return conceptos.filter((c) => {
      if (filtro === 'aplican' && !c.aplica_sucursal) return false;
      if (filtro === 'no_aplican' && c.aplica_sucursal) return false;
      if (!texto) return true;
      return String(c.nombre || '').toLowerCase().includes(texto);
    });
  }, [conceptos, busqueda, filtro]);

  const cambiarAplica = async (concepto, nuevoValor) => {
    if (guardandoKey) return;
    if (!concepto.activo_global || concepto.bloqueado_legacy) return;

    setGuardandoKey(concepto.key);
    try {
      const res = await api.post('/sucursal/guardarConceptoSucursal', {
        id_sucursal: idSucursal,
        origen: concepto.origen,
        id_tipo_cobros: concepto.id_tipo_cobros,
        id_tipo_deuda: concepto.id_tipo_deuda,
        aplica: nuevoValor,
      });
      if (res.data?.success) {
        setConceptos((prev) => prev.map((c) => (
          c.key === concepto.key ? { ...c, aplica_sucursal: nuevoValor } : c
        )));
        onConceptosActualizados?.([{ key: concepto.key, aplica_sucursal: nuevoValor }]);
        toast.success(
          nuevoValor
            ? `«${concepto.nombre}» se cobrará en esta agencia`
            : `«${concepto.nombre}» ya no se cobrará en esta agencia`
        );
      } else {
        toast.error(res.data?.mensaje || 'No se pudo guardar el cambio');
      }
    } catch (error) {
      console.error('Error cambiando si el tipo de cobro aplica en la agencia:', error);
      toast.error(error?.response?.data?.mensaje || 'Error de comunicación al guardar');
    } finally {
      setGuardandoKey(null);
    }
  };

  return (
    <div className="space-y-3">
      <div className="flex flex-wrap items-end justify-between gap-2">
        <div>
          <h2 className="text-sm font-black text-slate-800">Tipos de cobro de la agencia</h2>
          <p className="mt-0.5 text-[11px] font-semibold text-slate-500">
            Activa los tipos de cobro que se cobran en esta agencia. Para elegir rutas u horas usa la pestaña «Viajes y Rutas».
          </p>
        </div>
        <span className="rounded-md bg-slate-100 px-2 py-1 text-[10px] font-black text-slate-500">
          Se cobran {conteos.aplican} de {conteos.total}
        </span>
      </div>

      <div className="flex flex-wrap gap-2">
        <div className="relative min-w-[200px] flex-1">
          <i className="fas fa-search absolute left-3 top-1/2 -translate-y-1/2 text-xs text-slate-400" />
          <input
            type="text"
            value={busqueda}
            onChange={(e) => setBusqueda(e.target.value)}
            placeholder="Buscar tipo de cobro..."
            className="h-10 w-full rounded-xl border border-slate-200 bg-white pl-9 pr-3 text-xs font-bold text-slate-700 outline-none focus:border-indigo-400 focus:ring-4 focus:ring-indigo-500/10"
          />
        </div>
        <select
          value={filtro}
          onChange={(e) => setFiltro(e.target.value)}
          className="h-10 rounded-xl border border-slate-200 bg-white px-3 text-xs font-bold text-slate-600 outline-none focus:border-indigo-400"
        >
          <option value="todos">Mostrar: todos</option>
          <option value="aplican">Solo los que se cobran aquí</option>
          <option value="no_aplican">Solo los que no se cobran aquí</option>
        </select>
      </div>

      {filtrados.length === 0 ? (
        <div className="rounded-xl border border-dashed border-slate-200 bg-white py-10 text-center text-xs font-bold text-slate-400">
          No hay tipos de cobro con ese criterio.
        </div>
      ) : (
        <div className="divide-y divide-slate-100 overflow-hidden rounded-xl border border-slate-200 bg-white">
          {filtrados.map((concepto) => {
            const aplica = Boolean(concepto.aplica_sucursal);
            const guardando = guardandoKey === concepto.key;
            const bloqueado = !concepto.activo_global || Boolean(concepto.bloqueado_legacy);
            const puedeCambiar = !bloqueado && !guardandoKey;

            return (
              <div
                key={concepto.key}
                className={`flex flex-wrap items-center gap-3 px-4 py-3 transition-all ${aplica ? 'bg-white' : 'bg-slate-50/70'}`}
              >
                <div className="min-w-[190px] flex-1">
                  <div className="flex flex-wrap items-center gap-1.5">
                    <p className={`text-xs font-black uppercase tracking-tight ${aplica ? 'text-slate-800' : 'text-slate-500'}`}>
                      {concepto.nombre}
                    </p>
                    {concepto.es_cuota_fija && (
                      <span className="rounded border border-emerald-200 bg-emerald-50 px-1.5 py-0.5 text-[8px] font-black text-emerald-700">
                        CUOTA FIJA
                      </span>
                    )}
                    {!concepto.activo_global && (
                      <span className="rounded border border-slate-200 bg-slate-100 px-1.5 py-0.5 text-[8px] font-black text-slate-500">
                        DESACTIVADO
                      </span>
                    )}
                  </div>
                  <p className="mt-1 text-[10px] font-semibold text-slate-500">
                    <span className="font-black text-slate-700">${Number(concepto.monto || 0).toFixed(2)}</span>
                    <span className="mx-1.5 text-slate-300">·</span>
                    {aplica ? textoCuando(concepto) : 'No se cobra en esta agencia'}
                  </p>
                </div>

                <label
                  className={`flex select-none items-center gap-2 text-[11px] font-bold ${
                    puedeCambiar ? 'cursor-pointer' : 'cursor-not-allowed opacity-60'
                  }`}
                  title={concepto.bloqueado_legacy
                    ? 'La oficina que cobra este concepto está fijada en el catálogo histórico.'
                    : (!concepto.activo_global
                      ? 'Concepto desactivado en la configuración de retenciones.'
                      : 'Marca si esta agencia cobra este tipo de cobro.')}
                >
                  <input
                    type="checkbox"
                    className="peer sr-only"
                    checked={aplica}
                    disabled={!puedeCambiar}
                    onChange={(e) => cambiarAplica(concepto, e.target.checked)}
                  />
                  <span className="relative h-5 w-9 rounded-full bg-slate-300 transition-all after:absolute after:left-0.5 after:top-0.5 after:h-4 after:w-4 after:rounded-full after:bg-white after:shadow after:transition-all peer-checked:bg-emerald-500 peer-checked:after:translate-x-4" />
                  <span className={`w-24 ${aplica ? 'text-emerald-700' : 'text-slate-500'}`}>
                    {guardando ? 'Guardando...' : (aplica ? 'Se cobra aquí' : 'No se cobra')}
                  </span>
                </label>
              </div>
            );
          })}
        </div>
      )}
    </div>
  );
};

export default CobrosCuotasPanel;
