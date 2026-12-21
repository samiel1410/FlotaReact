import React, { useState } from 'react';
import Modal from '../../../components/common/Modal';
import {
  MODOS_RETENCION,
  OPCIONES_MODO_SIMPLE,
  modoEfectivoRuta,
  modoEfectivoFrecuencia,
  etiquetaModoSimple,
} from '../../../utils/retencionesConfigUtils';

const tarjetaOpcion = (activa) => `w-full rounded-xl border p-3 text-left transition-all ${
  activa
    ? 'border-indigo-500 bg-indigo-50/70 ring-2 ring-indigo-500/10'
    : 'border-slate-200 bg-white hover:border-slate-300 hover:bg-slate-50'
}`;

const sugeridoPara = (modoActual) => (
  modoActual === MODOS_RETENCION.NORMAL ? MODOS_RETENCION.AGENCIA : MODOS_RETENCION.NORMAL
);

export const ExcepcionModal = ({
  estado,
  rutas = [],
  saving = false,
  onClose,
  onGuardar,
}) => {
  const [idRuta, setIdRuta] = useState('');
  const [hora, setHora] = useState('');
  const [modo, setModo] = useState(MODOS_RETENCION.AGENCIA);

  const rutaSel = rutas.find((r) => Number(r.id_ruta) === Number(idRuta)) || null;
  const frecuencias = rutaSel?.frecuencias || [];

  const efectivo = idRuta
    ? (hora
      ? modoEfectivoFrecuencia(estado, Number(idRuta), hora)
      : modoEfectivoRuta(estado, Number(idRuta)))
    : null;
  const igualAlActual = Boolean(idRuta) && modo === efectivo;
  const puedeGuardar = Boolean(idRuta) && !igualAlActual && !saving;

  const cambiarRuta = (valor) => {
    setIdRuta(valor);
    setHora('');
    if (!valor) return;
    setModo(sugeridoPara(modoEfectivoRuta(estado, Number(valor))));
  };

  const cambiarHora = (valor) => {
    setHora(valor);
    if (!idRuta) return;
    const efectivoNuevo = valor
      ? modoEfectivoFrecuencia(estado, Number(idRuta), valor)
      : modoEfectivoRuta(estado, Number(idRuta));
    if (modo === efectivoNuevo) setModo(sugeridoPara(efectivoNuevo));
  };

  return (
    <Modal
      isOpen
      onClose={saving ? () => {} : onClose}
      title="Agregar excepción"
      width="max-w-2xl"
    >
      <div className="space-y-4">
        <p className="text-[11px] font-semibold leading-snug text-slate-500">
          Usa una excepción solo cuando una ruta u hora deba funcionar distinto al modo general de la agencia.
        </p>

        <div className="grid gap-3 sm:grid-cols-2">
          <div>
            <label className="mb-1 block text-[10px] font-black uppercase tracking-widest text-slate-400">
              Ruta
            </label>
            <select
              value={idRuta}
              disabled={saving}
              onChange={(e) => cambiarRuta(e.target.value)}
              className="h-10 w-full rounded-xl border border-slate-200 bg-white px-3 text-xs font-bold text-slate-700 outline-none focus:border-indigo-400"
            >
              <option value="">Selecciona una ruta</option>
              {rutas.map((ruta) => (
                <option key={ruta.id_ruta} value={ruta.id_ruta}>
                  {ruta.nombre_ruta || `Ruta #${ruta.id_ruta}`}{ruta.codigo_ruta ? ` (${ruta.codigo_ruta})` : ''}
                </option>
              ))}
            </select>
          </div>

          <div>
            <label className="mb-1 block text-[10px] font-black uppercase tracking-widest text-slate-400">
              Horario
            </label>
            <select
              value={hora}
              disabled={!idRuta || saving}
              onChange={(e) => cambiarHora(e.target.value)}
              className="h-10 w-full rounded-xl border border-slate-200 bg-white px-3 text-xs font-bold text-slate-700 outline-none focus:border-indigo-400 disabled:bg-slate-100 disabled:text-slate-400"
            >
              <option value="">Toda la ruta</option>
              {frecuencias.map((f) => (
                <option key={f.hora} value={f.hora}>
                  Hora {f.hora}{f.activo ? '' : ' (inactiva)'}
                </option>
              ))}
            </select>
          </div>
        </div>

        {idRuta && (
          <div>
            <p className="mb-1.5 text-[10px] font-black uppercase tracking-widest text-slate-400">
              ¿Qué hace la agencia en {hora ? `la hora ${hora}` : 'toda la ruta'}?
            </p>
            <p className="mb-2 text-[11px] font-semibold text-slate-500">
              Actualmente aplica: <span className="font-black text-slate-700">{etiquetaModoSimple(efectivo)}</span>.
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
            {igualAlActual && (
              <p className="mt-2 text-[10px] font-bold text-amber-700">
                Ese modo es el mismo que ya aplica. Elige una opción diferente para crear la excepción.
              </p>
            )}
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
            onClick={() => onGuardar({ idRuta: Number(idRuta), hora: hora || '', modo })}
            className="flex h-10 items-center gap-2 rounded-lg bg-indigo-600 px-4 text-xs font-bold text-white shadow-sm transition-all hover:bg-indigo-700 disabled:cursor-not-allowed disabled:opacity-50"
          >
            {saving ? (
              <><i className="fas fa-circle-notch fa-spin" /> Guardando...</>
            ) : (
              <><i className="fas fa-plus" /> Agregar excepción</>
            )}
          </button>
        </div>
      </div>
    </Modal>
  );
};

export default ExcepcionModal;
