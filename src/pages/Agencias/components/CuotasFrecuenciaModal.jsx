import React, { useEffect, useMemo, useState } from 'react';
import { api } from '../../../config/axios';
import toast from 'react-hot-toast';

const money = (v) => `$${Number(v || 0).toFixed(2)}`;

const colorOrigen = (origen) => (
  origen === 'COBRO'
    ? 'bg-indigo-50 text-indigo-700 border-indigo-200'
    : 'bg-purple-50 text-purple-700 border-purple-200'
);

/**
 * Configura en qué rutas/frecuencias aplica cada cuota o concepto de retención
 * de una agencia. Ejemplo: en Tena, la Cuota Accidentes de $2 aplica solo en
 * las frecuencias propias de Tena, no en los buses que solo pasan por Tena.
 */
export const CuotasFrecuenciaModal = ({ initialData, onClose, onCancel }) => {
  const cerrar = onClose || onCancel;
  const [loading, setLoading] = useState(true);
  const [saving, setSaving] = useState(false);
  const [habilitado, setHabilitado] = useState(false);
  const [agencia, setAgencia] = useState(null);
  const [rutas, setRutas] = useState([]);
  const [conceptos, setConceptos] = useState([]);
  const [busqueda, setBusqueda] = useState('');
  const [expandidos, setExpandidos] = useState(() => new Set());
  const [rutasAbiertas, setRutasAbiertas] = useState(() => new Set());

  // key del concepto → Set de claves `ruta:hora`.
  // Si la key no existe, el concepto aplica en todas las frecuencias.
  const [configs, setConfigs] = useState(() => new Map());

  // Monto propio por frecuencia: `${ruta}:${hora}` → texto del input.
  // Vacío = se cobra el monto del concepto (comportamiento anterior).
  const [montos, setMontos] = useState(() => new Map());

  useEffect(() => {
    let activo = true;
    const cargar = async () => {
      setLoading(true);
      try {
        const res = await api.get('/sucursal/conceptosFrecuencia', {
          params: { id_sucursal: initialData?.id_sucursal },
        });
        if (!activo) return;
        if (!res.data?.success) {
          toast.error(res.data?.mensaje || 'No se pudo cargar la configuración');
          setConceptos([]);
          setRutas([]);
          return;
        }

        const data = res.data.data || {};
        setHabilitado(Boolean(res.data.habilitado));
        setAgencia(data);
        setRutas(data.rutas || []);

        const listaConceptos = data.conceptos || [];
        setConceptos(listaConceptos);

        const nuevos = new Map();
        const montosGuardados = new Map();
        for (const c of listaConceptos) {
          const frecuencias = Array.isArray(c.frecuencias) ? c.frecuencias : [];
          if (!c.todas && frecuencias.length > 0) {
            nuevos.set(
              c.key,
              new Set(frecuencias.map((f) => `${Number(f.id_ruta)}:${f.hora || ''}`))
            );
          }
          for (const f of frecuencias) {
            if (f.monto === null || f.monto === undefined) continue;
            montosGuardados.set(`${c.key}|${Number(f.id_ruta)}:${f.hora || ''}`, Number(f.monto).toFixed(2));
          }
        }
        setConfigs(nuevos);
        setMontos(montosGuardados);
        setRutasAbiertas(new Set());
      } catch (error) {
        if (activo) {
          console.error('Error cargando cuotas por frecuencia:', error);
          toast.error('Error de comunicación al cargar la configuración');
        }
      } finally {
        if (activo) setLoading(false);
      }
    };
    cargar();
    return () => { activo = false; };
  }, [initialData?.id_sucursal]);

  const conceptosFiltrados = useMemo(() => {
    const texto = busqueda.trim().toLowerCase();
    if (!texto) return conceptos;
    return conceptos.filter((c) => String(c.nombre || '').toLowerCase().includes(texto));
  }, [conceptos, busqueda]);

  const alternarConcepto = (key) => {
    setExpandidos((prev) => {
      const next = new Set(prev);
      if (next.has(key)) next.delete(key);
      else next.add(key);
      return next;
    });
  };

  const alternarRuta = (idRuta) => {
    setRutasAbiertas((prev) => {
      const next = new Set(prev);
      if (next.has(idRuta)) next.delete(idRuta);
      else next.add(idRuta);
      return next;
    });
  };

  const aplicarTodas = (key) => {
    setConfigs((prev) => {
      const next = new Map(prev);
      next.delete(key);
      return next;
    });
  };

  const toggleRuta = (key, idRuta) => {
    const actual = new Set(configs.get(key) || []);
    const claveRuta = `${Number(idRuta)}:`;

    // "Todas las horas" ya está activo: no se puede representar "ninguna"
    // porque el modelo interpreta "sin filas" como "aplica en todas".
    if (actual.size === 0 || actual.has(claveRuta)) {
      toast('Esta ruta ya cobra en todas sus horas. Para excluir una hora, desmárcala en la lista.');
      return;
    }

    actual.add(claveRuta);
    for (const k of [...actual]) {
      if (k.startsWith(`${Number(idRuta)}:`) && k !== claveRuta) actual.delete(k);
    }
    setConfigs((prev) => {
      const next = new Map(prev);
      next.set(key, actual);
      return next;
    });
  };

  /**
   * Marca/desmarca una hora concreta.
   *
   * Si el concepto está en "todas" (sin set, o con la ruta completa), al
   * desmarcar una hora se expande a todas las demás horas de la ruta. Así el
   * usuario puede expresar "todas menos 20:00" sin enumerar a mano.
   */
  const toggleHora = (key, idRuta, hora, frecuencias) => {
    const actual = new Set(configs.get(key) || []);
    const id = Number(idRuta);
    const claveRuta = `${id}:`;
    const clave = `${id}:${hora}`;
    const todasLasRutas = actual.size === 0;
    const todaLaRuta = actual.has(claveRuta);

    if (todasLasRutas) {
      // "Todas las rutas": al desmarcar una hora se expande a todas las
      // demás horas de todas las rutas. Así se expresa "todas menos esta".
      for (const r of rutas) {
        const rid = Number(r.id_ruta);
        const horasRuta = r.frecuencias || [];
        if (horasRuta.length === 0) {
          actual.add(`${rid}:`);
          continue;
        }
        for (const f of horasRuta) {
          if (rid === id && f.hora === hora) continue;
          actual.add(`${rid}:${f.hora}`);
        }
      }
    } else if (todaLaRuta) {
      actual.delete(claveRuta);
      for (const f of frecuencias || []) {
        if (f.hora !== hora) actual.add(`${id}:${f.hora}`);
      }
    } else if (actual.has(clave)) {
      actual.delete(clave);
    } else {
      actual.add(clave);
    }

    if (actual.size === 0) {
      toast.error('Debe quedar al menos una hora marcada. Si no marcas ninguna, la cuota aplica en todas.');
      return;
    }

    setConfigs((prev) => {
      const next = new Map(prev);
      next.set(key, actual);
      return next;
    });
  };

  const seleccionarTodo = (key) => {
    setConfigs((prev) => {
      const next = new Map(prev);
      const set = new Set();
      for (const r of rutas) {
        set.add(`${Number(r.id_ruta)}:`);
      }
      if (set.size === 0) next.delete(key);
      else next.set(key, set);
      return next;
    });
  };

  const cambiarMonto = (key, idRuta, hora, valor) => {
    setMontos((prev) => {
      const next = new Map(prev);
      const clave = `${key}|${Number(idRuta)}:${hora || ''}`;
      if (String(valor).trim() === '') next.delete(clave);
      else next.set(clave, valor);
      return next;
    });
  };

  const guardar = async () => {
    if (!habilitado) {
      toast.error('Activa "Retenciones por Frecuencias" en Configuración para guardar.');
      return;
    }

    const items = [];
    for (const c of conceptos) {
      if (!c.aplica_sucursal) continue;
      const set = configs.get(c.key);
      if (set && set.size > 0) {
        items.push({
          origen: c.origen,
          id_tipo_cobros: c.id_tipo_cobros,
          id_tipo_deuda: c.id_tipo_deuda,
          todas: false,
          frecuencias: [...set].map((clave) => {
            const separador = clave.indexOf(':');
            const monto = montos.get(`${c.key}|${clave}`);
            return {
              id_ruta: Number(clave.slice(0, separador)),
              hora: clave.slice(separador + 1),
              monto: monto === undefined || monto === '' ? null : monto,
            };
          }),
        });
      } else {
        items.push({
          origen: c.origen,
          id_tipo_cobros: c.id_tipo_cobros,
          id_tipo_deuda: c.id_tipo_deuda,
          todas: true,
          frecuencias: [],
        });
      }
    }

    setSaving(true);
    try {
      const res = await api.post('/sucursal/conceptosFrecuencia', {
        id_sucursal: agencia?.id_sucursal || initialData?.id_sucursal,
        items,
      });
      if (res.data?.success) {
        toast.success('Frecuencias por concepto guardadas');
        cerrar?.();
      } else {
        toast.error(res.data?.mensaje || 'No se pudo guardar la configuración');
      }
    } catch (error) {
      console.error('Error guardando cuotas por frecuencia:', error);
      toast.error('Error de comunicación al guardar la configuración');
    } finally {
      setSaving(false);
    }
  };

  return (
    <div className="flex flex-col gap-4">
      <div className="rounded-2xl border border-indigo-200 bg-indigo-50/70 p-4">
        <div className="flex flex-wrap items-start justify-between gap-3">
          <div>
            <p className="text-[10px] font-black uppercase tracking-widest text-indigo-500">Agencia / Sucursal</p>
            <h3 className="text-lg font-black text-slate-800">
              {agencia?.nombre_sucursal || initialData?.nombre_sucursal || 'Agencia'}
            </h3>
            <p className="mt-1 text-[11px] font-semibold text-slate-500">
              Porcentaje de retención: <span className="font-black text-indigo-700">{Number(agencia?.porcentaje_retencion || initialData?.porcentaje_retencion || 0).toFixed(2)}%</span>
              <span className="mx-2 text-slate-300">·</span>
              Las cuotas fijas se descuentan del sobrante de este % (en una oficina al 100%, de todo el 100%).
            </p>
          </div>
          <div className="rounded-xl border border-indigo-200 bg-white px-3 py-2 text-right">
            <p className="text-[9px] font-black uppercase tracking-widest text-slate-400">Conceptos con excepción</p>
            <p className="text-xl font-black text-indigo-700">
              {[...configs.values()].filter((s) => s && s.size > 0).length}
            </p>
          </div>
        </div>
      </div>

      {!loading && !habilitado && (
        <div className="rounded-xl border border-amber-200 bg-amber-50 p-3 text-[11px] font-semibold text-amber-800">
          <i className="fas fa-lock mr-2" />
          La opción está deshabilitada. Actívala en <strong>Configuración → Boletería → Retenciones por Frecuencias</strong> para poder guardar cambios.
        </div>
      )}

      <div className="relative">
        <i className="fas fa-search absolute left-3 top-1/2 -translate-y-1/2 text-xs text-slate-400" />
        <input
          type="text"
          value={busqueda}
          onChange={(e) => setBusqueda(e.target.value)}
          placeholder="Buscar cuota o concepto (Cuota Accidentes, Unión de Tungurahua...)"
          className="h-10 w-full rounded-xl border border-slate-200 bg-slate-50 pl-9 pr-3 text-xs font-bold text-slate-700 outline-none focus:border-indigo-400 focus:ring-4 focus:ring-indigo-500/10"
        />
      </div>

      <div className="max-h-[56vh] overflow-y-auto pr-1 space-y-2 scrollbar-thin scrollbar-thumb-slate-200">
        {loading ? (
          <div className="flex flex-col items-center justify-center gap-2 py-14 text-slate-400">
            <i className="fas fa-circle-notch fa-spin text-2xl text-indigo-500" />
            <p className="text-xs font-bold">Cargando conceptos y frecuencias...</p>
          </div>
        ) : conceptosFiltrados.length === 0 ? (
          <div className="py-12 text-center text-xs font-bold text-slate-400">
            No se encontraron conceptos con ese criterio.
          </div>
        ) : (
          conceptosFiltrados.map((c) => {
            const abierto = expandidos.has(c.key);
            const set = configs.get(c.key);
            const cantidad = set ? set.size : 0;
            const aplica = c.aplica_sucursal !== false;
            const esFija = Boolean(c.es_cuota_fija);

            return (
              <div
                key={c.key}
                className={`overflow-hidden rounded-xl border bg-white ${aplica ? 'border-slate-200' : 'border-slate-100 opacity-70'}`}
              >
                <div className="flex flex-wrap items-center gap-2 px-3 py-2.5">
                  <button
                    type="button"
                    disabled={!aplica || !habilitado}
                    onClick={() => alternarConcepto(c.key)}
                    className="flex h-7 w-7 shrink-0 items-center justify-center rounded-lg border border-slate-200 text-slate-500 hover:bg-slate-50 disabled:cursor-not-allowed disabled:opacity-40"
                    title={abierto ? 'Ocultar frecuencias' : 'Seleccionar frecuencias'}
                  >
                    <i className={`fas fa-chevron-${abierto ? 'down' : 'right'} text-[10px]`} />
                  </button>

                  <div className="min-w-[200px] flex-1">
                    <div className="flex flex-wrap items-center gap-1.5">
                      <p className="text-xs font-black uppercase tracking-tight text-slate-800">{c.nombre}</p>
                      <span className={`rounded border px-1.5 py-0.5 text-[9px] font-black ${colorOrigen(c.origen)}`}>
                        {c.origen === 'COBRO' ? 'COBRO' : 'CONCEPTO'}
                      </span>
                      {esFija && (
                        <span className="rounded border border-emerald-200 bg-emerald-50 px-1.5 py-0.5 text-[9px] font-black text-emerald-700">
                          CUOTA FIJA
                        </span>
                      )}
                    </div>
                    <p className="mt-0.5 text-[9px] font-bold uppercase tracking-wider text-slate-400">
                      {Number(c.monto) > 0 ? money(c.monto) : 'Monto según deuda'}
                      {(() => {
                        const propios = [...(set || [])].filter((clave) => montos.has(`${c.key}|${clave}`)).length;
                        return propios > 0 ? (
                          <span className="ml-1.5 rounded border border-amber-200 bg-amber-50 px-1 py-0.5 text-[8px] font-black text-amber-700">
                            {propios} monto(s) propio(s)
                          </span>
                        ) : null;
                      })()}
                      <span className="mx-1.5">·</span>
                      {!aplica
                        ? 'No aplica en esta oficina'
                        : cantidad > 0
                          ? `${cantidad} frecuencia(s) seleccionada(s)`
                          : 'Todas las frecuencias'}
                    </p>
                  </div>

                  <div className="flex items-center gap-1.5">
                    {aplica && cantidad > 0 && (
                      <button
                        type="button"
                        disabled={!habilitado}
                        onClick={() => aplicarTodas(c.key)}
                        className="h-8 rounded-lg border border-slate-200 bg-white px-2.5 text-[9px] font-bold text-slate-600 hover:bg-slate-50 disabled:opacity-40"
                      >
                        Usar todas
                      </button>
                    )}
                    {!aplica && (
                      <span className="rounded-md border border-slate-200 bg-slate-50 px-2 py-1 text-[9px] font-black uppercase text-slate-500">
                        No aplica
                      </span>
                    )}
                  </div>
                </div>

                {abierto && aplica && (
                  <div className="border-t border-slate-100 bg-slate-50/60 px-3 py-2">
                    <div className="mb-2 flex flex-wrap items-center justify-between gap-2">
                      <p className="text-[10px] font-semibold text-slate-500">
                        Marca las horas donde <strong>sí</strong> se cobra. Al desmarcar una hora desde “Toda la ruta”,
                        se sigue cobrando en las demás (ej. todas menos 20:00). Si no marcas nada, aplica en todas.
                      </p>
                      <div className="flex items-center gap-1.5">
                        <button
                          type="button"
                          disabled={!habilitado}
                          onClick={() => seleccionarTodo(c.key)}
                          className="h-7 rounded-lg border border-slate-200 bg-white px-2 text-[9px] font-bold text-slate-600 hover:bg-slate-100 disabled:opacity-40"
                        >
                          Seleccionar todo
                        </button>
                        <button
                          type="button"
                          disabled={!habilitado}
                          onClick={() => aplicarTodas(c.key)}
                          className="h-7 rounded-lg border border-rose-200 bg-white px-2 text-[9px] font-bold text-rose-600 hover:bg-rose-50 disabled:opacity-40"
                        >
                          Quitar selección
                        </button>
                      </div>
                    </div>

                    <div className="max-h-64 space-y-1.5 overflow-y-auto pr-1">
                      {rutas.map((ruta) => {
                        const idRuta = Number(ruta.id_ruta);
                        const abiertaRuta = rutasAbiertas.has(idRuta) || Boolean(busqueda.trim());
                        const claveRuta = `${idRuta}:`;
                        const sinFrecuencias = !set || set.size === 0;
                        const todaRuta = sinFrecuencias || Boolean(set && set.has(claveRuta));
                        const frecuencias = ruta.frecuencias || [];
                        const seleccionadasRuta = frecuencias.filter((f) => todaRuta || (set && set.has(`${idRuta}:${f.hora}`))).length;

                        return (
                          <div key={idRuta} className="overflow-hidden rounded-lg border border-slate-200 bg-white">
                            <div className="flex flex-wrap items-center gap-2 px-2.5 py-1.5">
                              <input
                                type="checkbox"
                                checked={todaRuta}
                                disabled={!habilitado}
                                onChange={() => toggleRuta(c.key, idRuta)}
                                className="h-3.5 w-3.5 accent-indigo-600"
                                title="Toda la ruta"
                              />
                              <button
                                type="button"
                                onClick={() => alternarRuta(idRuta)}
                                className="flex min-w-0 flex-1 items-center gap-1.5 text-left"
                              >
                                <i className={`fas fa-chevron-${abiertaRuta ? 'down' : 'right'} text-[9px] text-slate-400`} />
                                <span className="truncate text-[11px] font-black uppercase tracking-tight text-slate-700">
                                  {ruta.nombre_ruta || `Ruta #${idRuta}`}
                                </span>
                              </button>
                              <span className="text-[9px] font-bold text-slate-400">
                                {todaRuta
                                  ? 'Toda la ruta'
                                  : frecuencias.length === 0
                                    ? 'Sin horarios'
                                    : `${seleccionadasRuta}/${frecuencias.length} frecuencia(s)`}
                              </span>
                            </div>

                            {abiertaRuta && (
                              <div className="border-t border-slate-100 bg-slate-50/50 px-2.5 py-1.5">
                                {frecuencias.length === 0 ? (
                                  <p className="text-[9px] font-semibold text-slate-400">
                                    Esta ruta no tiene horarios definidos. Marca el check de la ruta para aplicarla completa.
                                  </p>
                                ) : (
                                  <div className="flex flex-wrap gap-1.5">
                                    {frecuencias.map((f) => {
                                      const clave = `${idRuta}:${f.hora}`;
                                      const marcada = todaRuta || Boolean(set && set.has(clave));
                                      const montoClave = `${c.key}|${clave}`;
                                      const montoValor = montos.get(montoClave);
                                      // Solo los conceptos con monto propio (cuotas
                                      // fijas) admiten un valor distinto por hora.
                                      const permiteMonto = aplica && Number(c.monto) > 0;
                                      return (
                                        <div
                                          key={f.hora}
                                          className={`flex items-center gap-1 rounded-lg border px-2 py-1 text-[10px] font-bold transition-all ${
                                            marcada
                                              ? 'border-indigo-300 bg-indigo-50 text-indigo-700'
                                              : 'border-slate-200 bg-white text-slate-500'
                                          } ${!habilitado ? 'opacity-50' : ''}`}
                                        >
                                          <label
                                            className={`flex cursor-pointer items-center gap-1 ${!habilitado ? 'cursor-not-allowed' : ''}`}
                                            title={f.dias?.join(', ') || ''}
                                          >
                                            <input
                                              type="checkbox"
                                              checked={marcada}
                                              disabled={!habilitado}
                                              onChange={() => toggleHora(c.key, idRuta, f.hora, frecuencias)}
                                              className="h-3 w-3 accent-indigo-600"
                                            />
                                            <span className="font-mono font-black">{f.hora}</span>
                                            <span className={`text-[8px] uppercase ${f.activo ? 'text-emerald-600' : 'text-slate-400'}`}>
                                              {f.activo ? 'activa' : 'inactiva'}
                                            </span>
                                          </label>

                                          {permiteMonto && marcada && (
                                            <span className="relative">
                                              <span className="pointer-events-none absolute left-1 top-1/2 -translate-y-1/2 text-[8px] font-black text-slate-400">$</span>
                                              <input
                                                type="number"
                                                step="0.01"
                                                min="0"
                                                value={montoValor ?? ''}
                                                disabled={!habilitado}
                                                onChange={(e) => cambiarMonto(c.key, idRuta, f.hora, e.target.value)}
                                                placeholder={Number(c.monto).toFixed(2)}
                                                title="Monto que se cobra en esta frecuencia (vacío = monto del concepto)"
                                                className="h-6 w-16 rounded border border-indigo-200 bg-white pl-3.5 pr-1 text-right text-[10px] font-mono font-black text-indigo-800 outline-none focus:border-indigo-400"
                                              />
                                            </span>
                                          )}
                                        </div>
                                      );
                                    })}
                                  </div>
                                )}
                              </div>
                            )}
                          </div>
                        );
                      })}
                    </div>
                  </div>
                )}
              </div>
            );
          })
        )}
      </div>

      <div className="flex flex-wrap items-center justify-between gap-3 border-t border-slate-100 pt-3">
        <p className="max-w-md text-[10px] font-semibold text-slate-400">
          Las horas marcadas son las que cobran. Sin frecuencias marcadas el concepto aplica en todas las rutas
          de la oficina (comportamiento anterior). En los conceptos con valor propio puedes escribir un
          <strong> monto distinto por frecuencia</strong> (ej. seguro $1 en Quito y $2 en Ambato); si lo dejas vacío
          se cobra el monto del concepto.
        </p>
        <div className="flex items-center gap-2">
          <button
            type="button"
            onClick={cerrar}
            className="h-9 rounded-lg border border-slate-200 px-4 text-xs font-bold text-slate-600 transition-all hover:bg-slate-50"
          >
            Cancelar
          </button>
          <button
            type="button"
            onClick={guardar}
            disabled={saving || loading || !habilitado}
            className="flex h-9 items-center gap-2 rounded-lg bg-indigo-600 px-4 text-xs font-bold text-white shadow-sm transition-all hover:bg-indigo-700 disabled:cursor-not-allowed disabled:opacity-50"
          >
            {saving ? <><i className="fas fa-circle-notch fa-spin" /> Guardando...</> : <><i className="fas fa-save" /> Guardar configuración</>}
          </button>
        </div>
      </div>
    </div>
  );
};

export default CuotasFrecuenciaModal;
