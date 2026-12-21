import React, { useMemo, useState } from 'react';
import Modal from '../../../components/common/Modal';
import { api } from '../../../config/axios';
import toast from 'react-hot-toast';
import {
  actualizarConceptoEnRuta,
  construirItemTiposCobroRuta,
  estadoConceptoEnRuta,
  mismoConjuntoClaves,
  seleccionOriginalConcepto,
} from '../../../utils/retencionesConfigUtils';

const estadoInicialConcepto = (concepto, idRuta) => {
  const estado = estadoConceptoEnRuta(concepto, idRuta);
  return {
    activo: estado.activo,
    alcance: estado.alcance,
    horas: new Set(estado.horas),
  };
};

export const RutaTiposCobroModal = ({
  ruta,
  rutas = [],
  conceptos = [],
  idSucursal,
  onClose,
  onGuardado,
}) => {
  const idRuta = Number(ruta.id_ruta);
  const frecuencias = useMemo(
    () => [...(ruta.frecuencias || [])].sort((a, b) => String(a.hora).localeCompare(String(b.hora))),
    [ruta.frecuencias]
  );
  const [estados, setEstados] = useState(() => new Map(
    conceptos.map((c) => [c.key, estadoInicialConcepto(c, idRuta)])
  ));
  const [saving, setSaving] = useState(false);

  const actualizarEstado = (key, fn) => {
    setEstados((prev) => {
      const siguiente = new Map(prev);
      const actual = siguiente.get(key) || { activo: false, alcance: 'TODA', horas: new Set() };
      siguiente.set(key, fn(actual));
      return siguiente;
    });
  };

  const toggleActivo = (concepto) => {
    if (saving) return;
    actualizarEstado(concepto.key, (est) => {
      const activo = !est.activo;
      let horas = new Set(est.horas);
      if (activo && horas.size === 0 && frecuencias.length > 0) {
        horas = new Set(frecuencias.map((f) => f.hora));
      }
      return { ...est, activo, horas };
    });
  };

  const cambiarAlcance = (key, alcance) => {
    if (saving) return;
    actualizarEstado(key, (est) => {
      let horas = new Set(est.horas);
      if (alcance === 'HORAS' && horas.size === 0) {
        horas = new Set(frecuencias.map((f) => f.hora));
      }
      return { ...est, alcance, horas };
    });
  };

  const alternarHora = (key, hora) => {
    if (saving) return;
    actualizarEstado(key, (est) => {
      const horas = new Set(est.horas);
      if (horas.has(hora)) horas.delete(hora);
      else horas.add(hora);
      return { ...est, horas };
    });
  };

  const marcarTodasHoras = (key) => {
    if (saving) return;
    actualizarEstado(key, (est) => ({
      ...est,
      horas: new Set(frecuencias.map((f) => f.hora)),
    }));
  };

  const limpiarHoras = (key) => {
    if (saving) return;
    actualizarEstado(key, (est) => ({ ...est, horas: new Set() }));
  };

  const calculo = useMemo(() => {
    const items = [];
    const actualizaciones = [];
    const errores = [];
    const rutasLista = rutas || [];

    for (const concepto of conceptos) {
      const est = estados.get(concepto.key) || { activo: false, alcance: 'TODA', horas: new Set() };
      const horasValidas = frecuencias
        .filter((f) => est.horas.has(f.hora))
        .map((f) => f.hora);
      const estadoRuta = {
        idRuta,
        activo: est.activo,
        alcance: est.alcance,
        horas: [...est.horas],
      };
      const original = seleccionOriginalConcepto(concepto, rutasLista);
      const { seleccion } = actualizarConceptoEnRuta(concepto, estadoRuta, rutasLista);
      if (mismoConjuntoClaves(original, seleccion)) continue;

      if (est.activo && est.alcance === 'HORAS' && frecuencias.length > 0 && horasValidas.length === 0) {
        errores.push({ key: concepto.key, mensaje: 'Marca al menos una hora.' });
        continue;
      }

      const resultado = construirItemTiposCobroRuta(
        concepto,
        { ...estadoRuta, horas: horasValidas },
        rutasLista
      );
      if (!resultado.ok) {
        errores.push({ key: concepto.key, mensaje: resultado.error });
        continue;
      }

      items.push(resultado.item);
      actualizaciones.push({
        key: concepto.key,
        todas: Boolean(resultado.item.todas),
        frecuencias: resultado.item.todas ? [] : resultado.item.frecuencias.map((f) => ({ ...f })),
      });
    }

    return { items, actualizaciones, errores };
  }, [conceptos, estados, frecuencias, idRuta, rutas]);

  const errorPorKey = useMemo(
    () => new Map(calculo.errores.map((e) => [e.key, e.mensaje])),
    [calculo.errores]
  );
  const puedeGuardar = !saving && calculo.items.length > 0 && calculo.errores.length === 0;

  const guardar = async () => {
    if (!puedeGuardar) return;
    setSaving(true);
    try {
      const res = await api.post('/sucursal/conceptosFrecuencia', {
        id_sucursal: idSucursal,
        items: calculo.items,
      });
      if (res.data?.success) {
        toast.success('Tipos de cobro de la ruta actualizados');
        onGuardado?.(calculo.actualizaciones);
        onClose?.();
      } else {
        toast.error(res.data?.mensaje || 'No se pudieron guardar los tipos de cobro de la ruta');
      }
    } catch (error) {
      console.error('Error guardando tipos de cobro de la ruta:', error);
      toast.error(error?.response?.data?.mensaje || 'Error de comunicación al guardar');
    } finally {
      setSaving(false);
    }
  };

  return (
    <Modal
      isOpen
      onClose={saving ? () => {} : onClose}
      title="Tipos de cobro de la ruta"
      width="max-w-2xl"
    >
      <div className="space-y-4">
        <div className="rounded-xl border border-slate-200 bg-slate-50 px-4 py-3">
          <p className="text-[10px] font-black uppercase tracking-widest text-slate-400">Ruta</p>
          <p className="text-sm font-black uppercase tracking-tight text-slate-800">
            {ruta.nombre_ruta || `Ruta #${idRuta}`}
          </p>
          <p className="mt-0.5 text-[11px] font-semibold leading-snug text-slate-500">
            {frecuencias.length > 0
              ? `${frecuencias.length} horario(s): ${frecuencias.map((f) => `${f.hora}${f.activo ? '' : ' (inactiva)'}`).join(' · ')}`
              : 'Esta ruta no tiene horarios definidos; los tipos de cobro aplican a toda la ruta.'}
          </p>
        </div>

        <p className="text-[11px] font-semibold leading-snug text-slate-500">
          <i className="fas fa-info-circle mr-1.5 text-indigo-500" />
          Marca los tipos de cobro que se cobran en esta ruta. Cada tipo de cobro se cobra siempre por su valor fijo.
        </p>

        {conceptos.length === 0 ? (
          <div className="rounded-xl border border-dashed border-slate-200 bg-white py-10 text-center text-xs font-bold text-slate-400">
            No hay tipos de cobro activos en esta agencia.
          </div>
        ) : (
          <div className="space-y-2.5">
            {conceptos.map((concepto) => {
              const est = estados.get(concepto.key) || { activo: false, alcance: 'TODA', horas: new Set() };
              const error = errorPorKey.get(concepto.key);
              const marcadas = frecuencias.filter((f) => est.horas.has(f.hora)).length;

              return (
                <div
                  key={concepto.key}
                  className={`rounded-xl border p-3 transition-all ${
                    est.activo ? 'border-slate-200 bg-white' : 'border-slate-100 bg-slate-50/70'
                  }`}
                >
                  <div className="flex flex-wrap items-center gap-3">
                    <label
                      className={`flex select-none items-center ${saving ? 'cursor-not-allowed opacity-60' : 'cursor-pointer'}`}
                      title="Marca si este tipo de cobro se cobra en la ruta."
                    >
                      <input
                        type="checkbox"
                        className="peer sr-only"
                        checked={est.activo}
                        disabled={saving}
                        onChange={() => toggleActivo(concepto)}
                      />
                      <span className="relative h-5 w-9 rounded-full bg-slate-300 transition-all after:absolute after:left-0.5 after:top-0.5 after:h-4 after:w-4 after:rounded-full after:bg-white after:shadow after:transition-all peer-checked:bg-indigo-500 peer-checked:after:translate-x-4" />
                    </label>

                    <div className="min-w-[160px] flex-1">
                      <div className="flex flex-wrap items-center gap-1.5">
                        <p className={`text-xs font-black uppercase tracking-tight ${est.activo ? 'text-slate-800' : 'text-slate-500'}`}>
                          {concepto.nombre}
                        </p>
                        {concepto.es_cuota_fija && (
                          <span className="rounded border border-emerald-200 bg-emerald-50 px-1.5 py-0.5 text-[8px] font-black text-emerald-700">
                            CUOTA FIJA
                          </span>
                        )}
                      </div>
                      <p className="mt-0.5 text-[10px] font-semibold text-slate-500">
                        <span className="font-black text-slate-700">${Number(concepto.monto || 0).toFixed(2)}</span>
                        <span className="mx-1.5 text-slate-300">·</span>
                        Valor fijo
                      </p>
                    </div>

                    <span className={`rounded-md border px-2 py-1 text-[9px] font-black ${
                      !est.activo
                        ? 'border-slate-200 bg-slate-100 text-slate-500'
                        : (est.alcance === 'TODA'
                          ? 'border-slate-200 bg-slate-50 text-slate-600'
                          : 'border-indigo-200 bg-indigo-50 text-indigo-700')
                    }`}>
                      {!est.activo
                        ? 'No aplica'
                        : (est.alcance === 'TODA' || frecuencias.length === 0
                          ? 'Toda la ruta'
                          : `${marcadas} hora(s)`)}
                    </span>
                  </div>

                  {est.activo && (
                    <div className="mt-2.5 border-t border-slate-100 pt-2.5">
                      {frecuencias.length === 0 ? (
                        <p className="text-[10px] font-semibold text-slate-400">
                          Sin horarios definidos: se cobra en toda la ruta.
                        </p>
                      ) : (
                        <>
                          <div className="flex flex-wrap items-center gap-2">
                            <span className="text-[10px] font-black uppercase tracking-wider text-slate-400">
                              ¿En cuáles horas?
                            </span>
                            <div className="inline-flex rounded-lg border border-slate-200 bg-slate-100 p-0.5">
                              <button
                                type="button"
                                disabled={saving}
                                onClick={() => cambiarAlcance(concepto.key, 'TODA')}
                                className={`rounded-md px-2.5 py-1 text-[10px] font-bold transition-all ${
                                  est.alcance === 'TODA'
                                    ? 'bg-white text-indigo-700 shadow-sm'
                                    : 'text-slate-500 hover:text-slate-700'
                                }`}
                              >
                                Toda la ruta
                              </button>
                              <button
                                type="button"
                                disabled={saving}
                                onClick={() => cambiarAlcance(concepto.key, 'HORAS')}
                                className={`rounded-md px-2.5 py-1 text-[10px] font-bold transition-all ${
                                  est.alcance === 'HORAS'
                                    ? 'bg-white text-indigo-700 shadow-sm'
                                    : 'text-slate-500 hover:text-slate-700'
                                }`}
                              >
                                Solo algunas horas
                              </button>
                            </div>
                            {est.alcance === 'HORAS' && (
                              <div className="flex items-center gap-1.5 text-[10px] font-bold">
                                <span className="rounded bg-slate-100 px-1.5 py-0.5 text-[9px] font-black text-slate-500">
                                  {marcadas} marcada(s)
                                </span>
                                <button
                                  type="button"
                                  onClick={() => marcarTodasHoras(concepto.key)}
                                  disabled={saving}
                                  className="rounded-md border border-slate-200 px-2 py-1 text-slate-600 hover:bg-slate-50 disabled:opacity-50"
                                >
                                  Marcar todas
                                </button>
                                <button
                                  type="button"
                                  onClick={() => limpiarHoras(concepto.key)}
                                  disabled={saving}
                                  className="rounded-md border border-slate-200 px-2 py-1 text-slate-600 hover:bg-slate-50 disabled:opacity-50"
                                >
                                  Limpiar
                                </button>
                              </div>
                            )}
                          </div>

                          {est.alcance === 'HORAS' && (
                            <div className="mt-2 flex flex-wrap gap-1.5">
                              {frecuencias.map((f) => {
                                const marcada = est.horas.has(f.hora);
                                return (
                                  <label
                                    key={f.hora}
                                    className={`flex cursor-pointer select-none items-center gap-1.5 rounded-lg border px-2.5 py-1.5 text-[11px] font-black transition-all ${
                                      marcada
                                        ? 'border-indigo-500 bg-indigo-50 text-indigo-700'
                                        : 'border-slate-200 bg-white text-slate-600 hover:border-slate-300'
                                    } ${saving ? 'pointer-events-none opacity-60' : ''}`}
                                  >
                                    <input
                                      type="checkbox"
                                      className="h-3.5 w-3.5 accent-indigo-600"
                                      checked={marcada}
                                      disabled={saving}
                                      onChange={() => alternarHora(concepto.key, f.hora)}
                                    />
                                    {f.hora}
                                    {!f.activo && <span className="text-[9px] font-semibold text-slate-400">(inactiva)</span>}
                                  </label>
                                );
                              })}
                            </div>
                          )}
                        </>
                      )}
                    </div>
                  )}

                  {error && (
                    <p className="mt-2 text-[10px] font-bold text-rose-600">
                      <i className="fas fa-exclamation-circle mr-1" /> {error}
                    </p>
                  )}
                </div>
              );
            })}
          </div>
        )}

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
            disabled={!puedeGuardar}
            onClick={guardar}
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

export default RutaTiposCobroModal;
