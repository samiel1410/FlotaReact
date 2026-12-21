import React, { useCallback, useEffect, useMemo, useState } from 'react';
import { api } from '../../config/axios';
import toast from 'react-hot-toast';
import {
  construirEstadoModos,
  contarExcepcionesModos,
  colorModo,
  etiquetaModoCorta,
  parsearPorcentaje,
} from '../../utils/retencionesConfigUtils';
import { ComisionFrecuenciaPanel } from './components/ComisionFrecuenciaPanel';
import { ConceptosFrecuenciaPanel } from './components/ConceptosFrecuenciaPanel';
import { BuserosRetencionPanel } from './components/BuserosRetencionPanel';

const LS_SUCURSAL = 'flota.retencionesConfig.sucursal';

const TABS = [
  { id: 'comision', icon: 'fas fa-percent', label: 'Comisión por viaje y hora', short: 'Comisión' },
  { id: 'cuotas', icon: 'fas fa-coins', label: 'Cuotas y cobros por viaje y hora', short: 'Cuotas y cobros' },
  { id: 'buseros', icon: 'fas fa-user-tie', label: 'Buseros (% individual)', short: 'Buseros' },
];

const cargarResumenConceptos = (conceptos = []) => {
  const aplican = conceptos.filter((c) => c.aplica_sucursal).length;
  return {
    total: conceptos.length,
    aplican,
    noAplican: conceptos.length - aplican,
    conExcepciones: conceptos.filter((c) => c.todas === false).length,
  };
};

