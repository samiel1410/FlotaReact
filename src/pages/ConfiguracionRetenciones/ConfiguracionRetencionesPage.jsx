import React, { useEffect, useMemo, useState } from 'react';
import { api } from '../../config/axios';
import toast from 'react-hot-toast';
import { parsearPorcentaje } from '../../utils/retencionesConfigUtils';
import { CobrosCuotasPanel } from './components/CobrosCuotasPanel';
import { BuserosRetencionPanel } from './components/BuserosRetencionPanel';
import { ExcepcionesFrecuenciaPanel } from './components/ExcepcionesFrecuenciaPanel';

const LS_SUCURSAL = 'flota.retencionesConfig.sucursal';

const TABS = [
  {
    id: 'cobros',
    icon: 'fas fa-list-ul',
    title: 'Cobros y cuotas',
    descripcion: 'Qué se cobra y cuánto',
  },
  {
    id: 'buseros',
    icon: 'fas fa-user-tie',
    title: 'Buseros',
    descripcion: 'Porcentaje individual',
  },
  {
    id: 'excepciones',
    icon: 'fas fa-clock',
    title: 'Excepciones por hora',
    descripcion: 'Cambios por ruta u hora',
    tag: 'Avanzado',
  },
];

export const ConfiguracionRetencionesPage = () => {
  const [sucursales, setSucursales] = useState([]);
  const [loadingSucursales, setLoadingSucursales] = useState(true);
  const [idSucursal, setIdSucursal] = useState('');

  const [config, setConfig] = useState(null);
  const [loadingConfig, setLoadingConfig] = useState(false);
  const [habilitado, setHabilitado] = useState(false);
  const [activando, setActivando] = useState(false);

  const [tab, setTab] = useState('cobros');
  const [porcentaje, setPorcentaje] = useState('0.00');
  const [porcentajeGuardado, setPorcentajeGuardado] = useState(0);
  const [savingPct, setSavingPct] = useState(false);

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
        if (inicial) setIdSucursal(String(inicial.id_sucursal));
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
      setConfig(null);
      try {
        const res = await api.get('/sucursal/configuracionRetenciones', {
          params: { id_sucursal: idSucursal },
        });
        if (!activo) return;
        if (!res.data?.success) {
          toast.error(res.data?.mensaje || 'No se pudo cargar la configuración de la agencia');
          return;
        }
        const data = res.data.data || {};
        const pct = Number(data.porcentaje_retencion || 0);
        setConfig(data);
        setHabilitado(Boolean(res.data.habilitado));
        setPorcentajeGuardado(pct);
        setPorcentaje(pct.toFixed(2));
        localStorage.setItem(LS_SUCURSAL, String(idSucursal));
      } catch (error) {
        if (activo) {
          console.error('Error cargando configuración de retenciones:', error);
          toast.error('Error de comunicación al cargar la configuración');
        }
      } finally {
        if (activo) setLoadingConfig(false);
      }
    };
    cargar();
    return () => { activo = false; };
  }, [idSucursal]);

  const pctNumero = parsearPorcentaje(porcentaje);
  const pctInvalido = pctNumero === null || Number.isNaN(pctNumero);
  const pctDirty = !pctInvalido && Math.abs(pctNumero - porcentajeGuardado) > 0.0001;

  const guardarPorcentaje = async (e) => {
    e?.preventDefault?.();
    if (savingPct) return;
    if (pctInvalido) {
      toast.error('El porcentaje debe estar entre 0 y 100.');
      return;
    }
    if (!pctDirty || !idSucursal) return;
    setSavingPct(true);
    try {
      const res = await api.post('/sucursal/actualizarPorcentajeRetencion', {
        id_sucursal: Number(idSucursal),
        porcentaje_retencion: pctNumero,
      });
      if (res.data?.success) {
        const nuevo = Number(res.data.porcentaje_retencion ?? pctNumero);
        setPorcentajeGuardado(nuevo);
        setPorcentaje(nuevo.toFixed(2));
        setSucursales((prev) => prev.map((s) => (
          String(s.id_sucursal) === String(idSucursal)
            ? { ...s, porcentaje_retencion: nuevo }
            : s
        )));
        toast.success(`Retención de la agencia actualizada a ${nuevo.toFixed(2)}%`);
      } else {
        toast.error(res.data?.mensaje || 'No se pudo actualizar el porcentaje');
      }
    } catch (error) {
      console.error('Error actualizando porcentaje de retención:', error);
      toast.error(error?.response?.data?.mensaje || 'Error de comunicación al guardar');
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
        toast.success('Excepciones por viaje y hora activadas');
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

  const sucursalSeleccionada = useMemo(
    () => sucursales.find((s) => String(s.id_sucursal) === String(idSucursal)) || null,
    [sucursales, idSucursal]
  );

  return (
    <div className="mx-auto w-full max-w-5xl space-y-4">
      <div>
        <p className="text-[10px] font-black uppercase tracking-widest text-indigo-500">Configuración</p>
        <h1 className="text-xl font-black text-slate-800">Retenciones</h1>
        <p className="text-xs font-semibold text-slate-500">
          Elige una agencia y configura de forma sencilla qué se cobra, cuánto y quién retiene.
        </p>
      </div>

      {loadingSucursales ? (
        <div className="h-32 animate-pulse rounded-2xl border border-slate-200 bg-white" />
      ) : sucursales.length === 0 ? (
        <div className="rounded-2xl border border-dashed border-slate-200 bg-white py-14 text-center text-xs font-bold text-slate-400">
          No hay agencias registradas para configurar.
        </div>
      ) : (
        <>
          <div className="rounded-2xl border border-slate-200 bg-white shadow-sm">
            <div className="flex flex-wrap items-end gap-4 border-b border-slate-100 p-4 sm:p-5">
              <div className="min-w-[220px] flex-1">
                <label className="mb-1 block text-[10px] font-black uppercase tracking-widest text-slate-400">
                  Agencia / sucursal
                </label>
                <select
                  value={idSucursal}
                  disabled={loadingConfig}
                  onChange={(e) => {
                    setIdSucursal(e.target.value);
                    setConfig(null);
                    setLoadingConfig(true);
                  }}
                  className="h-11 w-full rounded-xl border border-slate-200 bg-white px-3 text-sm font-bold text-slate-800 outline-none focus:border-indigo-400 focus:ring-4 focus:ring-indigo-500/10 disabled:bg-slate-50"
                >
                  {sucursales.map((suc) => (
                    <option key={suc.id_sucursal} value={String(suc.id_sucursal)}>
                      {suc.nombre_sucursal} ({Number(suc.porcentaje_retencion || 0).toFixed(2)}%)
                    </option>
                  ))}
                </select>
                {sucursalSeleccionada && (
                  <p className="mt-1 text-[10px] font-bold uppercase tracking-wider text-slate-400">
                    {sucursalSeleccionada.suc_codigo_sucursal ? `Código ${sucursalSeleccionada.suc_codigo_sucursal}` : ''}
                    {sucursalSeleccionada.suc_codigo_sucursal && sucursalSeleccionada.ciudad_sucursal ? ' · ' : ''}
                    {sucursalSeleccionada.ciudad_sucursal || ''}
                  </p>
                )}
              </div>

              <form onSubmit={guardarPorcentaje} className="w-full sm:w-auto">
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
                      disabled={savingPct || loadingConfig || !config}
                      onChange={(e) => setPorcentaje(e.target.value)}
                      className={`h-11 w-full rounded-xl border bg-white pl-3 pr-7 text-right font-mono text-sm font-black outline-none focus:ring-2 focus:ring-indigo-500/10 disabled:bg-slate-50 ${
                        pctInvalido
                          ? 'border-rose-300 text-rose-700'
                          : 'border-slate-200 text-indigo-800 focus:border-indigo-400'
                      }`}
                    />
                    <span className="pointer-events-none absolute right-3 top-1/2 -translate-y-1/2 text-xs font-black text-slate-400">%</span>
                  </div>
                  {pctDirty && (
                    <button
                      type="button"
                      onClick={() => setPorcentaje(porcentajeGuardado.toFixed(2))}
                      disabled={savingPct}
                      className="h-11 rounded-xl border border-slate-200 bg-white px-3 text-[11px] font-bold text-slate-600 hover:bg-slate-50 disabled:opacity-50"
                    >
                      Cancelar
                    </button>
                  )}
                  <button
                    type="submit"
                    disabled={!config || savingPct || pctInvalido || !pctDirty}
                    className="flex h-11 items-center gap-1.5 rounded-xl bg-indigo-600 px-4 text-xs font-bold text-white shadow-sm transition-all hover:bg-indigo-700 disabled:cursor-not-allowed disabled:opacity-50"
                  >
                    {savingPct ? (
                      <><i className="fas fa-circle-notch fa-spin" /> Guardando...</>
                    ) : (
                      <><i className="fas fa-save" /> Guardar %</>
                    )}
                  </button>
                </div>
                {pctInvalido && (
                  <p className="mt-1 text-[10px] font-bold text-rose-600">Escribe un porcentaje entre 0 y 100.</p>
                )}
              </form>
            </div>

            {config && !habilitado && (
              <div className="flex flex-wrap items-center justify-between gap-2 border-b border-amber-100 bg-amber-50 px-4 py-2.5 sm:px-5">
                <p className="text-[11px] font-semibold text-amber-900">
                  <i className="fas fa-lock mr-1.5" />
                  Las <b>excepciones por viaje y hora</b> están desactivadas. Lo demás sí se puede editar.
                </p>
                <button
                  type="button"
                  onClick={activarFrecuencias}
                  disabled={activando}
                  className="h-8 rounded-lg bg-amber-600 px-3 text-[10px] font-black uppercase tracking-wider text-white shadow-sm hover:bg-amber-700 disabled:opacity-60"
                >
                  {activando ? 'Activando...' : 'Activar excepciones'}
                </button>
              </div>
            )}

            <div className="p-3 sm:p-4">
              <div className="grid grid-cols-3 gap-2">
                {TABS.map((item) => {
                  const activo = tab === item.id;
                  return (
                    <button
                      key={item.id}
                      type="button"
                      onClick={() => setTab(item.id)}
                      className={`flex h-full items-start gap-2.5 rounded-xl border px-3 py-2.5 text-left transition-all ${
                        activo
                          ? 'border-indigo-500 bg-indigo-50/70 ring-2 ring-indigo-500/10'
                          : 'border-slate-200 bg-white hover:border-slate-300 hover:bg-slate-50'
                      }`}
                    >
                      <span className={`flex h-8 w-8 shrink-0 items-center justify-center rounded-lg ${
                        activo ? 'bg-indigo-100 text-indigo-600' : 'bg-slate-100 text-slate-500'
                      }`}>
                        <i className={`${item.icon} text-xs`} />
                      </span>
                      <span className="min-w-0">
                        <span className={`block text-[11px] font-black leading-tight sm:text-xs ${
                          activo ? 'text-indigo-800' : 'text-slate-700'
                        }`}>
                          {item.title}
                        </span>
                        <span className="mt-0.5 hidden text-[10px] font-semibold leading-snug text-slate-500 md:block">
                          {item.descripcion}
                        </span>
                        {item.tag && (
                          <span className="mt-1 inline-block rounded bg-slate-100 px-1.5 py-0.5 text-[8px] font-black uppercase tracking-wider text-slate-500">
                            {item.tag}
                          </span>
                        )}
                      </span>
                    </button>
                  );
                })}
              </div>
            </div>
          </div>

          {loadingConfig || !config ? (
            <div className="space-y-3">
              <div className="h-24 animate-pulse rounded-2xl border border-slate-200 bg-white" />
              <div className="h-64 animate-pulse rounded-2xl border border-slate-200 bg-white" />
            </div>
          ) : (
            <>
              <div className={tab === 'cobros' ? '' : 'hidden'}>
                <CobrosCuotasPanel
                  key={`cobros-${config.id_sucursal}`}
                  config={config}
                  idSucursal={config.id_sucursal}
                />
              </div>
              <div className={tab === 'buseros' ? '' : 'hidden'}>
                <BuserosRetencionPanel
                  key={`buseros-${config.id_sucursal}`}
                  idSucursal={config.id_sucursal}
                  porcentajeSucursal={porcentajeGuardado}
                />
              </div>
              <div className={tab === 'excepciones' ? '' : 'hidden'}>
                <ExcepcionesFrecuenciaPanel
                  key={`excepciones-${config.id_sucursal}`}
                  config={config}
                  idSucursal={config.id_sucursal}
                  habilitado={habilitado}
                />
              </div>
            </>
          )}
        </>
      )}
    </div>
  );
};

export default ConfiguracionRetencionesPage;
