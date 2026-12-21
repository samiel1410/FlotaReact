import React, { useMemo, useState } from 'react';
import { api } from '../../../config/axios';
import toast from 'react-hot-toast';
import {
  claveFrecuencia,
  claveRuta,
  alternarHoraRuta,
  alternarRutaCompleta,
  rutaEstaCompleta,
  todasLasFrecuenciasDeRutas,
  construirItemConcepto,
  parsearMonto,
  dinero,
} from '../../../utils/retencionesConfigUtils';

const chipBase = 'inline-flex items-center gap-1.5 rounded-lg border px-2 py-1 text-[10px] font-bold transition-all';
const chipActivo = 'border-indigo-300 bg-indigo-50 text-indigo-700';
const chipInactivo = 'border-slate-200 bg-white text-slate-500';

const seleccionDeConcepto = (concepto) => new Set(
  (concepto?.frecuencias || []).map((f) => claveFrecuencia(f.id_ruta, f.hora))
);

const montosDeConcepto = (concepto) => {
  const mapa = new Map();
  for (const f of concepto?.frecuencias || []) {
    if (f.monto === null || f.monto === undefined) continue;
    mapa.set(claveFrecuencia(f.id_ruta, f.hora), Number(f.monto).toFixed(2));
  }
  return mapa;
};