export const ConfiguracionRetencionesPage = () => {
  const [sucursales, setSucursales] = useState([]);
  const [loadingSucursales, setLoadingSucursales] = useState(true);
  const [busquedaSucursal, setBusquedaSucursal] = useState('');
  const [idSucursal, setIdSucursal] = useState(null);

  const [config, setConfig] = useState(null);
  const [loadingConfig, setLoadingConfig] = useState(false);
  const [habilitado, setHabilitado] = useState(false);
  const [activando, setActivando] = useState(false);

  const [tab, setTab] = useState('comision');
  const [porcentaje, setPorcentaje] = useState('0.00');
  const [porcentajeGuardado, setPorcentajeGuardado] = useState(0);
  const [savingPct, setSavingPct] = useState(false);

  const [resumenComision, setResumenComision] = useState({ modoGeneral: 'NORMAL', excepciones: 0 });
  const [resumenConceptos, setResumenConceptos] = useState({
    total: 0,
    aplican: 0,
    noAplican: 0,
    conExcepciones: 0,
  });

  useEffect(() => {
    let activo = true;
    const cargarSucursales = async () => {
      setLoadingSucursales(true);
      try {
        const res = await api.get('/sucursal/sucursalselect');
        const lista = Array.isArray(res.data?.data)
          ? res.data.data
          : (Array.isArray(res.data) ? res.data : []);
        const ordenadas = [...lista].sort((a, b) => (
          String(a.nombre_sucursal || '').localeCompare(String(b.nombre_sucursal || ''), 'es')
        ));
        if (!activo) return;
        setSucursales(ordenadas);
        const recordado = localStorage.getItem(LS_SUCURSAL);
        const inicial = ordenadas.find((s) => String(s.id_sucursal) === String(recordado)) || ordenadas[0] || null;
        if (inicial) setIdSucursal(Number(inicial.id_sucursal));
      } catch (error) {
        console.error('Error cargando agencias:', error);
        if (activo) toast.error('No se pudieron cargar las agencias');
      } finally {
        if (activo) setLoadingSucursales(false);
      }
    };
    cargarSucursales();
    return () => { activo = false; };
  }, []);

  useEffect(() => {
    if (!idSucursal) {
      setConfig(null);
      return undefined;
    }
    let activo = true;
    const cargar = async () => {
      setLoadingConfig(true);
      try {
        const res = await api.get('/sucursal/configuracionRetenciones', {
          params: { id_sucursal: idSucursal },
        });
        if (!activo) return;
        if (!res.data?.success) {
          toast.error(res.data?.mensaje || 'No se pudo cargar la configuración de la agencia');
          setConfig(null);
          return;
        }
        const data = res.data.data || {};
        const hab = Boolean(res.data.habilitado);
        const pct = Number(data.porcentaje_retencion || 0);
        setConfig(data);
        setHabilitado(hab);
        setPorcentajeGuardado(pct);
        setPorcentaje(pct.toFixed(2));
        const estadoModos = construirEstadoModos(data);
        setResumenComision({
          modoGeneral: estadoModos.modoGeneral,
          excepciones: contarExcepcionesModos(estadoModos),
        });
        setResumenConceptos(cargarResumenConceptos(data.conceptos || []));
        localStorage.setItem(LS_SUCURSAL, String(idSucursal));
      } catch (error) {
        if (activo) {
          console.error('Error cargando configuración de retenciones:', error);
          toast.error('Error de comunicación al cargar la configuración');
          setConfig(null);
        }
      } finally {
        if (activo) setLoadingConfig(false);
      }
    };
    cargar();
    return () => { activo = false; };
  }, [idSucursal]);

  const sucursalesFiltradas = useMemo(() => {
    const texto = busquedaSucursal.trim().toLowerCase();
    if (!texto) return sucursales;
    return sucursales.filter((s) => (
      String(s.nombre_sucursal || '').toLowerCase().includes(texto)
      || String(s.suc_codigo_sucursal || '').toLowerCase().includes(texto)
      || String(s.ciudad_sucursal || '').toLowerCase().includes(texto)
    ));
  }, [sucursales, busquedaSucursal]);

  const pctNumero = parsearPorcentaje(porcentaje);
  const pctInvalido = pctNumero === null || Number.isNaN(pctNumero);
  const pctDirty = !pctInvalido && Math.abs(pctNumero - porcentajeGuardado) > 0.0001;

  const guardarPorcentaje = async (e) => {
    e?.preventDefault?.();
    if (savingPct) return;
    if (pctInvalido) {
      toast.error('El porcentaje de retención debe estar entre 0 y 100.');
      return;
    }
    if (!pctDirty || !idSucursal) return;
    setSavingPct(true);
    try {
      const res = await api.post('/sucursal/actualizarPorcentajeRetencion', {
        id_sucursal: idSucursal,
        porcentaje_retencion: pctNumero,
      });
      if (res.data?.success) {
        const nuevo = Number(res.data.porcentaje_retencion ?? pctNumero);
        setPorcentajeGuardado(nuevo);
        setPorcentaje(nuevo.toFixed(2));
        setSucursales((prev) => prev.map((s) => (
          Number(s.id_sucursal) === Number(idSucursal)
            ? { ...s, porcentaje_retencion: nuevo }
            : s
        )));
        toast.success(`% de retención de la oficina actualizado a ${nuevo.toFixed(2)}%`);
      } else {
        toast.error(res.data?.mensaje || 'No se pudo actualizar el porcentaje');
      }
    } catch (error) {
      console.error('Error actualizando porcentaje de retención:', error);
      toast.error(error?.response?.data?.mensaje || 'Error de comunicación al guardar el porcentaje');
    } finally {
      setSavingPct(false);
    }
  };

  const activarFrecuencias = async () => {
    if (activando) return;
    setActivando(true);
    try {
      const res = await api.post('/configuracion/Actualizarconfiguracion', {
        retenciones_por_frecuencia: 1,
      });
      if (res.data?.success) {
        setHabilitado(true);
        toast.success('Configuración por viaje y hora activada');
      } else {
        toast.error(res.data?.message || res.data?.error || 'No se pudo activar la configuración');
      }
    } catch (error) {
      console.error('Error activando configuración por frecuencias:', error);
      toast.error('Error de comunicación al activar la configuración');
    } finally {
      setActivando(false);
    }
  };

  const descartarPorcentaje = useCallback(() => {
    setPorcentaje(porcentajeGuardado.toFixed(2));
  }, [porcentajeGuardado]);

  const pctSucursalSeleccionada = porcentajeGuardado;

  return (
    <div className="mx-auto w-full max-w-[1600px] space-y-4">
      <div className="rounded-2xl border border-slate-200 bg-white px-4 py-4 shadow-sm sm:px-5">
        <div className="flex flex-wrap items-center justify-between gap-3">
          <div className="flex items-start gap-3">
            <div className="flex h-11 w-11 shrink-0 items-center justify-center rounded-2xl bg-indigo-100 text-indigo-600">
              <i className="fas fa-sliders-h text-lg" />
            </div>
            <div>
              <p className="text-[10px] font-black uppercase tracking-widest text-indigo-500">Configuración</p>
              <h1 className="text-lg font-black text-slate-800 sm:text-xl">Retenciones y cobros</h1>
              <p className="text-[11px] font-semibold text-slate-500">
                Sucursal, busero, viajes (rutas) y horas en una sola pantalla.
              </p>
            </div>
          </div>
          <span
            className={`inline-flex items-center gap-1.5 rounded-full border px-3 py-1.5 text-[10px] font-black ${
              habilitado
                ? 'border-emerald-200 bg-emerald-50 text-emerald-700'
                : 'border-amber-200 bg-amber-50 text-amber-700'
            }`}
          >
            <i className={`fas ${habilitado ? 'fa-circle-check' : 'fa-lock'}`} />
            {habilitado ? 'Configuración por frecuencias activa' : 'Configuración por frecuencias desactivada'}
          </span>
        </div>
      </div>

      <div className="grid gap-4 xl:grid-cols-[270px_minmax(0,1fr)]">
        <aside className="rounded-2xl border border-slate-200 bg-white p-3 shadow-sm xl:sticky xl:top-2 xl:self-start">
          <div className="mb-2 flex items-center justify-between px-1">
            <p className="text-[10px] font-black uppercase tracking-widest text-slate-400">
              Agencias / Sucursales
            </p>
            <span className="rounded-md bg-slate-100 px-1.5 py-0.5 text-[9px] font-black text-slate-500">
              {sucursales.length}
            </span>
          </div>

          <div className="relative mb-2">
            <i className="fas fa-search absolute left-2.5 top-1/2 -translate-y-1/2 text-[10px] text-slate-400" />
            <input
              type="text"
              value={busquedaSucursal}
              onChange={(e) => setBusquedaSucursal(e.target.value)}
              placeholder="Buscar agencia o ciudad..."
              className="h-9 w-full rounded-xl border border-slate-200 bg-slate-50 pl-8 pr-2 text-[11px] font-bold text-slate-700 outline-none focus:border-indigo-400 focus:ring-4 focus:ring-indigo-500/10"
            />
          </div>

          {loadingSucursales ? (
            <div className="space-y-1.5 p-1">
              {[0, 1, 2, 3, 4].map((i) => (
                <div key={i} className="h-11 animate-pulse rounded-xl bg-slate-100" />
              ))}
            </div>
          ) : sucursalesFiltradas.length === 0 ? (
            <p className="py-8 text-center text-[10px] font-bold text-slate-400">
              No hay agencias con ese criterio.
            </p>
          ) : (
            <div className="max-h-60 space-y-1 overflow-y-auto pr-1 xl:max-h-[calc(100vh-260px)]">
              {sucursalesFiltradas.map((suc) => {
                const id = Number(suc.id_sucursal);
                const activa = id === Number(idSucursal);
                return (
                  <button
                    key={id}
                    type="button"
                    onClick={() => setIdSucursal(id)}
                    className={`flex w-full items-center justify-between gap-2 rounded-xl border px-2.5 py-2 text-left transition-all ${
                      activa
                        ? 'border-indigo-300 bg-indigo-50 shadow-sm'
                        : 'border-transparent hover:border-slate-200 hover:bg-slate-50'
                    }`}
                  >
                    <div className="min-w-0">
                      <p className={`truncate text-[11px] font-black uppercase tracking-tight ${activa ? 'text-indigo-800' : 'text-slate-700'}`}>
                        {suc.nombre_sucursal || `Sucursal #${id}`}
                      </p>
                      <p className="truncate text-[9px] font-bold uppercase tracking-wider text-slate-400">
                        {suc.suc_codigo_sucursal ? `Cód. ${suc.suc_codigo_sucursal}` : ''}
                        {suc.ciudad_sucursal ? `${suc.suc_codigo_sucursal ? ' · ' : ''}${suc.ciudad_sucursal}` : ''}
                      </p>
                    </div>
                    <span
                      className={`shrink-0 rounded-md border px-1.5 py-0.5 font-mono text-[9px] font-black ${
                        activa
                          ? 'border-indigo-200 bg-white text-indigo-700'
                          : 'border-slate-200 bg-slate-50 text-slate-500'
                      }`}
                    >
                      {Number(suc.porcentaje_retencion || 0).toFixed(2)}%
                    </span>
                  </button>
                );
              })}
            </div>
          )}
        </aside>

        <section className="min-w-0 space-y-4">
          {!idSucursal && !loadingSucursales ? (
            <div className="rounded-2xl border border-dashed border-slate-200 bg-white py-16 text-center text-xs font-bold text-slate-400">
              No hay agencias registradas para configurar.
            </div>
          ) : loadingConfig ? (
            <div className="space-y-3">
              <div className="h-36 animate-pulse rounded-2xl border border-slate-200 bg-white" />
              <div className="h-11 animate-pulse rounded-2xl border border-slate-200 bg-white" />
              <div className="h-72 animate-pulse rounded-2xl border border-slate-200 bg-white" />
            </div>
          ) : config ? (
            <>
              <div className="rounded-2xl border border-slate-200 bg-white p-4 shadow-sm">
                <div className="flex flex-wrap items-start justify-between gap-3">
                  <div className="min-w-[200px]">
                    <p className="text-[10px] font-black uppercase tracking-widest text-indigo-500">
                      Sucursal seleccionada
                    </p>
                    <h2 className="text-lg font-black text-slate-800">
                      {config.nombre_sucursal || `Sucursal #${config.id_sucursal}`}
                    </h2>
                    <p className="text-[10px] font-bold uppercase tracking-wider text-slate-400">
                      {config.suc_codigo_sucursal ? `Código ${config.suc_codigo_sucursal}` : ''}
                      {config.suc_codigo_sucursal && config.ciudad_sucursal ? ' · ' : ''}
                      {config.ciudad_sucursal || ''}
                    </p>
                  </div>

                  <form
                    onSubmit={guardarPorcentaje}
                    className="flex flex-wrap items-end gap-2 rounded-xl border border-slate-200 bg-slate-50/70 p-2.5"
                  >
                    <div>
                      <label className="mb-1 block text-[9px] font-black uppercase tracking-widest text-slate-400">
                        % Retención de la oficina
                      </label>
                      <div className="relative w-28">
                        <input
                          type="number"
                          step="0.01"
                          min="0"
                          max="100"
                          value={porcentaje}
                          disabled={savingPct}
                          onChange={(e) => setPorcentaje(e.target.value)}
                          className={`h-9 w-full rounded-lg border bg-white pl-2.5 pr-7 text-right font-mono text-xs font-black outline-none focus:ring-2 focus:ring-indigo-500/10 ${
                            pctInvalido
                              ? 'border-rose-300 text-rose-700'
                              : 'border-slate-200 text-indigo-800 focus:border-indigo-400'
                          }`}
                        />
                        <span className="pointer-events-none absolute right-2.5 top-1/2 -translate-y-1/2 text-[11px] font-black text-slate-400">%</span>
                      </div>
                    </div>
                    {pctDirty && (
                      <button
                        type="button"
                        onClick={descartarPorcentaje}
                        disabled={savingPct}
                        className="h-9 rounded-lg border border-slate-200 bg-white px-3 text-[10px] font-bold text-slate-600 hover:bg-slate-100 disabled:opacity-50"
                      >
                        Descartar
                      </button>
                    )}
                    <button
                      type="submit"
                      disabled={savingPct || pctInvalido || !pctDirty}
                      className="flex h-9 items-center gap-1.5 rounded-lg bg-indigo-600 px-3.5 text-[10px] font-bold text-white shadow-sm transition-all hover:bg-indigo-700 disabled:cursor-not-allowed disabled:opacity-50"
                    >
                      {savingPct ? (
                        <><i className="fas fa-circle-notch fa-spin" /> Guardando...</>
                      ) : (
                        <><i className="fas fa-save" /> Guardar %</>
                      )}
                    </button>
                  </form>
                </div>

                <p className={`mt-2 text-[10px] font-semibold leading-snug ${pctInvalido ? 'text-rose-600' : 'text-slate-500'}`}>
                  {pctInvalido
                    ? 'Escribe un porcentaje entre 0 y 100.'
                    : 'Es el % que retiene la oficina cuando el busero no tiene porcentaje individual o cuando la ruta/hora está configurada en modo «% de la agencia».'}
                </p>

                <div className="mt-3 grid grid-cols-2 gap-2 border-t border-slate-100 pt-3 md:grid-cols-4">
                  <div className="rounded-xl border border-slate-200 bg-slate-50/60 px-3 py-2">
                    <p className="text-[9px] font-black uppercase tracking-widest text-slate-400">Modo general</p>
                    <span className={`mt-1 inline-block rounded border px-1.5 py-0.5 text-[9px] font-black ${colorModo(resumenComision.modoGeneral)}`}>
                      {etiquetaModoCorta(resumenComision.modoGeneral)}
                    </span>
                  </div>
                  <div className="rounded-xl border border-slate-200 bg-slate-50/60 px-3 py-2">
                    <p className="text-[9px] font-black uppercase tracking-widest text-slate-400">Excepciones comisión</p>
                    <p className="text-lg font-black text-indigo-700">{resumenComision.excepciones}</p>
                  </div>
                  <div className="rounded-xl border border-slate-200 bg-slate-50/60 px-3 py-2">
                    <p className="text-[9px] font-black uppercase tracking-widest text-slate-400">Cuotas que aplican</p>
                    <p className="text-lg font-black text-emerald-700">
                      {resumenConceptos.aplican}
                      <span className="text-xs font-black text-slate-400"> / {resumenConceptos.total}</span>
                    </p>
                  </div>
                  <div className="rounded-xl border border-slate-200 bg-slate-50/60 px-3 py-2">
                    <p className="text-[9px] font-black uppercase tracking-widest text-slate-400">Cuotas por horas específicas</p>
                    <p className="text-lg font-black text-amber-700">{resumenConceptos.conExcepciones}</p>
                  </div>
                </div>
              </div>

              {!habilitado && (
                <div className="flex flex-wrap items-center justify-between gap-3 rounded-2xl border border-amber-200 bg-amber-50 px-4 py-3">
                  <div className="flex min-w-[240px] flex-1 items-start gap-2 text-[11px] font-semibold leading-snug text-amber-900">
                    <i className="fas fa-lock mt-0.5" />
                    <p>
                      La configuración por viaje y hora está <b>desactivada</b>. Puedes editar el % de la
                      oficina, si cada cuota aplica aquí y el % de los buseros; para editar modos y cuotas por
                      ruta/hora actívala.
                    </p>
                  </div>
                  <button
                    type="button"
                    onClick={activarFrecuencias}
                    disabled={activando}
                    className="flex h-9 shrink-0 items-center gap-2 rounded-lg bg-amber-600 px-3.5 text-[10px] font-black uppercase tracking-wider text-white shadow-sm transition-all hover:bg-amber-700 disabled:opacity-60"
                  >
                    {activando ? (
                      <><i className="fas fa-circle-notch fa-spin" /> Activando...</>
                    ) : (
                      <><i className="fas fa-toggle-on" /> Activar configuración por frecuencias</>
                    )}
                  </button>
                </div>
              )}

              <div className="flex flex-wrap gap-1 rounded-2xl border border-slate-200 bg-white p-1.5 shadow-sm">
                {TABS.map((item) => {
                  const activo = tab === item.id;
                  const badge = item.id === 'comision'
                    ? (resumenComision.excepciones > 0 ? `${resumenComision.excepciones} exc.` : null)
                    : item.id === 'cuotas'
                      ? `${resumenConceptos.aplican}/${resumenConceptos.total}`
                      : null;
                  return (
                    <button
                      key={item.id}
                      type="button"
                      onClick={() => setTab(item.id)}
                      className={`flex min-w-fit flex-1 items-center justify-center gap-2 rounded-xl px-3 py-2.5 text-[11px] font-bold transition-all ${
                        activo
                          ? 'bg-indigo-600 text-white shadow-sm'
                          : 'text-slate-600 hover:bg-slate-50 hover:text-slate-900'
                      }`}
                    >
                      <i className={`${item.icon} text-[11px]`} />
                      <span className="hidden sm:inline">{item.label}</span>
                      <span className="sm:hidden">{item.short}</span>
                      {badge && (
                        <span
                          className={`rounded-md px-1.5 py-0.5 text-[9px] font-black ${
                            activo ? 'bg-white/20 text-white' : 'bg-slate-100 text-slate-500'
                          }`}
                        >
                          {badge}
                        </span>
                      )}
                    </button>
                  );
                })}
              </div>

              <div className={tab === 'comision' ? '' : 'hidden'}>
                <ComisionFrecuenciaPanel
                  key={config.id_sucursal}
                  config={config}
                  idSucursal={config.id_sucursal}
                  habilitado={habilitado}
                  onResumen={setResumenComision}
                />
              </div>
              <div className={tab === 'cuotas' ? '' : 'hidden'}>
                <ConceptosFrecuenciaPanel
                  key={config.id_sucursal}
                  config={config}
                  idSucursal={config.id_sucursal}
                  habilitado={habilitado}
                  onResumen={setResumenConceptos}
                />
              </div>
              <div className={tab === 'buseros' ? '' : 'hidden'}>
                <BuserosRetencionPanel
                  key={config.id_sucursal}
                  idSucursal={config.id_sucursal}
                  porcentajeSucursal={pctSucursalSeleccionada}
                />
              </div>
            </>
          ) : (
            <div className="rounded-2xl border border-dashed border-slate-200 bg-white py-16 text-center text-xs font-bold text-slate-400">
              Selecciona una agencia para configurar sus retenciones.
            </div>
          )}
        </section>
      </div>
    </div>
  );
};

export default ConfiguracionRetencionesPage;
