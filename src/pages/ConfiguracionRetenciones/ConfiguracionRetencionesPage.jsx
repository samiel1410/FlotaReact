import React, { useEffect, useMemo, useState } from 'react';
import { api } from '../../config/axios';
import toast from 'react-hot-toast';
import { parsearPorcentaje } from '../../utils/retencionesConfigUtils';
import { CobrosCuotasPanel } from './components/CobrosCuotasPanel';
import { BuserosRetencionPanel } from './components/BuserosRetencionPanel';
import { RutasRetencionPanel } from './components/RutasRetencionPanel';
import { SucursalPorcentajePanel } from './components/SucursalPorcentajePanel';
import { RetencionTotalPanel } from './components/RetencionTotalPanel';
import { RetencionesFrecuenciaModal } from '../Agencias/components/RetencionesFrecuenciaModal';

const LS_SUCURSAL = 'flota.retencionesConfig.sucursal';

const TABS = [
  {
    id: 'sucursales',
    icon: 'fas fa-building',
    title: 'Sucursales',
    descripcion: 'Porcentaje y tipos de cobro',
  },
  {
    id: 'buseros',
    icon: 'fas fa-user-tie',
    title: 'Buseros',
    descripcion: 'Porcentaje individual',
  },
  {
    id: 'rutas',
    icon: 'fas fa-route',
    title: 'Viajes y Rutas',
    descripcion: 'Tipos de cobro por ruta u hora',
  },
  {
    id: 'frecuencia',
    icon: 'fas fa-clock',
    title: 'Por frecuencia',
    descripcion: 'Retención por ruta y horario',
  },
  {
    id: 'total',
    icon: 'fas fa-lock',
    title: 'Retención total',
    descripcion: 'Regla permanente 100%',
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

  const [tab, setTab] = useState('sucursales');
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
        toast.success('Configuración por ruta y hora activada');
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

  const actualizarConceptos = (cambios) => {
    if (!Array.isArray(cambios) || cambios.length === 0) return;
    const mapa = new Map(cambios.map((c) => [c.key, c]));
    setConfig((prev) => {
      if (!prev) return prev;
      return {
        ...prev,
        conceptos: (prev.conceptos || []).map((c) => (
          mapa.has(c.key) ? { ...c, ...mapa.get(c.key) } : c
        )),
      };
    });
  };

  const cargandoConfig = loadingConfig || !config;

  return (
    <div className="mx-auto w-full max-w-5xl space-y-4">
      <div>
        <p className="text-[10px] font-black uppercase tracking-widest text-indigo-500">Configuración</p>
        <h1 className="text-xl font-black text-slate-800">Retenciones</h1>
        <p className="text-xs font-semibold text-slate-500">
          Elige una sucursal y configura sus tipos de cobro, buseros y viajes/rutas.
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
          <div className="rounded-2xl border border-slate-200 bg-white p-3 shadow-sm sm:p-4">
            <div className="grid grid-cols-2 sm:grid-cols-3 lg:grid-cols-5 gap-2">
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
                    </span>
                  </button>
                );
              })}
            </div>
          </div>

          {tab === 'total' && (
            <RetencionTotalPanel />
          )}

          {tab === 'frecuencia' && (
            <div className="rounded-2xl border border-slate-200 bg-white p-4 shadow-sm sm:p-5">
              <RetencionesFrecuenciaModal
                initialData={{
                  id_sucursal: idSucursal,
                  nombre_sucursal: sucursalSeleccionada?.nombre_sucursal,
                  porcentaje_retencion: porcentajeGuardado,
                }}
                onClose={() => {}}
              />
            </div>
          )}

          {tab === 'rutas' && config && !habilitado && (
            <div className="flex flex-wrap items-center justify-between gap-2 rounded-xl border border-amber-200 bg-amber-50 px-4 py-2.5">
              <p className="text-[11px] font-semibold text-amber-900">
                <i className="fas fa-lock mr-1.5" />
                La configuración de <b>tipos de cobro por ruta y hora</b> está desactivada.
              </p>
              <button
                type="button"
                onClick={activarFrecuencias}
                disabled={activando}
                className="h-8 rounded-lg bg-amber-600 px-3 text-[10px] font-black uppercase tracking-wider text-white shadow-sm hover:bg-amber-700 disabled:opacity-60"
              >
                {activando ? 'Activando...' : 'Activar por ruta y hora'}
              </button>
            </div>
          )}

          {tab === 'sucursales' && (
            <div className="space-y-4">
              <div className="rounded-xl border border-slate-200 bg-white p-4 sm:p-5">
                <label className="mb-1 block text-[10px] font-black uppercase tracking-widest text-slate-400">
                  Buscar sucursal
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

              {cargandoConfig ? (
                <div className="space-y-3">
                  <div className="h-24 animate-pulse rounded-2xl border border-slate-200 bg-white" />
                  <div className="h-64 animate-pulse rounded-2xl border border-slate-200 bg-white" />
                </div>
              ) : (
                <>
                  <SucursalPorcentajePanel
                    porcentaje={porcentaje}
                    porcentajeGuardado={porcentajeGuardado}
                    onCambiarPorcentaje={setPorcentaje}
                    onCancelar={() => setPorcentaje(porcentajeGuardado.toFixed(2))}
                    onGuardar={guardarPorcentaje}
                    dirty={pctDirty}
                    invalido={pctInvalido}
                    saving={savingPct}
                    disabled={loadingConfig || !config}
                  />
                  <CobrosCuotasPanel
                    key={`cobros-${config.id_sucursal}`}
                    config={config}
                    idSucursal={config.id_sucursal}
                    onConceptosActualizados={actualizarConceptos}
                  />
                </>
              )}
            </div>
          )}

          {tab === 'buseros' && (
            cargandoConfig ? (
              <div className="space-y-3">
                <div className="h-24 animate-pulse rounded-2xl border border-slate-200 bg-white" />
                <div className="h-64 animate-pulse rounded-2xl border border-slate-200 bg-white" />
              </div>
            ) : (
              <BuserosRetencionPanel
                key={`buseros-${config.id_sucursal}`}
                idSucursal={config.id_sucursal}
                porcentajeSucursal={porcentajeGuardado}
              />
            )
          )}

          {tab === 'rutas' && (
            cargandoConfig ? (
              <div className="space-y-3">
                <div className="h-24 animate-pulse rounded-2xl border border-slate-200 bg-white" />
                <div className="h-64 animate-pulse rounded-2xl border border-slate-200 bg-white" />
              </div>
            ) : (
              <RutasRetencionPanel
                key={`rutas-${config.id_sucursal}`}
                config={config}
                idSucursal={config.id_sucursal}
                habilitado={habilitado}
                onConceptosActualizados={actualizarConceptos}
              />
            )
          )}
        </>
      )}
    </div>
  );
};

export default ConfiguracionRetencionesPage;
