import React, { useMemo, useState } from 'react';
import { api } from '../../../config/axios';
import toast from 'react-hot-toast';
import {
  OPCIONES_MODO_SIMPLE,
  cambiarModoGeneral,
  construirEstadoModos,
  construirPayloadModos,
  descripcionModo,
  filtrarTiposCobro,
  listarTiposCobroEnRuta,
} from '../../../utils/retencionesConfigUtils';
import { RutaTiposCobroModal } from './RutaTiposCobroModal';

export const RutasRetencionPanel = ({
  config,
  idSucursal,
  habilitado,
  onConceptosActualizados,
}) => {
  const [estado, setEstado] = useState(() => construirEstadoModos(config));
  const [savingGeneral, setSavingGeneral] = useState(false);
  const [busqueda, setBusqueda] = useState('');
  const [editando, setEditando] = useState(null);

  const rutas = useMemo(() => config?.rutas || [], [config]);
  const general = estado.modoGeneral;

  const tiposCobro = useMemo(() => (
    filtrarTiposCobro(config?.conceptos)
      .filter((c) => c.aplica_sucursal !== false && c.activo_global !== false)
  ), [config?.conceptos]);

  const tiposPorRuta = useMemo(() => {
    const mapa = new Map();
    for (const ruta of rutas) {
      mapa.set(Number(ruta.id_ruta), listarTiposCobroEnRuta(config?.conceptos, ruta.id_ruta));
    }
    return mapa;
  }, [config?.conceptos, rutas]);

  const rutasFiltradas = useMemo(() => {
    const texto = busqueda.trim().toLowerCase();
    if (!texto) return rutas;
    return rutas.filter((r) => (
      String(r.nombre_ruta || '').toLowerCase().includes(texto)
      || String(r.codigo_ruta || '').toLowerCase().includes(texto)
      || (r.frecuencias || []).some((f) => String(f.hora || '').includes(texto))
    ));
  }, [rutas, busqueda]);

  const persistirGeneral = async (modo) => {
    if (!habilitado || savingGeneral) return;
    setSavingGeneral(true);
    try {
      const siguiente = cambiarModoGeneral(estado, modo);
      const res = await api.post('/sucursal/retencionesFrecuencia', {
        id_sucursal: idSucursal,
        ...construirPayloadModos(siguiente),
      });
      if (res.data?.success) {
        setEstado(siguiente);
        toast.success('Comportamiento general actualizado');
      } else {
        toast.error(res.data?.mensaje || 'No se pudo guardar el cambio');
      }
    } catch (error) {
      console.error('Error guardando comportamiento general de retención:', error);
      toast.error(error?.response?.data?.mensaje || 'Error de comunicación al guardar');
    } finally {
      setSavingGeneral(false);
    }
  };

  return (
    <div className="space-y-4">
      <div className="flex flex-wrap items-end justify-between gap-2">
        <div>
          <h2 className="text-sm font-black text-slate-800">Rutas y tipos de cobro</h2>
          <p className="mt-0.5 text-[11px] font-semibold text-slate-500">
            Elige una ruta para configurar qué tipos de cobro se cobran en toda la ruta o solo en algunas horas.
          </p>
        </div>
        <span className="rounded-md bg-slate-100 px-2 py-1 text-[10px] font-black text-slate-500">
          {rutas.length} ruta(s) · {tiposCobro.length} tipo(s) de cobro activo(s)
        </span>
      </div>

      {!habilitado && (
        <div className="rounded-xl border border-amber-200 bg-amber-50 px-3 py-2.5 text-[11px] font-semibold text-amber-800">
          <i className="fas fa-lock mr-1.5" />
          La configuración por ruta y hora está desactivada. Actívala arriba para guardar cambios.
        </div>
      )}

      <div className="rounded-xl border border-slate-200 bg-white p-4">
        <div className="flex flex-wrap items-end justify-between gap-3">
          <div className="min-w-[220px] flex-1">
            <h3 className="text-xs font-black uppercase tracking-wider text-slate-700">
              Comportamiento general de la agencia
            </h3>
            <p className="mt-0.5 text-[11px] font-semibold text-slate-500">
              Define cómo se aplica el porcentaje de retención de la agencia.
            </p>
          </div>
          {savingGeneral && (
            <span className="text-[10px] font-bold text-indigo-600">
              <i className="fas fa-circle-notch fa-spin mr-1" /> Guardando...
            </span>
          )}
          <select
            value={general}
            disabled={!habilitado || savingGeneral}
            onChange={(e) => persistirGeneral(e.target.value)}
            className="h-10 w-full rounded-xl border border-slate-200 bg-white px-3 text-xs font-bold text-slate-700 outline-none focus:border-indigo-400 disabled:bg-slate-100 disabled:text-slate-400 sm:w-auto sm:min-w-[250px]"
          >
            {OPCIONES_MODO_SIMPLE.map((op) => (
              <option key={op.value} value={op.value}>{op.label}</option>
            ))}
          </select>
        </div>
        <p className="mt-2 text-[11px] font-semibold text-slate-500">
          <i className="fas fa-info-circle mr-1.5 text-indigo-500" />
          {descripcionModo(general)}
        </p>
      </div>

      <div className="relative">
        <i className="fas fa-search absolute left-3 top-1/2 -translate-y-1/2 text-xs text-slate-400" />
        <input
          type="text"
          value={busqueda}
          onChange={(e) => setBusqueda(e.target.value)}
          placeholder="Buscar ruta por nombre, código u horario..."
          className="h-10 w-full rounded-xl border border-slate-200 bg-white pl-9 pr-3 text-xs font-bold text-slate-700 outline-none focus:border-indigo-400 focus:ring-4 focus:ring-indigo-500/10"
        />
      </div>

      {rutasFiltradas.length === 0 ? (
        <div className="rounded-xl border border-dashed border-slate-200 bg-white py-10 text-center text-xs font-bold text-slate-400">
          No hay rutas con ese criterio.
        </div>
      ) : (
        <div className="divide-y divide-slate-100 overflow-hidden rounded-xl border border-slate-200 bg-white">
          {rutasFiltradas.map((ruta) => {
            const tipos = tiposPorRuta.get(Number(ruta.id_ruta)) || [];
            const enToda = tipos.filter((t) => t.alcance === 'TODA');
            const porHoras = tipos.filter((t) => t.alcance === 'HORAS');
            const cantidadHoras = (ruta.frecuencias || []).length;

            return (
              <div key={ruta.id_ruta} className="flex flex-wrap items-center gap-3 px-4 py-3">
                <div className="min-w-[220px] flex-1">
                  <div className="flex flex-wrap items-center gap-2">
                    <p className="text-xs font-black uppercase tracking-tight text-slate-800">
                      {ruta.nombre_ruta || `Ruta #${ruta.id_ruta}`}
                    </p>
                    {ruta.codigo_ruta && (
                      <span className="rounded border border-slate-200 bg-slate-50 px-1.5 py-0.5 text-[8px] font-black text-slate-500">
                        {ruta.codigo_ruta}
                      </span>
                    )}
                  </div>
                  <p className="mt-0.5 text-[10px] font-semibold text-slate-400">
                    {cantidadHoras > 0
                      ? `${cantidadHoras} horario(s): ${(ruta.frecuencias || []).map((f) => f.hora).join(' · ')}`
                      : 'Sin horarios definidos'}
                  </p>

                  {tipos.length === 0 ? (
                    <p className="mt-1.5 text-[10px] font-semibold text-slate-400">
                      Sin tipos de cobro aplicables en esta ruta.
                    </p>
                  ) : (
                    <div className="mt-1.5 flex flex-wrap items-center gap-1.5">
                      <span className="rounded border border-slate-200 bg-slate-50 px-1.5 py-0.5 text-[9px] font-black text-slate-600">
                        {tipos.length} tipo(s) de cobro
                      </span>
                      {enToda.length > 0 && (
                        <span className="text-[9px] font-semibold text-slate-400">
                          {enToda.length} en toda la ruta
                        </span>
                      )}
                      {porHoras.map((t) => (
                        <span
                          key={t.key}
                          title={t.horas.join(', ')}
                          className="rounded border border-indigo-200 bg-indigo-50 px-1.5 py-0.5 text-[9px] font-black text-indigo-700"
                        >
                          {t.nombre} · {t.horas.length <= 3 ? t.horas.join(', ') : `${t.horas.length} horas`}
                        </span>
                      ))}
                    </div>
                  )}
                </div>

                <button
                  type="button"
                  disabled={!habilitado || savingGeneral || tiposCobro.length === 0}
                  onClick={() => setEditando(ruta)}
                  title={tiposCobro.length === 0 ? 'Activa tipos de cobro en la pestaña Sucursales.' : 'Configurar tipos de cobro de la ruta'}
                  className="flex h-9 items-center gap-1.5 rounded-lg border border-slate-200 bg-white px-3 text-[11px] font-bold text-slate-700 transition-all hover:bg-slate-50 disabled:cursor-not-allowed disabled:opacity-50"
                >
                  <i className="fas fa-sliders-h text-[10px]"/> Configurar
                </button>
              </div>
            );
          })}
        </div>
      )}

      {editando && (
        <RutaTiposCobroModal
          ruta={editando}
          rutas={rutas}
          conceptos={tiposCobro}
          idSucursal={idSucursal}
          onClose={() => setEditando(null)}
          onGuardado={(cambios) => onConceptosActualizados?.(cambios)}
        />
      )}
    </div>
  );
};

export default RutasRetencionPanel;
