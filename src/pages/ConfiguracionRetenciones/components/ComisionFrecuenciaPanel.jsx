import React, { useEffect, useMemo, useState } from 'react';
import { api } from '../../../config/axios';
import toast from 'react-hot-toast';
import {
  DIAS_CORTOS,
  OPCIONES_MODO,
  colorModo,
  etiquetaModoCorta,
  construirEstadoModos,
  cambiarModoGeneral,
  cambiarModoRuta,
  cambiarModoFrecuencia,
  construirPayloadModos,
  contarExcepcionesModos,
  modoEfectivoRuta,
  modoEfectivoFrecuencia,
} from '../../../utils/retencionesConfigUtils';

const selectorClass = 'h-9 w-full rounded-lg border border-slate-200 bg-white px-2 text-[11px] font-bold text-slate-700 outline-none focus:border-indigo-400 focus:ring-2 focus:ring-indigo-500/10 disabled:bg-slate-100 disabled:text-slate-400';

const LEYENDAS = [
  {
    modo: 'NORMAL',
    color: 'bg-slate-100 text-slate-600 border-slate-200',
    texto: 'Usa el % individual del busero; si no tiene, el % de la agencia.',
  },
  {
    modo: 'AGENCIA',
    color: 'bg-indigo-100 text-indigo-700 border-indigo-200',
    texto: 'Ignora el % del busero y retiene con el % de la agencia.',
  },
  {
    modo: 'SIN_RETENCION',
    color: 'bg-rose-100 text-rose-700 border-rose-200',
    texto: 'No retiene el % de comisión; multas y costos directos siguen aplicando.',
  },
  {
    modo: 'SIN_RETENCION_TOTAL',
    color: 'bg-rose-600 text-white border-rose-700',
    texto: 'Entrega completa: no retiene % ni cuotas fijas ni deudas.',
  },
];

