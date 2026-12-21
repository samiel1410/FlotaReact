import React, { useMemo, useState } from 'react';
import {
  filtrarTiposCobro,
  listarTiposCobroEnRuta,
} from '../../../utils/retencionesConfigUtils';
import { RutaTiposCobroDetalle } from './RutaTiposCobroDetalle';

export const RutasRetencionPanel = ({
  config,
  idSucursal,
  habilitado,
  onConceptosActualizados,
}) => {
  const [busqueda, setBusqueda] = useState('');
  const [rutaExpandida, setRutaExpandida] = useState(null);

  const rutas = useMemo(() => config?.rutas || [], [config]);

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

  const alternarRuta = (ruta) => {
    const id = Number(ruta.id_ruta);
    setRutaExpandida((prev) => (prev === id ? null : id));
  };

  return (
    <div className="space-y-4">
      <div className="flex flex-wrap items-end justify-between gap-2">
        <div>
          <h2 className="text-sm font-black text-slate-800">Viajes y Rutas</h2>
          <p className="mt-0.5 text-[11px] font-semibold text-slate-500">
            Abre una ruta para ver todos sus horarios y elegir en cuáles se aplican los tipos de cobro.
          </p>
        </div>
        <span className="rounded-md bg-slate-100 px-2 py-1 text-[10px] font-black text-slate-500">
          {rutas.length} ruta(s) · {tiposCobro.length} tipo(s) de cobro activo(s)
        </span>
      </div>

      {tiposCobro.length === 0 && (
        <div className="rounded-xl border border-amber-200 bg-amber-50 px-3 py-2.5 text-[11px] font-semibold text-amber-800">
          <i className="fas fa-info-circle mr-1.5" />
          No hay tipos de cobro activos en esta agencia. Actívalos primero en la pestaña Sucursales.
        </div>
      )}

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
            const idRuta = Number(ruta.id_ruta);
            const expandida = rutaExpandida === idRuta;
            const tipos = tiposPorRuta.get(idRuta) || [];
            const enToda = tipos.filter((t) => t.alcance === 'TODA');
            const porHoras = tipos.filter((t) => t.alcance === 'HORAS');
            const cantidadHoras = (ruta.frecuencias || []).length;

            return (
              <div key={ruta.id_ruta} className={expandida ? 'bg-indigo-50/10' : ''}>
                <div className="flex flex-wrap items-center gap-3 px-4 py-3">
                  <div className="min-w-[220px] flex-1">
                    <div className="flex flex-wrap items-center gap-2">
                      <p className="text-xs font-black uppercase tracking-tight text-slate-800">
                        {ruta.nombre_ruta || `Ruta #${idRuta}`}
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
                    disabled={!habilitado || tiposCobro.length === 0}
                    onClick={() => alternarRuta(ruta)}
                    title={tiposCobro.length === 0 ? 'Activa tipos de cobro en la pestaña Sucursales.' : ''}
                    className={`flex h-9 items-center gap-1.5 rounded-lg border px-3 text-[11px] font-bold transition-all disabled:cursor-not-allowed disabled:opacity-50 ${
                      expandida
                        ? 'border-indigo-300 bg-indigo-50 text-indigo-700'
                        : 'border-slate-200 bg-white text-slate-700 hover:bg-slate-50'
                    }`}
                  >
                    <i className={`fas ${expandida ? 'fa-chevron-up' : 'fa-sliders-h'} text-[10px]`} />
                    {expandida ? 'Ocultar' : 'Configurar'}
                  </button>
                </div>

                {expandida && (
                  <RutaTiposCobroDetalle
                    ruta={ruta}
                    rutas={rutas}
                    conceptos={tiposCobro}
                    idSucursal={idSucursal}
                    habilitado={habilitado}
                    onCerrar={() => setRutaExpandida(null)}
                    onGuardado={(cambios) => onConceptosActualizados?.(cambios)}
                  />
                )}
              </div>
            );
          })}
        </div>
      )}
    </div>
  );
};

export default RutasRetencionPanel;
