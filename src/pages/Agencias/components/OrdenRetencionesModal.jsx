import React, { useEffect, useMemo, useState } from 'react';
import { api } from '../../../config/axios';
import toast from 'react-hot-toast';

const money = (v) => `$${(Number(v) || 0).toFixed(2)}`;

const GRUPOS = [
  {
    id: 0,
    titulo: 'Se cobran primero: obligaciones del viaje',
    detalle: 'Cuotas fijas, multas y costos por asiento. Siempre van antes que las deudas.',
    color: 'rose',
  },
  {
    id: 1,
    titulo: 'Después: deudas y cuota administrativa',
    detalle: 'Créditos, cuota administrativa y cobros que dependen del % de la oficina.',
    color: 'indigo',
  },
];

/**
 * Orden de prelación de las retenciones del despacho.
 *
 * Solo reordena dentro de los dos grupos que ya usa el motor:
 *   0) obligaciones del viaje (tope TOTAL / cuota fija)
 *   1) deudas y cuota administrativa (tope % de la oficina)
 *
 * No cambia montos ni topes; guarda `retencion_concepto.orden`.
 */
export const OrdenRetencionesModal = ({ initialData, onClose, onCancel }) => {
  const cerrar = onClose || onCancel;
  const [loading, setLoading] = useState(true);
  const [saving, setSaving] = useState(false);
  const [conceptos, setConceptos] = useState([]);
  const [agencia, setAgencia] = useState(null);

  useEffect(() => {
    let activo = true;
    const cargar = async () => {
      setLoading(true);
      try {
        const res = await api.get('/sucursal/conceptosFrecuencia', {
          params: { id_sucursal: initialData?.id_sucursal },
        });
        if (!activo) return;
        if (!res.data?.success) {
          toast.error(res.data?.mensaje || 'No se pudo cargar el orden de retenciones');
          setConceptos([]);
          return;
        }
        const data = res.data.data || {};
        setAgencia(data);
        const lista = (data.conceptos || [])
          .map((c) => ({
            ...c,
            grupo: Number(c.grupo) === 0 ? 0 : 1,
            orden_efectivo: Number(c.orden_efectivo ?? c.orden ?? 0),
          }))
          .sort((a, b) => (a.grupo - b.grupo) || (a.orden_efectivo - b.orden_efectivo) || ((Number(a.id_tipo_cobros || a.id_tipo_deuda) || 0) - (Number(b.id_tipo_cobros || b.id_tipo_deuda) || 0)));
        setConceptos(lista);
      } catch (error) {
        if (activo) {
          console.error('Error cargando orden de retenciones:', error);
          toast.error('Error de comunicación al cargar el orden de retenciones');
        }
      } finally {
        if (activo) setLoading(false);
      }
    };
    cargar();
    return () => { activo = false; };
  }, [initialData?.id_sucursal]);

  const grupos = useMemo(() => GRUPOS.map((g) => ({
    ...g,
    items: conceptos.filter((c) => c.grupo === g.id),
  })), [conceptos]);

  const mover = (item, direccion) => {
    setConceptos((prev) => {
      const mismoGrupo = prev.filter((c) => c.grupo === item.grupo);
      const indice = mismoGrupo.findIndex((c) => c.key === item.key);
      const destino = indice + direccion;
      if (indice < 0 || destino < 0 || destino >= mismoGrupo.length) return prev;

      const reordenado = [...mismoGrupo];
      [reordenado[indice], reordenado[destino]] = [reordenado[destino], reordenado[indice]];

      const otros = prev.filter((c) => c.grupo !== item.grupo);
      const conOrden = reordenado.map((c, i) => ({ ...c, orden_efectivo: (i + 1) * 10 }));
      return [...otros, ...conOrden].sort((a, b) => (a.grupo - b.grupo) || (a.orden_efectivo - b.orden_efectivo));
    });
  };

  const guardar = async () => {
    if (!conceptos.length) return;
    setSaving(true);
    try {
      const orden = conceptos.map((c) => ({
        origen: c.origen,
        id_tipo_cobros: c.origen === 'COBRO' ? c.id_tipo_cobros : 0,
        id_tipo_deuda: c.origen === 'DEUDA' ? c.id_tipo_deuda : 0,
        orden: Number(c.orden_efectivo) || 0,
      }));
      const res = await api.post('/sucursal/conceptosFrecuencia', {
        id_sucursal: agencia?.id_sucursal || initialData?.id_sucursal,
        items: [],
        orden,
      });
      if (!res.data?.success) {
        toast.error(res.data?.mensaje || 'No se pudo guardar el orden');
        return;
      }
      toast.success('Orden de retenciones actualizado');
      cerrar?.();
    } catch (error) {
      console.error('Error guardando orden de retenciones:', error);
      toast.error(error?.response?.data?.mensaje || 'Error de comunicación al guardar el orden');
    } finally {
      setSaving(false);
    }
  };

  return (
    <div className="p-4 sm:p-5 space-y-4">
      <div className="rounded-xl border border-slate-200 bg-slate-50 px-4 py-3">
        <div className="flex items-start gap-2">
          <i className="fas fa-circle-info text-sky-600 mt-0.5" />
          <div>
            <p className="text-xs font-black text-slate-700 uppercase tracking-wide">
              {agencia?.nombre_sucursal || initialData?.nombre_sucursal || 'Agencia'}
            </p>
            <p className="text-[11px] text-slate-600 mt-1">
              El motor cobra primero las <b>obligaciones del viaje</b> (cuotas fijas, multas y costos por asiento)
              y después las <b>deudas y la cuota administrativa</b>. Aquí solo cambia el orden dentro de cada grupo.
              <b> El orden es general para la cooperativa</b>: se edita desde una agencia pero aplica a todas.
            </p>
          </div>
        </div>
      </div>

      {loading ? (
        <div className="py-16 text-center text-slate-400 text-sm">
          <i className="fas fa-circle-notch fa-spin mr-2" />Cargando conceptos...
        </div>
      ) : (
        <div className="space-y-4">
          {grupos.map((grupo) => (
            <div key={grupo.id} className="rounded-xl border border-slate-200 overflow-hidden">
              <div className={`px-4 py-3 border-b ${grupo.id === 0 ? 'bg-rose-50 border-rose-100' : 'bg-indigo-50 border-indigo-100'}`}>
                <p className={`text-xs font-black uppercase tracking-wide ${grupo.id === 0 ? 'text-rose-700' : 'text-indigo-700'}`}>
                  {grupo.titulo}
                </p>
                <p className="text-[10px] text-slate-500 mt-0.5">{grupo.detalle}</p>
              </div>
              <div className="divide-y divide-slate-100">
                {grupo.items.length === 0 ? (
                  <div className="px-4 py-6 text-center text-[11px] text-slate-400">
                    No hay conceptos en este grupo.
                  </div>
                ) : grupo.items.map((c, index) => (
                  <div key={c.key} className="flex items-center gap-3 px-3 py-2.5 hover:bg-slate-50">
                    <span className="w-6 text-center text-[10px] font-mono font-bold text-slate-400">
                      {index + 1}
                    </span>
                    <div className="flex-1 min-w-0">
                      <div className="flex items-center gap-2 flex-wrap">
                        <span className="text-xs font-bold text-slate-700 truncate">{c.nombre}</span>
                        {c.es_cuota_fija && c.origen === 'COBRO' && (
                          <span className="text-[9px] font-black text-rose-700 bg-rose-50 border border-rose-200 px-1.5 py-0.5 rounded">
                            CUOTA FIJA
                          </span>
                        )}
                        {c.es_cuota_fija && c.origen === 'DEUDA' && (
                          <span className="text-[9px] font-black text-amber-700 bg-amber-50 border border-amber-200 px-1.5 py-0.5 rounded">
                            AUTOMÁTICA
                          </span>
                        )}
                        {String(c.tope || '').toUpperCase() === 'TOTAL' && !c.es_cuota_fija && (
                          <span className="text-[9px] font-black text-rose-700 bg-rose-50 border border-rose-200 px-1.5 py-0.5 rounded">
                            100% VENTA
                          </span>
                        )}
                        {c.aplica_sucursal === false && (
                          <span className="text-[9px] font-bold text-slate-500 bg-slate-100 border border-slate-200 px-1.5 py-0.5 rounded">
                            NO APLICA EN ESTA AGENCIA
                          </span>
                        )}
                      </div>
                      <p className="text-[10px] text-slate-500 mt-0.5">
                        {c.origen === 'COBRO' ? `Cobro · ${money(c.monto)}` : 'Deuda del socio'}
                      </p>
                    </div>
                    <div className="flex items-center gap-1">
                      <button
                        type="button"
                        onClick={() => mover(c, -1)}
                        disabled={index === 0 || saving}
                        title="Subir"
                        className="w-7 h-7 rounded-lg border border-slate-200 text-slate-500 hover:bg-slate-100 disabled:opacity-30 disabled:cursor-not-allowed"
                      >
                        <i className="fas fa-chevron-up text-[10px]" />
                      </button>
                      <button
                        type="button"
                        onClick={() => mover(c, 1)}
                        disabled={index === grupo.items.length - 1 || saving}
                        title="Bajar"
                        className="w-7 h-7 rounded-lg border border-slate-200 text-slate-500 hover:bg-slate-100 disabled:opacity-30 disabled:cursor-not-allowed"
                      >
                        <i className="fas fa-chevron-down text-[10px]" />
                      </button>
                    </div>
                  </div>
                ))}
              </div>
            </div>
          ))}
        </div>
      )}

      <div className="flex items-center justify-between gap-3 pt-2 border-t border-slate-100">
        <p className="text-[10px] text-slate-500">
          Si la venta no alcanza, los conceptos de abajo quedan pendientes para el próximo despacho.
        </p>
        <div className="flex items-center gap-2">
          <button
            type="button"
            onClick={cerrar}
            disabled={saving}
            className="px-3 py-2 rounded-lg border border-slate-200 text-xs font-bold text-slate-600 hover:bg-slate-50 disabled:opacity-50"
          >
            Cancelar
          </button>
          <button
            type="button"
            onClick={guardar}
            disabled={saving || loading || !conceptos.length}
            className="px-4 py-2 rounded-lg bg-sky-600 text-white text-xs font-black hover:bg-sky-700 disabled:opacity-50 inline-flex items-center gap-2"
          >
            {saving ? <i className="fas fa-circle-notch fa-spin" /> : <i className="fas fa-save" />}
            Guardar orden
          </button>
        </div>
      </div>
    </div>
  );
};

export default OrdenRetencionesModal;