export const ComisionFrecuenciaPanel = ({
  config,
  idSucursal,
  habilitado,
  onResumen,
}) => {
  const [estadoInicial, setEstadoInicial] = useState(() => construirEstadoModos(config));
  const [estado, setEstado] = useState(estadoInicial);
  const [busqueda, setBusqueda] = useState('');
  const [soloExcepciones, setSoloExcepciones] = useState(false);
  const [expandidas, setExpandidas] = useState(() => new Set());
  const [saving, setSaving] = useState(false);

  const payloadInicial = useMemo(() => construirPayloadModos(estadoInicial), [estadoInicial]);
  const payloadActual = useMemo(() => construirPayloadModos(estado), [estado]);
  const dirty = JSON.stringify(payloadActual) !== JSON.stringify(payloadInicial);
  const excepciones = contarExcepcionesModos(estado);

  useEffect(() => {
    onResumen?.({ modoGeneral: estado.modoGeneral, excepciones });
  }, [estado.modoGeneral, excepciones, onResumen]);

  const rutas = useMemo(() => config?.rutas || [], [config]);
  const rutasFiltradas = useMemo(() => {
    const texto = busqueda.trim().toLowerCase();
    return rutas.filter((ruta) => {
      if (soloExcepciones) {
        const idRuta = Number(ruta.id_ruta);
        const efectivoRuta = modoEfectivoRuta(estado, idRuta);
        const tieneExcepcionRuta = estado.porRuta.has(idRuta);
        const tieneExcepcionHora = (ruta.frecuencias || []).some((f) => (
          estado.porFrecuencia.has(`${idRuta}:${f.hora}`)
          && estado.porFrecuencia.get(`${idRuta}:${f.hora}`) !== efectivoRuta
        ));
        if (!tieneExcepcionRuta && !tieneExcepcionHora) return false;
      }
      if (!texto) return true;
      return (
        String(ruta.nombre_ruta || '').toLowerCase().includes(texto)
        || String(ruta.codigo_ruta || '').toLowerCase().includes(texto)
        || (ruta.frecuencias || []).some((f) => String(f.hora || '').includes(texto))
      );
    });
  }, [rutas, busqueda, soloExcepciones, estado]);

  const alternarRuta = (idRuta) => {
    setExpandidas((prev) => {
      const siguiente = new Set(prev);
      if (siguiente.has(idRuta)) siguiente.delete(idRuta);
      else siguiente.add(idRuta);
      return siguiente;
    });
  };

  const expandirTodas = () => {
    setExpandidas(new Set(rutas.map((r) => Number(r.id_ruta))));
  };

  const guardar = async () => {
    if (!habilitado || saving || !dirty) return;
    setSaving(true);
    try {
      const res = await api.post('/sucursal/retencionesFrecuencia', {
        id_sucursal: config?.id_sucursal || idSucursal,
        modo_general: estado.modoGeneral,
        items: payloadActual.items,
      });
      if (res.data?.success) {
        toast.success('Comisión por viaje y hora guardada');
        const siguiente = construirEstadoModos({
          modoGeneral: res.data.modo_general || estado.modoGeneral,
          rutas: rutas.map((ruta) => {
            const idRuta = Number(ruta.id_ruta);
            const efectivoRuta = estado.porRuta.get(idRuta) || estado.modoGeneral;
            return {
              ...ruta,
              configurada_ruta: estado.porRuta.has(idRuta),
              modo_ruta: efectivoRuta,
              frecuencias: (ruta.frecuencias || []).map((f) => {
                const clave = `${idRuta}:${f.hora}`;
                return {
                  ...f,
                  configurada: estado.porFrecuencia.has(clave),
                  modo: estado.porFrecuencia.get(clave) || efectivoRuta,
                };
              }),
            };
          }),
        });
        setEstadoInicial(siguiente);
        setEstado(siguiente);
      } else {
        toast.error(res.data?.mensaje || 'No se pudo guardar la configuración');
      }
    } catch (error) {
      console.error('Error guardando comisión por viaje y hora:', error);
      toast.error(error?.response?.data?.mensaje || 'Error de comunicación al guardar');
    } finally {
      setSaving(false);
    }
  };

  return (
    <div className="space-y-4">
      <div className="grid gap-1.5 text-[10px] font-semibold text-slate-600 sm:grid-cols-2 xl:grid-cols-4">
        {LEYENDAS.map((item) => (
          <div key={item.modo} className="rounded-xl border border-slate-200 bg-white px-2.5 py-2">
            <span className={`mr-1 inline-block rounded border px-1.5 py-0.5 text-[9px] font-black ${item.color}`}>
              {etiquetaModoCorta(item.modo)}
            </span>
            {item.texto}
          </div>
        ))}
      </div>

      <div className="rounded-2xl border border-slate-200 bg-white p-4">
        <div className="flex flex-wrap items-center justify-between gap-3">
          <div className="min-w-[240px] flex-1">
            <p className="text-[10px] font-black uppercase tracking-widest text-slate-400">
              Configuración general de la agencia
            </p>
            <h4 className="text-sm font-black text-slate-800">Todas las rutas y frecuencias</h4>
            <p className="mt-1 max-w-2xl text-[11px] font-semibold leading-snug text-slate-500">
              Aplica a cualquier salida de esta agencia que no tenga una excepción por ruta u horario.
              El horario específico manda sobre la ruta y la ruta manda sobre esta configuración general.
            </p>
          </div>
          <div className="flex items-center gap-2">
            <span className={`hidden rounded-md border px-1.5 py-0.5 text-[9px] font-black sm:inline-block ${colorModo(estado.modoGeneral)}`}>
              {etiquetaModoCorta(estado.modoGeneral)}
            </span>
            <select
              value={estado.modoGeneral}
              disabled={!habilitado}
              onChange={(e) => setEstado((prev) => cambiarModoGeneral(prev, e.target.value))}
              className={`${selectorClass} min-w-[220px]`}
              title="Modo general para todas las rutas y frecuencias de esta agencia"
            >
              {OPCIONES_MODO.map((op) => (
                <option key={op.value} value={op.value}>{op.label}</option>
              ))}
            </select>
          </div>
        </div>
      </div>

      {!habilitado && (
        <div className="rounded-xl border border-amber-200 bg-amber-50 p-3 text-[11px] font-semibold text-amber-800">
          <i className="fas fa-lock mr-2" />
          La configuración por viaje y hora está desactivada. Actívala arriba para editar los modos por ruta u horario.
        </div>
      )}

      <div className="flex flex-wrap items-center gap-2">
        <div className="relative min-w-[220px] flex-1">
          <i className="fas fa-search absolute left-3 top-1/2 -translate-y-1/2 text-xs text-slate-400" />
          <input
            type="text"
            value={busqueda}
            onChange={(e) => setBusqueda(e.target.value)}
            placeholder="Buscar ruta por nombre, código u horario..."
            className="h-10 w-full rounded-xl border border-slate-200 bg-white pl-9 pr-3 text-xs font-bold text-slate-700 outline-none focus:border-indigo-400 focus:ring-4 focus:ring-indigo-500/10"
          />
        </div>
        <label className="flex h-10 cursor-pointer items-center gap-2 rounded-xl border border-slate-200 bg-white px-3 text-[10px] font-bold text-slate-600">
          <input
            type="checkbox"
            checked={soloExcepciones}
            onChange={(e) => setSoloExcepciones(e.target.checked)}
            className="h-3.5 w-3.5 accent-indigo-600"
          />
          Solo rutas con excepciones
        </label>
        <button
          type="button"
          onClick={expandirTodas}
          className="h-10 rounded-xl border border-slate-200 bg-white px-3 text-[10px] font-bold text-slate-600 hover:bg-slate-50"
        >
          <i className="fas fa-angle-double-down mr-1" /> Expandir rutas
        </button>
      </div>

      <div className="space-y-2">
        {rutasFiltradas.length === 0 ? (
          <div className="rounded-2xl border border-dashed border-slate-200 bg-white py-12 text-center text-xs font-bold text-slate-400">
            No hay rutas con ese criterio.
          </div>
        ) : (
          rutasFiltradas.map((ruta) => {
            const idRuta = Number(ruta.id_ruta);
            const abierta = expandidas.has(idRuta) || Boolean(busqueda.trim());
            const efectivoRuta = modoEfectivoRuta(estado, idRuta);
            const configuradaRuta = estado.porRuta.has(idRuta);
            const frecuencias = ruta.frecuencias || [];
            const excepcionesHora = frecuencias.filter((f) => {
              const clave = `${idRuta}:${f.hora}`;
              return estado.porFrecuencia.has(clave) && estado.porFrecuencia.get(clave) !== efectivoRuta;
            }).length;

            return (
              <div
                key={idRuta}
                className={`overflow-hidden rounded-xl border bg-white ${configuradaRuta || excepcionesHora > 0 ? 'border-indigo-200' : 'border-slate-200'}`}
              >
                <div className="flex flex-wrap items-center gap-2 px-3 py-2.5">
                  <button
                    type="button"
                    onClick={() => alternarRuta(idRuta)}
                    className="flex h-7 w-7 shrink-0 items-center justify-center rounded-lg border border-slate-200 text-slate-500 hover:bg-slate-50"
                    title={abierta ? 'Ocultar horarios' : 'Ver horarios'}
                  >
                    <i className={`fas fa-chevron-${abierta ? 'down' : 'right'} text-[10px]`} />
                  </button>

                  <div className="min-w-[190px] flex-1">
                    <p className="text-xs font-black uppercase tracking-tight text-slate-800">
                      {ruta.nombre_ruta || `Ruta #${idRuta}`}
                    </p>
                    <p className="text-[9px] font-bold uppercase tracking-wider text-slate-400">
                      {ruta.codigo_ruta ? `Código ${ruta.codigo_ruta} · ` : ''}
                      {frecuencias.length} horario(s)
                      {configuradaRuta ? ' · excepción de ruta' : ''}
                      {excepcionesHora > 0 ? ` · ${excepcionesHora} excepción(es) por hora` : ''}
                      {Number(ruta.estado_ruta) === 0 ? ' · Ruta inactiva' : ''}
                    </p>
                  </div>

                  <div className="flex items-center gap-2">
                    <span className={`hidden rounded-md border px-1.5 py-0.5 text-[9px] font-black md:inline-block ${colorModo(efectivoRuta)}`}>
                      Toda la ruta: {etiquetaModoCorta(efectivoRuta)}
                    </span>
                    <select
                      value={efectivoRuta}
                      disabled={!habilitado}
                      onChange={(e) => setEstado((prev) => cambiarModoRuta(prev, idRuta, e.target.value))}
                      className={`${selectorClass} min-w-[205px]`}
                      title="Modo para todas las frecuencias de esta ruta"
                    >
                      {OPCIONES_MODO.map((op) => (
                        <option key={op.value} value={op.value}>
                          {op.label}{op.value === estado.modoGeneral ? ' (general)' : ''}
                        </option>
                      ))}
                    </select>
                  </div>
                </div>

                {abierta && (
                  <div className="border-t border-slate-100 bg-slate-50/60 px-3 py-2.5">
                    {frecuencias.length === 0 ? (
                      <p className="py-1 text-[10px] font-bold text-slate-400">
                        Esta ruta no tiene horarios definidos en su itinerario. Se aplica el modo de «Toda la ruta».
                      </p>
                    ) : (
                      <div className="grid gap-1.5 md:grid-cols-2">
                        {frecuencias.map((f) => {
                          const clave = `${idRuta}:${f.hora}`;
                          const modo = modoEfectivoFrecuencia(estado, idRuta, f.hora);
                          const esExcepcion = estado.porFrecuencia.has(clave)
                            && estado.porFrecuencia.get(clave) !== efectivoRuta;

                          return (
                            <div
                              key={f.hora}
                              className={`flex items-center gap-2 rounded-lg border px-2 py-1.5 ${esExcepcion ? 'border-indigo-300 bg-indigo-50/70' : 'border-slate-200 bg-white'}`}
                            >
                              <div className="min-w-[68px]">
                                <p className="font-mono text-xs font-black text-slate-800">{f.hora}</p>
                                <p className={`text-[8px] font-black uppercase tracking-wider ${f.activo ? 'text-emerald-600' : 'text-slate-400'}`}>
                                  {f.activo ? 'Activa' : 'Inactiva'}
                                </p>
                              </div>
                              <div className="hidden flex-1 flex-wrap gap-0.5 lg:flex">
                                {Object.entries(DIAS_CORTOS).map(([dia, corto]) => (
                                  <span
                                    key={dia}
                                    className={`rounded px-1 py-0.5 text-[8px] font-bold ${f.dias?.includes(dia) ? 'bg-slate-200 text-slate-700' : 'bg-slate-100 text-slate-300'}`}
                                    title={dia}
                                  >
                                    {corto}
                                  </span>
                                ))}
                              </div>
                              {esExcepcion && (
                                <span className="rounded border border-indigo-200 bg-white px-1 py-0.5 text-[8px] font-black uppercase text-indigo-600">
                                  Excepción
                                </span>
                              )}
                              <select
                                value={modo}
                                disabled={!habilitado}
                                onChange={(e) => setEstado((prev) => cambiarModoFrecuencia(prev, idRuta, f.hora, e.target.value))}
                                className={`${selectorClass} max-w-[200px]`}
                                title="Modo para este horario"
                              >
                                {OPCIONES_MODO.map((op) => (
                                  <option key={op.value} value={op.value}>
                                    {op.label}{op.value === efectivoRuta ? ' (ruta)' : ''}
                                  </option>
                                ))}
                              </select>
                            </div>
                          );
                        })}
                      </div>
                    )}
                  </div>
                )}
              </div>
            );
          })
        )}
      </div>

      <div className="sticky bottom-0 z-10 flex flex-wrap items-center justify-between gap-3 rounded-xl border border-slate-200 bg-white/95 px-3 py-2.5 shadow-sm backdrop-blur">
        <p className="max-w-2xl text-[10px] font-semibold text-slate-500">
          Precedencia: <b>horario</b> &gt; <b>ruta</b> &gt; <b>general</b>.
          {' '}
          Excepciones activas: <b className="text-indigo-700">{excepciones}</b>.
          {' '}
          Las cuotas fijas y deudas se configuran en la pestaña «Cuotas y cobros».
        </p>
        <div className="flex items-center gap-2">
          <button
            type="button"
            onClick={() => setEstado(estadoInicial)}
            disabled={!dirty || saving}
            className="h-9 rounded-lg border border-slate-200 px-4 text-xs font-bold text-slate-600 hover:bg-slate-50 disabled:cursor-not-allowed disabled:opacity-50"
          >
            Descartar
          </button>
          <button
            type="button"
            onClick={guardar}
            disabled={!dirty || saving || !habilitado}
            className="flex h-9 items-center gap-2 rounded-lg bg-indigo-600 px-4 text-xs font-bold text-white shadow-sm transition-all hover:bg-indigo-700 disabled:cursor-not-allowed disabled:opacity-50"
          >
            {saving ? (
              <><i className="fas fa-circle-notch fa-spin" /> Guardando...</>
            ) : (
              <><i className="fas fa-save" /> Guardar comisión</>
            )}
          </button>
        </div>
      </div>
    </div>
  );
};

export default ComisionFrecuenciaPanel;
