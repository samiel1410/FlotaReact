import React, { useMemo, useState } from 'react';
import { api } from '../../../config/axios';
import toast from 'react-hot-toast';
import {
  OPCIONES_MODO_SIMPLE,
  construirEstadoModos,
  construirPayloadModos,
  cambiarModoGeneral,
  establecerExcepcionModo,
  quitarExcepcionModo,
  listarExcepcionesModos,
  descripcionModo,
  modoEfectivoRuta,
} from '../../../utils/retencionesConfigUtils';
import { ExcepcionModal } from './ExcepcionModal';

export const ExcepcionesFrecuenciaPanel = ({ config, idSucursal, habilitado }) => {
  const [estado, setEstado] = useState(() => construirEstadoModos(config));
  const [saving, setSaving] = useState(false);
  const [modalAbierto, setModalAbierto] = useState(false);

  const rutas = useMemo(() => config?.rutas || [], [config]);
  const excepciones = useMemo(() => listarExcepcionesModos(estado, rutas), [estado, rutas]);

  const persistir = async (siguiente, mensajeExito = 'Cambios guardados') => {
    if (!habilitado || saving) return false;
    setSaving(true);
    try {
      const res = await api.post('/sucursal/retencionesFrecuencia', {
        id_sucursal: idSucursal,
        ...construirPayloadModos(siguiente),
      });
      if (res.data?.success) {
        setEstado(siguiente);
        toast.success(mensajeExito);
        return true;
      }
      toast.error(res.data?.mensaje || 'No se pudo guardar el cambio');
      return false;
    } catch (error) {
      console.error('Error guardando excepciones de frecuencia:', error);
      toast.error(error?.response?.data?.mensaje || 'Error de comunicación al guardar');
      return false;
    } finally {
      setSaving(false);
    }
  };

  const agregarExcepcion = async ({ idRuta, hora, modo }) => {
    const siguiente = establecerExcepcionModo(estado, { idRuta, hora, modo });
    const ok = await persistir(siguiente, 'Excepción agregada');
    if (ok) setModalAbierto(false);
  };

  const quitarExcepcion = async (item) => {
    const siguiente = quitarExcepcionModo(estado, item.idRuta, item.hora);
    await persistir(siguiente, 'Excepción eliminada');
  };

  return (
    <div className="space-y-4">
      <div>
        <h2 className="text-sm font-black text-slate-800">Excepciones por viaje y hora</h2>
        <p className="mt-0.5 text-[11px] font-semibold text-slate-500">
          Solo para casos especiales. Si no agregas excepciones, todas las salidas usan el modo general.
        </p>
      </div>

      {!habilitado && (
        <div className="rounded-xl border border-amber-200 bg-amber-50 px-3 py-2.5 text-[11px] font-semibold text-amber-800">
          <i className="fas fa-lock mr-1.5" />
          La configuración por viaje y hora está desactivada. Actívala arriba para guardar cambios.
        </div>
      )}

      <div className="rounded-xl border border-slate-200 bg-white p-4">
        <div className="flex flex-wrap items-start justify-between gap-2">
          <div>
            <h3 className="text-xs font-black uppercase tracking-wider text-slate-700">
              Todas las salidas de la agencia
            </h3>
            <p className="mt-0.5 text-[11px] font-semibold text-slate-500">
              Este modo aplica a cualquier ruta u horario que no tenga una excepción abajo.
            </p>
          </div>
          {saving && (
            <span className="text-[10px] font-bold text-indigo-600">
              <i className="fas fa-circle-notch fa-spin mr-1" /> Guardando...
            </span>
          )}
        </div>

        <select
          value={estado.modoGeneral}
          disabled={!habilitado || saving}
          onChange={(e) => persistir(cambiarModoGeneral(estado, e.target.value), 'Modo general actualizado')}
          className="mt-3 h-11 w-full rounded-xl border border-slate-200 bg-white px-3 text-xs font-bold text-slate-700 outline-none focus:border-indigo-400 disabled:bg-slate-100 disabled:text-slate-400 sm:max-w-md"
        >
          {OPCIONES_MODO_SIMPLE.map((op) => (
            <option key={op.value} value={op.value}>{op.label}</option>
          ))}
        </select>
        <p className="mt-2 text-[11px] font-semibold text-slate-500">
          <i className="fas fa-info-circle mr-1.5 text-indigo-500" />
          {descripcionModo(estado.modoGeneral)}
        </p>
      </div>

      <div className="overflow-hidden rounded-xl border border-slate-200 bg-white">
        <div className="flex flex-wrap items-center justify-between gap-3 border-b border-slate-100 px-4 py-3">
          <div>
            <h3 className="text-xs font-black uppercase tracking-wider text-slate-700">Excepciones</h3>
            <p className="mt-0.5 text-[11px] font-semibold text-slate-500">
              Rutas u horas que funcionan distinto al modo general.
            </p>
          </div>
          <button
            type="button"
            onClick={() => setModalAbierto(true)}
            disabled={!habilitado || saving}
            className="flex h-9 items-center gap-1.5 rounded-lg bg-indigo-600 px-3 text-[11px] font-bold text-white shadow-sm transition-all hover:bg-indigo-700 disabled:cursor-not-allowed disabled:opacity-50"
          >
            <i className="fas fa-plus text-[10px]" /> Agregar excepción
          </button>
        </div>

        {excepciones.length === 0 ? (
          <div className="px-4 py-8 text-center">
            <i className="fas fa-check-circle mb-2 block text-xl text-emerald-400" />
            <p className="text-xs font-bold text-slate-500">No hay excepciones configuradas.</p>
            <p className="mt-0.5 text-[10px] font-semibold text-slate-400">
              Todas las salidas usan el modo general.
            </p>
          </div>
        ) : (
          <div className="divide-y divide-slate-100">
            {excepciones.map((item) => {
              const heredado = item.hora
                ? modoEfectivoRuta(estado, item.idRuta)
                : estado.modoGeneral;

              return (
                <div key={`${item.idRuta}:${item.hora}`} className="flex flex-wrap items-center gap-2 px-4 py-3">
                  <div className="min-w-[170px] flex-1">
                    <p className="text-xs font-black uppercase tracking-tight text-slate-800">{item.rutaNombre}</p>
                    <p className="text-[10px] font-semibold text-slate-400">{item.detalle}</p>
                  </div>
                  <select
                    value={item.modo}
                    disabled={!habilitado || saving}
                    onChange={(e) => persistir(
                      establecerExcepcionModo(estado, { idRuta: item.idRuta, hora: item.hora, modo: e.target.value }),
                      'Excepción actualizada'
                    )}
                    className="h-9 min-w-[200px] flex-1 rounded-lg border border-slate-200 bg-white px-2.5 text-[11px] font-bold text-slate-700 outline-none focus:border-indigo-400 disabled:bg-slate-100 disabled:text-slate-400 sm:flex-none"
                  >
                    {OPCIONES_MODO_SIMPLE.map((op) => (
                      <option key={op.value} value={op.value}>
                        {op.label}{op.value === heredado ? ' (igual al actual)' : ''}
                      </option>
                    ))}
                  </select>
                  <button
                    type="button"
                    title="Quitar excepción"
                    disabled={!habilitado || saving}
                    onClick={() => quitarExcepcion(item)}
                    className="flex h-9 w-9 items-center justify-center rounded-lg border border-slate-200 bg-white text-rose-600 transition-all hover:bg-rose-50 disabled:cursor-not-allowed disabled:opacity-50"
                  >
                    <i className="fas fa-trash-alt text-[11px]" />
                  </button>
                </div>
              );
            })}
          </div>
        )}
      </div>

      {modalAbierto && (
        <ExcepcionModal
          estado={estado}
          rutas={rutas}
          saving={saving}
          onClose={() => setModalAbierto(false)}
          onGuardar={agregarExcepcion}
        />
      )}
    </div>
  );
};

export default ExcepcionesFrecuenciaPanel;