export const ConceptoFrecuenciaCard = ({
  concepto,
  rutas = [],
  idSucursal,
  habilitado,
  onGuardado,
}) => {
  const [aplica, setAplica] = useState(Boolean(concepto.aplica_sucursal));
  const [montoBase, setMontoBase] = useState(
    concepto.permite_monto_base ? Number(concepto.monto || 0).toFixed(2) : ''
  );
  const [modo, setModo] = useState(concepto.todas ? 'TODAS' : 'ESPECIFICA');
  const [seleccion, setSeleccion] = useState(() => seleccionDeConcepto(concepto));
  const [montos, setMontos] = useState(() => montosDeConcepto(concepto));
  const [abierto, setAbierto] = useState(false);
  const [rutasAbiertas, setRutasAbiertas] = useState(() => new Set());
  const [saving, setSaving] = useState(false);

  const itemInicial = useMemo(() => {
    const resultado = construirItemConcepto({
      origen: concepto.origen,
      idTipoCobros: concepto.id_tipo_cobros,
      idTipoDeuda: concepto.id_tipo_deuda,
      modo: concepto.todas ? 'TODAS' : 'ESPECIFICA',
      seleccion: seleccionDeConcepto(concepto),
      montos: montosDeConcepto(concepto),
    });
    return resultado.ok ? resultado.item : null;
  }, [concepto]);

  const itemActualResultado = useMemo(() => construirItemConcepto({
    origen: concepto.origen,
    idTipoCobros: concepto.id_tipo_cobros,
    idTipoDeuda: concepto.id_tipo_deuda,
    modo,
    seleccion,
    montos,
  }), [concepto.origen, concepto.id_tipo_cobros, concepto.id_tipo_deuda, modo, seleccion, montos]);

  const itemActual = itemActualResultado.ok ? itemActualResultado.item : null;
  const frecuenciasDirty = JSON.stringify(itemActual) !== JSON.stringify(itemInicial);

  const baseInicial = Number(concepto.monto || 0);
  const baseActual = concepto.permite_monto_base ? parsearMonto(montoBase) : baseInicial;
  const baseInvalida = Boolean(concepto.permite_monto_base)
    && (baseActual === null || Number.isNaN(baseActual));
  const baseDirty = Boolean(concepto.permite_monto_base)
    && !baseInvalida
    && Math.abs(baseActual - baseInicial) > 0.0001;

  const aplicaCambia = aplica !== Boolean(concepto.aplica_sucursal);
  const dirty = aplicaCambia || baseDirty || baseInvalida || frecuenciasDirty;

  const bloqueado = !concepto.activo_global || Boolean(concepto.bloqueado_legacy);
  const editableFrecuencias = habilitado && aplica && !bloqueado;
  const puedeCambiarAplica = !bloqueado && !saving;

  const necesitaConcepto = aplicaCambia || baseDirty;
  const necesitaFrecuencias = frecuenciasDirty && habilitado;
  const puedeGuardar = !saving
    && dirty
    && !bloqueado
    && !baseInvalida
    && (necesitaConcepto || (necesitaFrecuencias && itemActualResultado.ok));

  const totalFrecuencias = concepto.frecuencias?.length || 0;
  const cantidadFrecuencias = concepto.todas ? 0 : totalFrecuencias;

  const cambiarModo = (nuevoModo) => {
    if (!editableFrecuencias || nuevoModo === modo) return;
    if (nuevoModo === 'ESPECIFICA' && seleccion.size === 0) {
      setSeleccion(new Set(todasLasFrecuenciasDeRutas(rutas)));
    }
    setModo(nuevoModo);
  };

  const alternarRutaAbierta = (idRuta) => {
    setRutasAbiertas((prev) => {
      const siguiente = new Set(prev);
      if (siguiente.has(idRuta)) siguiente.delete(idRuta);
      else siguiente.add(idRuta);
      return siguiente;
    });
  };

  const expandirRutas = () => {
    setRutasAbiertas(new Set(rutas.map((r) => Number(r.id_ruta))));
  };

  const contraerRutas = () => setRutasAbiertas(new Set());

  const cambiarMontoHora = (clave, valor) => {
    setMontos((prev) => {
      const siguiente = new Map(prev);
      if (String(valor).trim() === '') siguiente.delete(clave);
      else siguiente.set(clave, valor);
      return siguiente;
    });
  };

  const descartar = () => {
    setAplica(Boolean(concepto.aplica_sucursal));
    setMontoBase(concepto.permite_monto_base ? Number(concepto.monto || 0).toFixed(2) : '');
    setModo(concepto.todas ? 'TODAS' : 'ESPECIFICA');
    setSeleccion(seleccionDeConcepto(concepto));
    setMontos(montosDeConcepto(concepto));
  };

  const guardar = async () => {
    if (saving) return;
    if (baseInvalida) {
      toast.error('El valor base debe ser un número mayor o igual a 0.');
      return;
    }
    if (frecuenciasDirty && habilitado && !itemActualResultado.ok) {
      toast.error(itemActualResultado.error);
      return;
    }
    if (!puedeGuardar) return;

    setSaving(true);
    const cambios = {};
    try {
      if (necesitaConcepto) {
        const payload = {
          id_sucursal: idSucursal,
          origen: concepto.origen,
        };
        if (concepto.origen === 'COBRO') payload.id_tipo_cobros = concepto.id_tipo_cobros;
        else payload.id_tipo_deuda = concepto.id_tipo_deuda;
        if (aplicaCambia) payload.aplica = aplica;
        if (baseDirty) payload.monto = baseActual;

        const res = await api.post('/sucursal/guardarConceptoSucursal', payload);
        if (!res.data?.success) {
          toast.error(res.data?.mensaje || 'No se pudo guardar el concepto');
          return;
        }
        if (aplicaCambia) cambios.aplica_sucursal = aplica;
        if (baseDirty) cambios.monto = baseActual;
      }

      if (necesitaFrecuencias) {
        const res = await api.post('/sucursal/conceptosFrecuencia', {
          id_sucursal: idSucursal,
          items: [itemActual],
        });
        if (!res.data?.success) {
          toast.error(res.data?.mensaje || 'No se pudieron guardar las frecuencias');
          if (Object.keys(cambios).length > 0) onGuardado?.(concepto.key, cambios);
          return;
        }
        cambios.todas = Boolean(itemActual.todas);
        cambios.frecuencias = itemActual.todas
          ? []
          : itemActual.frecuencias.map((f) => ({ ...f }));
        if (itemActual.todas) {
          setSeleccion(new Set());
          setMontos(new Map());
        }
      }

      if (Object.keys(cambios).length === 0) return;
      toast.success(`«${concepto.nombre}» actualizado`);
      onGuardado?.(concepto.key, cambios);
    } catch (error) {
      console.error('Error guardando concepto:', error);
      toast.error(error?.response?.data?.mensaje || 'Error de comunicación al guardar');
    } finally {
      setSaving(false);
    }
  };

  const permiteMontoPorHora = Number(concepto.monto) > 0
    || (concepto.permite_monto_base && Number(baseActual) > 0);

  return (
    <div
      className={`overflow-hidden rounded-xl border bg-white transition-all ${
        aplica ? 'border-slate-200' : 'border-slate-100 bg-slate-50/70'
      }`}
    >
      <div className="flex flex-wrap items-start gap-2.5 px-3 py-2.5">
        <button
          type="button"
          onClick={() => setAbierto((v) => !v)}
          className="mt-0.5 flex h-7 w-7 shrink-0 items-center justify-center rounded-lg border border-slate-200 bg-white text-slate-500 hover:bg-slate-50"
          title={abierto ? 'Ocultar configuración' : 'Configurar rutas, horas y monto'}
        >
          <i className={`fas fa-chevron-${abierto ? 'down' : 'right'} text-[10px]`} />
        </button>

        <div className="min-w-[200px] flex-1">
          <div className="flex flex-wrap items-center gap-1.5">
            <p className={`text-xs font-black uppercase tracking-tight ${aplica ? 'text-slate-800' : 'text-slate-500'}`}>
              {concepto.nombre}
            </p>
            <span
              className={`rounded border px-1.5 py-0.5 text-[8px] font-black ${
                concepto.origen === 'COBRO'
                  ? 'border-indigo-200 bg-indigo-50 text-indigo-700'
                  : 'border-purple-200 bg-purple-50 text-purple-700'
              }`}
            >
              {concepto.origen === 'COBRO' ? 'COBRO' : 'CONCEPTO'}
            </span>
            {concepto.es_cuota_fija && (
              <span className="rounded border border-emerald-200 bg-emerald-50 px-1.5 py-0.5 text-[8px] font-black text-emerald-700">
                CUOTA FIJA
              </span>
            )}
            {concepto.es_multa && (
              <span className="rounded border border-rose-200 bg-rose-50 px-1.5 py-0.5 text-[8px] font-black text-rose-700">
                MULTA
              </span>
            )}
            {concepto.tope === 'TOTAL' && (
              <span className="rounded border border-amber-200 bg-amber-50 px-1.5 py-0.5 text-[8px] font-black text-amber-700">
                100% VENTA
              </span>
            )}
            {concepto.bloqueado_legacy && (
              <span
                className="rounded border border-slate-200 bg-slate-100 px-1.5 py-0.5 text-[8px] font-black text-slate-600"
                title="El catálogo histórico limita este concepto a una sola oficina."
              >
                OFICINA FIJA
              </span>
            )}
            {!concepto.activo_global && (
              <span className="rounded border border-slate-200 bg-slate-100 px-1.5 py-0.5 text-[8px] font-black text-slate-500">
                DESACTIVADO
              </span>
            )}
          </div>
          <p className="mt-1 text-[9px] font-bold uppercase tracking-wider text-slate-400">
            Monto base {dinero(concepto.monto)}
            <span className="mx-1.5">·</span>
            {concepto.todas
              ? 'Todas las frecuencias'
              : `${cantidadFrecuencias} frecuencia(s) específica(s)`}
            {concepto.permite_monto_base && !concepto.aplica_sucursal ? ' · No aplica aquí' : ''}
          </p>
        </div>

        <label
          className={`flex cursor-pointer select-none items-center gap-2 rounded-lg border px-2.5 py-1.5 text-[10px] font-black transition-all ${
            aplica
              ? 'border-emerald-200 bg-emerald-50 text-emerald-700'
              : 'border-slate-200 bg-white text-slate-500'
          } ${!puedeCambiarAplica ? 'cursor-not-allowed opacity-60' : ''}`}
          title={concepto.bloqueado_legacy
            ? 'Este concepto tiene una oficina fija configurada en el catálogo histórico.'
            : (!concepto.activo_global
              ? 'Concepto desactivado en la configuración de retenciones.'
              : 'Si está marcado, esta oficina cobra el concepto (en las frecuencias configuradas).')}
        >
          <input
            type="checkbox"
            checked={aplica}
            disabled={!puedeCambiarAplica}
            onChange={(e) => setAplica(e.target.checked)}
            className="h-3.5 w-3.5 accent-emerald-600"
          />
          {aplica ? 'Aplica en esta oficina' : 'No aplica aquí'}
        </label>
      </div>

      {abierto && (
        <div className="space-y-3 border-t border-slate-100 bg-slate-50/60 px-3 py-3">
          {bloqueado && (
            <div className="rounded-lg border border-amber-200 bg-amber-50 px-3 py-2 text-[10px] font-bold text-amber-800">
              {concepto.bloqueado_legacy
                ? 'La oficina que cobra este concepto está fijada en el catálogo histórico del sistema.'
                : 'Este concepto está desactivado en la configuración de retenciones; no se cobra en ningún despacho.'}
            </div>
          )}

          <div className="flex flex-wrap items-end gap-3 rounded-lg border border-slate-200 bg-white px-3 py-2.5">
            <div>
              <label className="mb-1 block text-[9px] font-black uppercase tracking-widest text-slate-400">
                {concepto.origen === 'COBRO' ? 'Valor base del cobro' : 'Monto base del concepto'}
              </label>
              {concepto.permite_monto_base ? (
                <div className="relative w-32">
                  <span className="pointer-events-none absolute left-2.5 top-1/2 -translate-y-1/2 text-[11px] font-black text-slate-400">$</span>
                  <input
                    type="number"
                    step="0.01"
                    min="0"
                    value={montoBase}
                    disabled={saving}
                    onChange={(e) => setMontoBase(e.target.value)}
                    className={`h-8 w-full rounded-lg border bg-white pl-6 pr-2 text-right text-[11px] font-mono font-black outline-none focus:border-indigo-400 focus:ring-2 focus:ring-indigo-500/10 ${
                      baseInvalida ? 'border-rose-300 text-rose-700' : 'border-slate-200 text-slate-800'
                    }`}
                  />
                </div>
              ) : (
                <p className="text-sm font-black text-slate-800">{dinero(concepto.monto)}</p>
              )}
              {baseInvalida && (
                <p className="mt-1 text-[9px] font-bold text-rose-600">Escribe un valor mayor o igual a 0.</p>
              )}
            </div>
            <p className="min-w-[220px] flex-1 text-[10px] font-semibold leading-snug text-slate-500">
              {concepto.origen === 'COBRO'
                ? 'El valor base pertenece al catálogo «Tipo Cobros» y aplica a todas las oficinas. El monto por hora configurado abajo tiene prioridad en esa frecuencia.'
                : 'El monto base viene del catálogo de conceptos de deuda. Puedes definir un monto distinto por hora abajo.'}
            </p>
          </div>

          <div className="space-y-2 rounded-lg border border-slate-200 bg-white px-3 py-3">
            <div className="flex flex-wrap items-center justify-between gap-2">
              <div>
                <p className="text-[10px] font-black uppercase tracking-widest text-slate-500">
                  ¿En qué rutas y horas se cobra en esta oficina?
                </p>
                <p className="mt-0.5 text-[10px] font-semibold text-slate-400">
                  «Todas las frecuencias» es el comportamiento por defecto. Elige rutas y horas para marcar excepciones.
                </p>
              </div>
              <div className="flex items-center rounded-lg border border-slate-200 bg-slate-50 p-1">
                <button
                  type="button"
                  disabled={!editableFrecuencias}
                  onClick={() => cambiarModo('TODAS')}
                  className={`rounded-md px-2.5 py-1 text-[10px] font-black transition-all disabled:cursor-not-allowed disabled:opacity-50 ${
                    modo === 'TODAS' ? 'bg-indigo-600 text-white shadow-sm' : 'text-slate-600 hover:text-slate-900'
                  }`}
                >
                  Todas las frecuencias
                </button>
                <button
                  type="button"
                  disabled={!editableFrecuencias}
                  onClick={() => cambiarModo('ESPECIFICA')}
                  className={`rounded-md px-2.5 py-1 text-[10px] font-black transition-all disabled:cursor-not-allowed disabled:opacity-50 ${
                    modo === 'ESPECIFICA' ? 'bg-indigo-600 text-white shadow-sm' : 'text-slate-600 hover:text-slate-900'
                  }`}
                >
                  Rutas y horas específicas
                </button>
              </div>
            </div>

            {!aplica && (
              <div className="rounded-lg border border-slate-200 bg-slate-50 px-3 py-2 text-[10px] font-bold text-slate-500">
                <i className="fas fa-info-circle mr-1.5" />
                Marca «Aplica en esta oficina» para configurar en qué frecuencias se cobra.
              </div>
            )}

            {!habilitado && (
              <div className="rounded-lg border border-amber-200 bg-amber-50 px-3 py-2 text-[10px] font-bold text-amber-800">
                <i className="fas fa-lock mr-1.5" />
                La configuración por frecuencias está desactivada. Actívala arriba para editar rutas y horas.
              </div>
            )}

            {modo === 'TODAS' ? (
              <div className="rounded-lg border border-emerald-200 bg-emerald-50/70 px-3 py-2 text-[10px] font-bold text-emerald-800">
                Se cobra en <b>todas las rutas y horarios</b> de esta oficina (si está marcado que aplica aquí).
              </div>
            ) : (
              <>
                {!itemActualResultado.ok && (
                  <div className="rounded-lg border border-amber-200 bg-amber-50 px-3 py-2 text-[10px] font-bold text-amber-800">
                    <i className="fas fa-exclamation-triangle mr-1.5" />
                    {itemActualResultado.error}
                  </div>
                )}
                <div className="flex flex-wrap items-center justify-between gap-2">
                  <p className="text-[10px] font-semibold text-slate-500">
                    Marca las horas donde <b>sí</b> se cobra. Si desmarcas una hora de una ruta completa se conservan las demás (ej. todas menos 20:00).
                  </p>
                  <div className="flex flex-wrap items-center gap-1.5">
                    <button
                      type="button"
                      disabled={!editableFrecuencias}
                      onClick={() => setSeleccion(new Set(todasLasFrecuenciasDeRutas(rutas)))}
                      className="h-7 rounded-lg border border-slate-200 bg-white px-2 text-[9px] font-bold text-slate-600 hover:bg-slate-100 disabled:opacity-40"
                    >
                      Marcar todo
                    </button>
                    <button
                      type="button"
                      disabled={!editableFrecuencias}
                      onClick={() => setSeleccion(new Set())}
                      className="h-7 rounded-lg border border-rose-200 bg-white px-2 text-[9px] font-bold text-rose-600 hover:bg-rose-50 disabled:opacity-40"
                    >
                      Limpiar
                    </button>
                    <button
                      type="button"
                      onClick={expandirRutas}
                      className="h-7 rounded-lg border border-slate-200 bg-white px-2 text-[9px] font-bold text-slate-600 hover:bg-slate-100"
                    >
                      Expandir
                    </button>
                    <button
                      type="button"
                      onClick={contraerRutas}
                      className="h-7 rounded-lg border border-slate-200 bg-white px-2 text-[9px] font-bold text-slate-600 hover:bg-slate-100"
                    >
                      Contraer
                    </button>
                  </div>
                </div>

                <div className="max-h-[420px] space-y-1.5 overflow-y-auto pr-1">
                  {(rutas || []).map((ruta) => {
                    const idRuta = Number(ruta.id_ruta);
                    const frecuencias = ruta.frecuencias || [];
                    const abiertaRuta = rutasAbiertas.has(idRuta);
                    const completa = rutaEstaCompleta(seleccion, idRuta);
                    const porClaveRuta = seleccion.has(claveRuta(idRuta));
                    const seleccionadasRuta = frecuencias.filter((f) => (
                      completa || seleccion.has(claveFrecuencia(idRuta, f.hora))
                    )).length;

                    return (
                      <div key={idRuta} className="overflow-hidden rounded-lg border border-slate-200 bg-white">
                        <div className="flex flex-wrap items-center gap-2 px-2.5 py-1.5">
                          <input
                            type="checkbox"
                            checked={completa}
                            disabled={!editableFrecuencias}
                            onChange={() => setSeleccion((prev) => alternarRutaCompleta(prev, idRuta, frecuencias))}
                            className="h-3.5 w-3.5 accent-indigo-600"
                            title="Toda la ruta"
                          />
                          <button
                            type="button"
                            onClick={() => alternarRutaAbierta(idRuta)}
                            className="flex min-w-0 flex-1 items-center gap-1.5 text-left"
                          >
                            <i className={`fas fa-chevron-${abiertaRuta ? 'down' : 'right'} text-[9px] text-slate-400`} />
                            <span className="truncate text-[11px] font-black uppercase tracking-tight text-slate-700">
                              {ruta.nombre_ruta || `Ruta #${idRuta}`}
                            </span>
                            {ruta.codigo_ruta && (
                              <span className="rounded bg-slate-100 px-1 py-0.5 text-[8px] font-bold text-slate-400">
                                {ruta.codigo_ruta}
                              </span>
                            )}
                          </button>
                          <span className="text-[9px] font-bold text-slate-400">
                            {completa
                              ? 'Toda la ruta'
                              : frecuencias.length === 0
                                ? 'Sin horarios'
                                : `${seleccionadasRuta}/${frecuencias.length} hora(s)`}
                          </span>
                        </div>

                        {abiertaRuta && (
                          <div className="border-t border-slate-100 bg-slate-50/50 px-2.5 py-2">
                            {frecuencias.length === 0 ? (
                              <p className="text-[9px] font-semibold text-slate-400">
                                Esta ruta no tiene horarios definidos. Marca el check de la ruta para cobrar en toda la ruta.
                              </p>
                            ) : (
                              <div className="flex flex-wrap gap-1.5">
                                {frecuencias.map((f) => {
                                  const clave = claveFrecuencia(idRuta, f.hora);
                                  const marcada = completa || seleccion.has(clave);
                                  const montoValor = montos.get(clave) ?? '';
                                  const mostrarMonto = marcada && !completa && !porClaveRuta && permiteMontoPorHora;

                                  return (
                                    <div
                                      key={f.hora}
                                      className={`${chipBase} ${marcada ? chipActivo : chipInactivo} ${!editableFrecuencias ? 'opacity-60' : ''}`}
                                    >
                                      <label
                                        className={`flex items-center gap-1 ${editableFrecuencias ? 'cursor-pointer' : 'cursor-not-allowed'}`}
                                        title={f.dias?.join(', ') || ''}
                                      >
                                        <input
                                          type="checkbox"
                                          checked={marcada}
                                          disabled={!editableFrecuencias}
                                          onChange={() => setSeleccion((prev) => alternarHoraRuta(prev, idRuta, f.hora, frecuencias))}
                                          className="h-3 w-3 accent-indigo-600"
                                        />
                                        <span className="font-mono font-black">{f.hora}</span>
                                        <span className={`text-[8px] uppercase ${f.activo ? 'text-emerald-600' : 'text-slate-400'}`}>
                                          {f.activo ? 'activa' : 'inactiva'}
                                        </span>
                                      </label>

                                      {mostrarMonto && (
                                        <span className="relative">
                                          <span className="pointer-events-none absolute left-1 top-1/2 -translate-y-1/2 text-[8px] font-black text-slate-400">$</span>
                                          <input
                                            type="number"
                                            step="0.01"
                                            min="0"
                                            value={montoValor}
                                            disabled={!editableFrecuencias}
                                            onChange={(e) => cambiarMontoHora(clave, e.target.value)}
                                            placeholder={Number(concepto.monto || 0).toFixed(2)}
                                            title="Monto que se cobra en esta frecuencia (vacío = monto base)"
                                            className="h-6 w-16 rounded border border-indigo-200 bg-white pl-3.5 pr-1 text-right font-mono text-[10px] font-black text-indigo-800 outline-none focus:border-indigo-400"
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
              </>
            )}
          </div>

          <div className="flex flex-wrap items-center justify-between gap-3 border-t border-slate-200 pt-2.5">
            <p className="max-w-lg text-[10px] font-semibold text-slate-400">
              {modo === 'TODAS'
                ? 'Se cobra en todas las frecuencias de la oficina.'
                : `${seleccion.size} frecuencia(s) marcada(s).`}
              {permiteMontoPorHora ? ' El monto escrito por hora reemplaza al monto base solo en esa hora.' : ''}
            </p>
            <div className="flex items-center gap-2">
              <button
                type="button"
                onClick={descartar}
                disabled={!dirty || saving}
                className="h-8 rounded-lg border border-slate-200 bg-white px-3 text-[10px] font-bold text-slate-600 hover:bg-slate-50 disabled:cursor-not-allowed disabled:opacity-50"
              >
                Descartar
              </button>
              <button
                type="button"
                onClick={guardar}
                disabled={!puedeGuardar}
                title={!habilitado && frecuenciasDirty && !necesitaConcepto
                  ? 'Activa la configuración por frecuencias para guardar los cambios de horas.'
                  : undefined}
                className="flex h-8 items-center gap-2 rounded-lg bg-indigo-600 px-3 text-[10px] font-bold text-white shadow-sm transition-all hover:bg-indigo-700 disabled:cursor-not-allowed disabled:opacity-50"
              >
                {saving ? (
                  <><i className="fas fa-circle-notch fa-spin" /> Guardando...</>
                ) : (
                  <><i className="fas fa-save" /> Guardar concepto</>
                )}
              </button>
            </div>
          </div>
        </div>
      )}
    </div>
  );
};

export default ConceptoFrecuenciaCard;
