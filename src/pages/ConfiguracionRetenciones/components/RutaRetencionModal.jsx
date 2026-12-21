import React, { useMemo, useState } from 'react';
import Modal from '../../../components/common/Modal';
import {
  MODOS_RETENCION,
  OPCIONES_MODO_SIMPLE,
  etiquetaModoSimple,
  listarExcepcionesRuta,
} from '../../../utils/retencionesConfigUtils';

const tarjetaOpcion = (activa) => `w-full rounded-xl border p-3 text-left transition-all ${
  activa
    ? 'border-indigo-500 bg-indigo-50/70 ring-2 ring-indigo-500/10'
    : 'border-slate-200 bg-white hover:border-slate-300 hover:bg-slate-50'
}`;

export const RutaRetencionModal = ({
  ruta,
  estado,
  saving = false,
  onClose,
  onGuardar,
}) => {
  const idRuta = Number(ruta.id_ruta);
  const frecuencias = useMemo(() => ruta.frecuencias || [], [ruta.frecuencias]);
  const general = estado.modoGeneral;

  const inicial = useMemo(() => {
    const { modoRuta, horas } = listarExcepcionesRuta(estado, idRuta);
    if (horas.length > 0) {
      return {
        alcance: 'HORAS',
        modo: horas[0].modo,
        modoResto: modoRuta || '',
        horas: horas.map((h) => h.hora),
      };
    }
    return {
      alcance: 'TODAS',
      modo: modoRuta || general,
      modoResto: '',
      horas: [],
    };
  }, [estado, idRuta, general]);

  const [alcance, setAlcance] = useState(inicial.alcance);
  const [modo, setModo] = useState(inicial.modo);
  const [modoResto, setModoResto] = useState(inicial.modoResto);
  const [seleccion, setSeleccion] = useState(() => new Set(inicial.horas));
  const conHoras = frecuencias.length > 0;
  const alcanceFinal = conHoras ? alcance : 'TODAS';
  const restoFinal = alcanceFinal === 'HORAS' ? (modoResto || general) : null;

  const alternarHora = (hora) => {
    if (saving) return;
    setSeleccion((prev) => {
      const siguiente = new Set(prev);
      if (siguiente.has(hora)) siguiente.delete(hora);
      else siguiente.add(hora);
      return siguiente;
    });
  };

  const marcarTodas = () => {
    if (saving) return;
    setSeleccion(new Set(frecuencias.map((f) => f.hora)));
  };

  const limpiarHoras = () => {
    if (saving) return;
    setSeleccion(new Set());
  };

  const cambios = useMemo(() => {
    const existentes = listarExcepcionesRuta(estado, idRuta);
    const existentesHoras = new Map(existentes.horas.map((h) => [h.hora, h.modo]));

    const rutaObjetivo = alcanceFinal === 'TODAS'
      ? (modo === general ? '' : modo)
      : ((modoResto || general) === general ? '' : (modoResto || general));

    const horasObjetivo = new Map();
    if (alcanceFinal === 'HORAS' && modo !== restoFinal) {
      for (const f of frecuencias) {
        if (seleccion.has(f.hora)) horasObjetivo.set(f.hora, modo);
      }
    }

    const cambioRuta = rutaObjetivo !== (existentes.modoRuta || '');
    const clavesExistentes = [...existentesHoras.keys()].sort();
    const clavesObjetivo = [...horasObjetivo.keys()].sort();
    const cambioHoras = clavesExistentes.length !== clavesObjetivo.length
      || clavesExistentes.some((hora, i) => (
        hora !== clavesObjetivo[i] || existentesHoras.get(hora) !== horasObjetivo.get(hora)
      ));

    return { dirty: cambioRuta || cambioHoras };
  }, [estado, idRuta, alcanceFinal, modo, modoResto, general, frecuencias, seleccion, restoFinal]);

  const horasMarcadas = [...seleccion].filter((hora) => frecuencias.some((f) => f.hora === hora));
  const horasMarcadasOrdenadas = [...horasMarcadas].sort((a, b) => a.localeCompare(b));
  const sinCambioPorModo = alcanceFinal === 'HORAS'
    && horasMarcadas.length > 0
    && modo === restoFinal
    && !cambios.dirty;
  const puedeGuardar = !saving && cambios.dirty;

  const guardar = () => {
    if (!puedeGuardar) return;
    onGuardar({
      idRuta,
      alcance: alcanceFinal,
      modo,
      horas: horasMarcadasOrdenadas,
      modoResto: alcanceFinal === 'HORAS' ? modoResto : '',
    });
  };

  const resumen = alcanceFinal === 'TODAS'
    ? `Se aplicará «${etiquetaModoSimple(modo)}» a ${conHoras ? 'todas las horas' : 'toda la ruta'}.`
    : (horasMarcadasOrdenadas.length > 0
      ? `Las horas marcadas usarán «${etiquetaModoSimple(modo)}» y las demás «${etiquetaModoSimple(restoFinal)}».`
      : `No hay horas marcadas; se limpiarán los cambios por hora y se usará «${etiquetaModoSimple(restoFinal)}».`);

  return (
    <Modal
      isOpen
      onClose={saving ? () => {} : onClose}
      title="Configurar retención de la ruta"
      width="max-w-2xl"
    >
      <div className="space-y-5">
        <div className="rounded-xl border border-slate-200 bg-slate-50 px-4 py-3">
          <p className="text-[10px] font-black uppercase tracking-widest text-slate-400">Ruta</p>
          <p className="text-sm font-black uppercase tracking-tight text-slate-800">
            {ruta.nombre_ruta || `Ruta #${idRuta}`}
          </p>
          <p className="mt-0.5 text-[11px] font-semibold leading-snug text-slate-500">
            {conHoras
              ? `${frecuencias.length} horario(s): ${frecuencias.map((f) => `${f.hora}${f.activo ? '' : ' (inactiva)'}`).join(' · ')}`
              : 'Esta ruta no tiene horarios definidos; la configuración aplica a toda la ruta.'}
          </p>
        </div>

        {conHoras && (
          <div>
            <p className="mb-1.5 text-[10px] font-black uppercase tracking-widest text-slate-400">
              ¿A cuáles horas aplica?
            </p>
            <div className="grid gap-2 sm:grid-cols-2">
              <button
                type="button"
                disabled={saving}
                onClick={() => setAlcance('TODAS')}
                className={tarjetaOpcion(alcanceFinal === 'TODAS')}
              >
                <p className="text-xs font-black text-slate-800">Todas las horas</p>
                <p className="mt-0.5 text-[10px] font-semibold leading-snug text-slate-500">
                  La misma configuración para todas las horas de la ruta.
                </p>
              </button>
              <button
                type="button"
                disabled={saving}
                onClick={() => setAlcance('HORAS')}
                className={tarjetaOpcion(alcanceFinal === 'HORAS')}
              >
                <p className="text-xs font-black text-slate-800">Solo algunas horas</p>
                <p className="mt-0.5 text-[10px] font-semibold leading-snug text-slate-500">
                  Marca manualmente las horas que tendrán esta configuración.
                </p>
              </button>
            </div>

            {alcanceFinal === 'HORAS' && (
              <div className="mt-3 rounded-xl border border-slate-200 bg-white p-3">
                <div className="flex flex-wrap items-center justify-between gap-2">
                  <p className="text-[11px] font-black text-slate-700">
                    Horas de la ruta
                    <span className="ml-1.5 rounded bg-slate-100 px-1.5 py-0.5 text-[9px] font-black text-slate-500">
                      {horasMarcadas.length} marcada(s)
                    </span>
                  </p>
                  <div className="flex items-center gap-1.5 text-[10px] font-bold">
                    <button
                      type="button"
                      onClick={marcarTodas}
                      disabled={saving}
                      className="rounded-md border border-slate-200 px-2 py-1 text-slate-600 hover:bg-slate-50 disabled:opacity-50"
                    >
                      Marcar todas
                    </button>
                    <button
                      type="button"
                      onClick={limpiarHoras}
                      disabled={saving}
                      className="rounded-md border border-slate-200 px-2 py-1 text-slate-600 hover:bg-slate-50 disabled:opacity-50"
                    >
                      Limpiar
                    </button>
                  </div>
                </div>
                <div className="mt-2.5 flex flex-wrap gap-2">
                  {frecuencias.map((f) => {
                    const marcada = seleccion.has(f.hora);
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
                          onChange={() => alternarHora(f.hora)}
                        />
                        {f.hora}
                        {!f.activo && <span className="text-[9px] font-semibold text-slate-400">(inactiva)</span>}
                      </label>
                    );
                  })}
                </div>
              </div>
            )}
          </div>
        )}

        <div>
          <p className="mb-1.5 text-[10px] font-black uppercase tracking-widest text-slate-400">
            {alcanceFinal === 'HORAS' ? 'Modo para las horas marcadas' : 'Modo de retención'}
          </p>
          <div className="grid gap-2 sm:grid-cols-2">
            {OPCIONES_MODO_SIMPLE.map((op) => (
              <button
                key={op.value}
                type="button"
                disabled={saving}
                onClick={() => setModo(op.value)}
                className={tarjetaOpcion(modo === op.value)}
              >
                <p className="text-xs font-black text-slate-800">{op.label}</p>
                <p className="mt-0.5 text-[10px] font-semibold leading-snug text-slate-500">{op.descripcion}</p>
              </button>
            ))}
          </div>

          {alcanceFinal === 'HORAS' && (
            <div className="mt-3 rounded-xl border border-slate-200 bg-white p-3">
              <label className="mb-1 block text-[10px] font-black uppercase tracking-widest text-slate-400">
                En las horas no marcadas
              </label>
              <select
                value={modoResto}
                disabled={saving}
                onChange={(e) => setModoResto(e.target.value)}
                className="h-10 w-full rounded-lg border border-slate-200 bg-white px-3 text-xs font-bold text-slate-700 outline-none focus:border-indigo-400 sm:max-w-sm"
              >
                <option value="">Igual al modo general ({etiquetaModoSimple(general)})</option>
                {OPCIONES_MODO_SIMPLE
                  .filter((op) => op.value !== MODOS_RETENCION.NORMAL || general !== MODOS_RETENCION.NORMAL)
                  .map((op) => (
                    <option key={op.value} value={op.value}>{op.label}</option>
                  ))}
              </select>
            </div>
          )}

          <p className="mt-3 text-[11px] font-semibold leading-snug text-slate-500">
            <i className="fas fa-info-circle mr-1.5 text-indigo-500" />
            {resumen}
          </p>
          {sinCambioPorModo && (
            <p className="mt-1.5 text-[10px] font-bold text-amber-700">
              Las horas marcadas ya usan el mismo modo que las demás.
            </p>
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

export default RutaRetencionModal;
