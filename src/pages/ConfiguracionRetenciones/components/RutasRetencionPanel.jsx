import React, { useMemo, useState } from 'react';
import { api } from '../../../config/axios';
import toast from 'react-hot-toast';
import {
  OPCIONES_MODO_SIMPLE,
  aplicarConfiguracionRuta,
  cambiarModoGeneral,
  colorModo,
  construirEstadoModos,
  construirPayloadModos,
  descripcionModo,
  etiquetaModoCorta,
  etiquetaModoSimple,
  listarExcepcionesRuta,
} from '../../../utils/retencionesConfigUtils';
import { RutaRetencionModal } from './RutaRetencionModal';

const resumenRuta = (estado, ruta) => {
  const { modoRuta, horas } = listarExcepcionesRuta(estado, ruta.id_ruta);
  const personalizada = Boolean(modoRuta) || horas.length > 0;
  return { modoRuta, horas, personalizada };
};

export const RutasRetencionPanel = ({ config, idSucursal, habilitado }) => {
  const [estado, setEstado] = useState(() => construirEstadoModos(config));
  const [saving, setSaving] = useState(false);
  const [busqueda, setBusqueda] = useState('');
  const [editando, setEditando] = useState(null);

  const rutas = useMemo(() => config?.rutas || [], [config]);
  const general = estado.modoGeneral;

  const rutasFiltradas = useMemo(() => {
    const texto = busqueda.trim().toLowerCase();
    if (!texto) return rutas;
    return rutas.filter((r) => (
      String(r.nombre_ruta || '').toLowerCase().includes(texto)
      || String(r.codigo_ruta || '').toLowerCase().includes(texto)
      || (r.frecuencias || []).some((f) => String(f.hora || '').includes(texto))
    ));
  }, [rutas, busqueda]);

  const resumenes = useMemo(() => {
    const mapa = new Map();
    for (const ruta of rutas) mapa.set(Number(ruta.id_ruta), resumenRuta(estado, ruta));
    return mapa;
  }, [estado, rutas]);

  const totalPersonalizadas = useMemo(
    () => [...resumenes.values()].filter((r) => r.personalizada).length,
    [resumenes]
  );

  const persistir = async (siguiente, mensajeExito) => {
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
      console.error('Error guardando retención por ruta:', error);
      toast.error(error?.response?.data?.mensaje || 'Error de comunicación al guardar');
      return false;
    } finally {
      setSaving(false);
    }
  };

  const guardarRuta = async (datos) => {
    const siguiente = aplicarConfiguracionRuta(estado, datos);
    const mensaje = datos.alcance === 'HORAS'
      ? 'Retención de las horas de la ruta actualizada'
      : 'Retención de la ruta actualizada';
    const ok = await persistir(siguiente, mensaje);
    if (ok) setEditando(null);
  };

  return (
    <div className="space-y-4">
      <div className="flex flex-wrap items-end justify-between gap-2">
        <div>
          <h2 className="text-sm font-black text-slate-800">Retención por ruta y horario</h2>
          <p className="mt-0.5 text-[11px] font-semibold text-slate-500">
            Elige una ruta para aplicar la retención en todas sus horas o solo en las horas que marques.
          </p>
        </div>
        <span className="rounded-md bg-slate-100 px-2 py-1 text-[10px] font-black text-slate-500">
          {rutas.length} ruta(s) · {totalPersonalizadas} personalizada(s)
        </span>
      </div>

      {!habilitado && (
        <div className="rounded-xl border border-amber-200 bg-amber-50 px-3 py-2.5 text-[11px] font-semibold text-amber-800">
          <i className="fas fa-lock mr-1.5" />
          La configuración por ruta y hora está desactivada. Actívala arriba para guardar cambios.
        </div>
      )}

      <div className="rounded-xl border border-slate-200 bg-white p-4">
        <div className="flex flex-wrap items-end justify-between gap-3">
          <div className="min-w-[220px] flex-1">
            <h3 className="text-xs font-black uppercase tracking-wider text-slate-700">
              Comportamiento general de la agencia
            </h3>
            <p className="mt-0.5 text-[11px] font-semibold text-slate-500">
              Lo usan las rutas y horas que no tengan una configuración propia.
            </p>
          </div>
          {saving && (
            <span className="text-[10px] font-bold text-indigo-600">
              <i className="fas fa-circle-notch fa-spin mr-1" /> Guardando...
            </span>
          )}
          <select
            value={general}
            disabled={!habilitado || saving}
            onChange={(e) => persistir(
              cambiarModoGeneral(estado, e.target.value),
              'Comportamiento general actualizado'
            )}
            className="h-10 w-full rounded-xl border border-slate-200 bg-white px-3 text-xs font-bold text-slate-700 outline-none focus:border-indigo-400 disabled:bg-slate-100 disabled:text-slate-400 sm:w-auto sm:min-w-[250px]"
          >
            {OPCIONES_MODO_SIMPLE.map((op) => (
              <option key={op.value} value={op.value}>{op.label}</option>
            ))}
          </select>
        </div>
        <p className="mt-2 text-[11px] font-semibold text-slate-500">
          <i className="fas fa-info-circle mr-1.5 text-indigo-500" />
          {descripcionModo(general)}
        </p>
      </div>

      <div className="relative">
        <i className="fas fa-search absolute left-3 top-1/2 -translate-y-1/2 text-xs text-slate-400" />
        <input
          type="text"
          value={busqueda}
          onChange={(e) => setBusqueda(e.target.value)}
          placeholder="Buscar ruta por nombre, código u horario..."
          className="h-10 w-full rounded-xl border border-slate-200 bg-white pl-9 pr-3 text-xs font-bold text-slate-700 outline-none focus:border-indigo-400 focus:ring-4 focus:ring-indigo-500/10"
        />
      </div>

      {rutasFiltradas.length === 0 ? (
        <div className="rounded-xl border border-dashed border-slate-200 bg-white py-10 text-center text-xs font-bold text-slate-400">
          No hay rutas con ese criterio.
        </div>
      ) : (
        <div className="divide-y divide-slate-100 overflow-hidden rounded-xl border border-slate-200 bg-white">
          {rutasFiltradas.map((ruta) => {
            const info = resumenes.get(Number(ruta.id_ruta)) || { modoRuta: '', horas: [], personalizada: false };
            const cantidadHoras = (ruta.frecuencias || []).length;

            return (
              <div
                key={ruta.id_ruta}
                className={`flex flex-wrap items-center gap-3 px-4 py-3 transition-all ${
                  info.personalizada ? 'bg-indigo-50/30' : 'bg-white'
                }`}
              >
                <div className="min-w-[200px] flex-1">
                  <div className="flex flex-wrap items-center gap-2">
                    <p className="text-xs font-black uppercase tracking-tight text-slate-800">
                      {ruta.nombre_ruta || `Ruta #${ruta.id_ruta}`}
                    </p>
                    {ruta.codigo_ruta && (
                      <span className="rounded border border-slate-200 bg-slate-50 px-1.5 py-0.5 text-[8px] font-black text-slate-500">
                        {ruta.codigo_ruta}
                      </span>
                    )}
                  </div>
                  <p className="mt-1 text-[10px] font-semibold text-slate-400">
                    {cantidadHoras > 0
                      ? `${cantidadHoras} horario(s): ${(ruta.frecuencias || []).map((f) => f.hora).join(' · ')}`
                      : 'Sin horarios definidos'}
                  </p>

                  {info.personalizada ? (
                    <div className="mt-1.5 flex flex-wrap items-center gap-1.5">
                      {info.modoRuta && (
                        <span className={`rounded border px-1.5 py-0.5 text-[9px] font-black ${colorModo(info.modoRuta)}`}>
                          Toda la ruta: {etiquetaModoCorta(info.modoRuta)}
                        </span>
                      )}
                      {info.horas.map((h) => (
                        <span
                          key={h.hora}
                          title={etiquetaModoSimple(h.modo)}
                          className={`rounded border px-1.5 py-0.5 text-[9px] font-black ${colorModo(h.modo)}`}
                        >
                          {h.hora} · {etiquetaModoCorta(h.modo)}
                        </span>
                      ))}
                    </div>
                  ) : (
                    <p className="mt-1.5 text-[10px] font-semibold text-slate-400">
                      Igual al general: <span className="font-black text-slate-600">{etiquetaModoSimple(general)}</span>
                    </p>
                  )}
                </div>

                <button
                  type="button"
                  disabled={!habilitado || saving}
                  onClick={() => setEditando(ruta)}
                  className="flex h-9 items-center gap-1.5 rounded-lg border border-slate-200 bg-white px-3 text-[11px] font-bold text-slate-700 transition-all hover:bg-slate-50 disabled:cursor-not-allowed disabled:opacity-50"
                >
                  <i className="fas fa-sliders-h text-[10px]" /> Configurar
                </button>
              </div>
            );
          })}
        </div>
      )}

      {editando && (
        <RutaRetencionModal
          ruta={editando}
          estado={estado}
          saving={saving}
          onClose={() => setEditando(null)}
          onGuardar={guardarRuta}
        />
      )}
    </div>
  );
};

export default RutasRetencionPanel;
