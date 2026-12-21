import React, { useMemo, useState } from 'react';
import Modal from '../../../components/common/Modal';
import { api } from '../../../config/axios';
import toast from 'react-hot-toast';
import {
  claveFrecuencia,
  claveRuta,
  alternarHoraRuta,
  alternarRutaCompleta,
  rutaEstaCompleta,
  construirItemConcepto,
  parsearMonto,
  dinero,
} from '../../../utils/retencionesConfigUtils';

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

const tarjetaOpcion = (activa) => `w-full rounded-xl border p-3 text-left transition-all ${
  activa
    ? 'border-indigo-500 bg-indigo-50/70 ring-2 ring-indigo-500/10'
    : 'border-slate-200 bg-white hover:border-slate-300 hover:bg-slate-50'
}`;

export const ConceptoEditorModal = ({
  concepto,
  rutas = [],
  idSucursal,
  onClose,
  onGuardado,
}) => {
  const [montoBase, setMontoBase] = useState(
    concepto.permite_monto_base ? Number(concepto.monto || 0).toFixed(2) : ''
  );
  const [modo, setModo] = useState(concepto.todas ? 'TODAS' : 'ESPECIFICA');
  const [seleccion, setSeleccion] = useState(() => seleccionDeConcepto(concepto));
  const [montos, setMontos] = useState(() => montosDeConcepto(concepto));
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

  const dirty = baseDirty || frecuenciasDirty;
  const puedeGuardar = !saving
    && dirty
    && !baseInvalida
    && (!frecuenciasDirty || itemActualResultado.ok);

  const permiteMontoPorHora = Number(concepto.monto) > 0
    || (concepto.permite_monto_base && Number(baseActual) > 0);

  const marcarTodasLasRutas = () => {
    setSeleccion(new Set((rutas || [])
      .map((r) => Number(r.id_ruta))
      .filter(Boolean)
      .map((idRuta) => claveRuta(idRuta))));
  };

  const cambiarModo = (nuevoModo) => {
    if (saving || nuevoModo === modo) return;
    if (nuevoModo === 'ESPECIFICA' && seleccion.size === 0) {
      marcarTodasLasRutas();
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

  const cambiarMontoHora = (clave, valor) => {
    setMontos((prev) => {
      const siguiente = new Map(prev);
      if (String(valor).trim() === '') siguiente.delete(clave);
      else siguiente.set(clave, valor);
      return siguiente;
    });
  };

  const guardar = async () => {
    if (!puedeGuardar || saving) return;
    if (baseInvalida) {
      toast.error('El monto base debe ser un número mayor o igual a 0.');
      return;
    }
    if (frecuenciasDirty && !itemActualResultado.ok) {
      toast.error(itemActualResultado.error);
      return;
    }

    setSaving(true);
    const cambios = {};
    try {
      if (baseDirty) {
        const res = await api.post('/sucursal/guardarConceptoSucursal', {
          id_sucursal: idSucursal,
          origen: concepto.origen,
          id_tipo_cobros: concepto.id_tipo_cobros,
          id_tipo_deuda: concepto.id_tipo_deuda,
          monto: baseActual,
        });
        if (!res.data?.success) {
          toast.error(res.data?.mensaje || 'No se pudo guardar el monto base');
          return;
        }
        cambios.monto = baseActual;
      }

      if (frecuenciasDirty) {
        const res = await api.post('/sucursal/conceptosFrecuencia', {
          id_sucursal: idSucursal,
          items: [itemActual],
        });
        if (!res.data?.success) {
          toast.error(res.data?.mensaje || 'No se pudieron guardar las rutas y horas');
          if (Object.keys(cambios).length > 0) {
            onGuardado?.(cambios);
            onClose?.();
          }
          return;
        }
        cambios.todas = Boolean(itemActual.todas);
        cambios.frecuencias = itemActual.todas
          ? []
          : itemActual.frecuencias.map((f) => ({ ...f }));
      }

      toast.success(`«${concepto.nombre}» actualizado`);
      onGuardado?.(cambios);
      onClose?.();
    } catch (error) {
      console.error('Error guardando concepto:', error);
      toast.error(error?.response?.data?.mensaje || 'Error de comunicación al guardar');
    } finally {
      setSaving(false);
    }
  };

  return (
    <Modal
      isOpen
      onClose={saving ? () => {} : onClose}
      title={`Cambiar «${concepto.nombre}»`}
      width="max-w-3xl"
    >
      <div className="space-y-5">
        {!concepto.aplica_sucursal && (
          <div className="rounded-xl border border-amber-200 bg-amber-50 px-3 py-2.5 text-[11px] font-semibold text-amber-800">
            <i className="fas fa-info-circle mr-1.5" />
            Esta cuota no se cobra actualmente en la agencia. Actívala con el interruptor de la lista para que se aplique.
          </div>
        )}

        <div className="rounded-xl border border-slate-200 bg-slate-50/60 p-3.5">
          <h4 className="text-xs font-black uppercase tracking-wider text-slate-700">Monto base</h4>
          {concepto.permite_monto_base ? (
            <div className="mt-2 flex flex-wrap items-center gap-3">
              <div className="relative w-36">
                <span className="pointer-events-none absolute left-3 top-1/2 -translate-y-1/2 text-xs font-black text-slate-400">$</span>
                <input
                  type="number"
                  step="0.01"
                  min="0"
                  value={montoBase}
                  disabled={saving}
                  onChange={(e) => setMontoBase(e.target.value)}
                  className={`h-10 w-full rounded-lg border bg-white pl-7 pr-2 text-right font-mono text-xs font-black outline-none focus:ring-2 focus:ring-indigo-500/10 ${
                    baseInvalida ? 'border-rose-300 text-rose-700' : 'border-slate-200 text-slate-800 focus:border-indigo-400'
                  }`}
                />
              </div>
              <p className="min-w-[200px] flex-1 text-[11px] font-semibold leading-snug text-slate-500">
                Es el valor del catálogo Tipo Cobros y aplica a todas las agencias.
                Si defines un monto por hora abajo, ese monto tiene prioridad.
              </p>
            </div>
          ) : (
            <p className="mt-1.5 text-sm font-black text-slate-800">{dinero(concepto.monto)}</p>
          )}
          {baseInvalida && (
            <p className="mt-1 text-[10px] font-bold text-rose-600">Escribe un monto mayor o igual a 0.</p>
          )}
        </div>

        <div className="space-y-3">
          <div>
            <h4 className="text-xs font-black uppercase tracking-wider text-slate-700">¿Cuándo se cobra en esta agencia?</h4>
            <p className="mt-0.5 text-[11px] font-semibold text-slate-500">
              Elige «Siempre» o limita el cobro a algunas rutas u horas.
            </p>
          </div>

          <div className="grid gap-2 sm:grid-cols-2">
            <button
              type="button"
              disabled={saving}
              onClick={() => cambiarModo('TODAS')}
              className={tarjetaOpcion(modo === 'TODAS')}
            >
              <p className="text-xs font-black text-slate-800">Siempre</p>
              <p className="mt-0.5 text-[10px] font-semibold leading-snug text-slate-500">
                En todas las rutas y horarios de la agencia.
              </p>
            </button>
            <button
              type="button"
              disabled={saving}
              onClick={() => cambiarModo('ESPECIFICA')}
              className={tarjetaOpcion(modo === 'ESPECIFICA')}
            >
              <p className="text-xs font-black text-slate-800">Solo en algunas rutas u horas</p>
              <p className="mt-0.5 text-[10px] font-semibold leading-snug text-slate-500">
                Marca exactamente dónde se cobra esta cuota.
              </p>
            </button>
          </div>

          {modo === 'ESPECIFICA' && (
            <div className="space-y-2 rounded-xl border border-slate-200 bg-white p-3">
              {!itemActualResultado.ok && (
                <div className="rounded-lg border border-amber-200 bg-amber-50 px-3 py-2 text-[10px] font-bold text-amber-800">
                  <i className="fas fa-exclamation-triangle mr-1.5" />
                  {itemActualResultado.error}
                </div>
              )}

              <div className="flex flex-wrap items-center justify-between gap-2">
                <p className="max-w-md text-[10px] font-semibold leading-snug text-slate-500">
                  Para cobrar solo en una ruta u hora: pulsa <b>Limpiar</b> y luego marca lo que corresponda.
                  Si desmarcas una hora de una ruta completa se conservan las demás.
                </p>
                <div className="flex items-center gap-1.5">
                  <button
                    type="button"
                    disabled={saving}
                    onClick={marcarTodasLasRutas}
                    className="h-8 rounded-lg border border-slate-200 bg-white px-2.5 text-[10px] font-bold text-slate-600 hover:bg-slate-50 disabled:opacity-50"
                  >
                    Marcar todo
                  </button>
                  <button
                    type="button"
                    disabled={saving}
                    onClick={() => setSeleccion(new Set())}
                    className="h-8 rounded-lg border border-slate-200 bg-white px-2.5 text-[10px] font-bold text-slate-600 hover:bg-slate-50 disabled:opacity-50"
                  >
                    Limpiar
                  </button>
                </div>
              </div>

              <div className="max-h-72 divide-y divide-slate-100 overflow-y-auto rounded-lg border border-slate-200">
                {(rutas || []).map((ruta) => {
                  const idRuta = Number(ruta.id_ruta);
                  const frecuencias = ruta.frecuencias || [];
                  const abierta = rutasAbiertas.has(idRuta);
                  const completa = rutaEstaCompleta(seleccion, idRuta);
                  const seleccionadasRuta = frecuencias.filter((f) => (
                    completa || seleccion.has(claveFrecuencia(idRuta, f.hora))
                  )).length;

                  return (
                    <div key={idRuta} className="bg-white">
                      <div className="flex flex-wrap items-center gap-2 px-2.5 py-2">
                        <input
                          type="checkbox"
                          checked={completa}
                          disabled={saving}
                          onChange={() => setSeleccion((prev) => alternarRutaCompleta(prev, idRuta, frecuencias))}
                          className="h-4 w-4 accent-indigo-600"
                          title="Toda la ruta"
                        />
                        <button
                          type="button"
                          onClick={() => alternarRutaAbierta(idRuta)}
                          className="flex min-w-0 flex-1 items-center gap-1.5 text-left"
                        >
                          <i className={`fas fa-chevron-${abierta ? 'down' : 'right'} w-3 text-[9px] text-slate-400`} />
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

                      {abierta && (
                        <div className="border-t border-slate-100 bg-slate-50/60 px-2.5 py-2">
                          {frecuencias.length === 0 ? (
                            <p className="text-[10px] font-semibold text-slate-400">
                              Esta ruta no tiene horarios definidos. Marca el check de la ruta para cobrar en toda la ruta.
                            </p>
                          ) : (
                            <div className="flex flex-wrap gap-1.5">
                              {frecuencias.map((f) => {
                                const clave = claveFrecuencia(idRuta, f.hora);
                                const marcada = completa || seleccion.has(clave);
                                const mostrarMonto = marcada && !completa && permiteMontoPorHora;
                                return (
                                  <div
                                    key={f.hora}
                                    className={`inline-flex items-center gap-1.5 rounded-lg border px-2 py-1 text-[10px] font-bold ${
                                      marcada
                                        ? 'border-indigo-300 bg-indigo-50 text-indigo-700'
                                        : 'border-slate-200 bg-white text-slate-500'
                                    }`}
                                  >
                                    <label
                                      className="flex cursor-pointer items-center gap-1"
                                      title={f.dias?.join(', ') || ''}
                                    >
                                      <input
                                        type="checkbox"
                                        checked={marcada}
                                        disabled={saving}
                                        onChange={() => setSeleccion((prev) => alternarHoraRuta(prev, idRuta, f.hora, frecuencias))}
                                        className="h-3 w-3 accent-indigo-600"
                                      />
                                      <span className="font-mono font-black">{f.hora}</span>
                                    </label>
                                    {mostrarMonto && (
                                      <span className="relative">
                                        <span className="pointer-events-none absolute left-1 top-1/2 -translate-y-1/2 text-[8px] font-black text-slate-400">$</span>
                                        <input
                                          type="number"
                                          step="0.01"
                                          min="0"
                                          value={montos.get(clave) ?? ''}
                                          disabled={saving}
                                          onChange={(e) => cambiarMontoHora(clave, e.target.value)}
                                          placeholder={Number(concepto.monto || 0).toFixed(2)}
                                          title="Monto especial para esta hora (vacío = monto base)"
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

              <p className="text-[10px] font-semibold text-slate-400">
                {permiteMontoPorHora
                  ? 'El monto que escribas junto a una hora reemplaza al monto base solo en esa hora.'
                  : 'Si necesitas otro monto por hora, primero define un monto base mayor a 0.'}
              </p>
            </div>
          )}
        </div>

        <div className="flex flex-wrap items-center justify-end gap-2 border-t border-slate-100 pt-4">
          <button
            type="button"
            onClick={onClose}
            disabled={saving}
            className="h-10 rounded-lg border border-slate-200 bg-white px-4 text-xs font-bold text-slate-600 hover:bg-slate-50 disabled:opacity-50"
          >
            Cancelar
          </button>
          <button
            type="button"
            onClick={guardar}
            disabled={!puedeGuardar}
            className="flex h-10 items-center gap-2 rounded-lg bg-indigo-600 px-4 text-xs font-bold text-white shadow-sm transition-all hover:bg-indigo-700 disabled:cursor-not-allowed disabled:opacity-50"
          >
            {saving ? (
              <><i className="fas fa-circle-notch fa-spin" /> Guardando...</>
            ) : (
              <><i className="fas fa-save" /> Guardar cambios</>
            )}
          </button>
        </div>
      </div>
    </Modal>
  );
};

export default ConceptoEditorModal;
